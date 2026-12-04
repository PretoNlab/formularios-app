import type { AnswerValue, Question, QuestionProperties } from "@/lib/types/form"
import { computeHiddenQuestions, resolveNextIndex } from "@/lib/logic-engine"

/**
 * Pure, client-safe helpers for the "Cupom garantido" screen. Hashing and
 * everything that touches the database live in `lib/db/queries/rewards.ts`.
 */

/**
 * Promo end screens. They all issue the same guaranteed coupon; the wheel and
 * the scratch card only change how it is revealed (no chance involved — see
 * docs/REGRAS-DE-NEGOCIO.md).
 */
export const REWARD_TYPES = ["coupon", "prize_wheel", "scratch_card"] as const
export type RewardType = (typeof REWARD_TYPES)[number]

export function isRewardType(type: string): type is RewardType {
  return (REWARD_TYPES as readonly string[]).includes(type)
}

/** No 0/O, 1/I/L — codes are read aloud at the counter and typed on phones. */
export const COUPON_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
export const COUPON_SUFFIX_LENGTH = 6
export const COUPON_PREFIX_MAX = 12
export const DEFAULT_COUPON_PREFIX = "CUPOM"

/** What the public renderer receives after submit. */
export type RewardResult =
  | {
    status: "issued"
    code: string
    discount: string | null
    expiresAt: string | null
    emailed: boolean
  }
  | { status: "already_claimed" }
  | { status: "sold_out" }

/** What the renderer's `onSubmit` may report back. */
export interface SubmitOutcome {
  reward?: RewardResult
  /** Queued by the service worker (offline). */
  offline?: boolean
  /** Builder/preview mode: nothing was saved. */
  preview?: boolean
}

/** What the coupon screen shows. */
export type CouponScreenState =
  | { kind: "preview" }
  | { kind: "offline" }
  | { kind: "unavailable" }
  | { kind: "result"; result: RewardResult }

export function toCouponScreenState(outcome: SubmitOutcome | void, failed: boolean): CouponScreenState {
  if (failed) return { kind: "unavailable" }
  // A submit handler that reports nothing didn't save anything (builder preview).
  if (!outcome || outcome.preview) return { kind: "preview" }
  if (outcome.reward) return { kind: "result", result: outcome.reward }
  if (outcome.offline) return { kind: "offline" }
  // Saved, but the server issued nothing (e.g. logic skipped the coupon).
  return { kind: "unavailable" }
}

function secureRandomInt(max: number): number {
  const buf = new Uint32Array(1)
  globalThis.crypto.getRandomValues(buf)
  return buf[0] % max
}

/** Uppercase letters/digits only, capped; empty → default prefix. */
export function normalizeCouponPrefix(raw: string | undefined): string {
  const clean = (raw ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, COUPON_PREFIX_MAX)
  return clean || DEFAULT_COUPON_PREFIX
}

export function generateCouponCode(
  prefix: string | undefined,
  random: (max: number) => number = secureRandomInt,
): string {
  let suffix = ""
  for (let i = 0; i < COUPON_SUFFIX_LENGTH; i++) {
    suffix += COUPON_ALPHABET[random(COUPON_ALPHABET.length)]
  }
  return `${normalizeCouponPrefix(prefix)}-${suffix}`
}

export function computeCouponExpiry(now: Date, validityDays: number | undefined): Date | null {
  if (!validityDays || !Number.isFinite(validityDays) || validityDays <= 0) return null
  const end = new Date(now)
  end.setDate(end.getDate() + Math.floor(validityDays))
  // Valid through the whole last day (server time).
  end.setHours(23, 59, 59, 999)
  return end
}

/** Positive integer stock, or null for unlimited. */
export function couponStockLimit(props: QuestionProperties): number | null {
  const stock = props.couponStock
  if (stock === undefined || !Number.isFinite(stock) || stock <= 0) return null
  return Math.floor(stock)
}

// ─── Identity (one coupon per person) ────────────────────────────────────────

/** Strongest identifier first. */
const IDENTITY_TYPES = ["cpf", "whatsapp", "phone", "email"] as const
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function normalizeIdentityValue(type: (typeof IDENTITY_TYPES)[number], value: AnswerValue | undefined): string | null {
  if (typeof value !== "string") return null
  if (type === "email") {
    const email = value.trim().toLowerCase()
    return EMAIL_RE.test(email) ? email : null
  }
  const digits = value.replace(/\D/g, "")
  if (type === "cpf") return digits.length === 11 ? digits : null
  // Phones: ignore a leading Brazil country code so "+55 11…" and "11…" match.
  const national = digits.length >= 12 && digits.startsWith("55") ? digits.slice(2) : digits
  return national.length >= 8 ? national : null
}

/**
 * Picks the identifier used to enforce "one coupon per person": the first
 * answered CPF, else WhatsApp, else phone, else e-mail. Returns e.g.
 * `"cpf:12345678909"`, or null when the form collects none of them.
 */
export function pickCouponIdentity(
  questions: Pick<Question, "id" | "type">[],
  answers: Record<string, AnswerValue>,
): string | null {
  for (const type of IDENTITY_TYPES) {
    for (const q of questions) {
      if (q.type !== type) continue
      const normalized = normalizeIdentityValue(type, answers[q.id])
      if (normalized) return `${type}:${normalized}`
    }
  }
  return null
}

/** Which identifier types the form collects (builder hint). */
export function couponIdentitySources(questions: Pick<Question, "type">[]): (typeof IDENTITY_TYPES)[number][] {
  return IDENTITY_TYPES.filter((t) => questions.some((q) => q.type === t))
}

// ─── Did the respondent actually reach the coupon screen? ────────────────────

/**
 * Replays the renderer's navigation with the submitted answers and returns the
 * coupon screen the respondent lands on, or null if the form ends first
 * (logic jumps, "end_form", a thank-you screen, or the coupon is hidden).
 *
 * Mirrors `FormRenderer.goNext`: reaching a thank_you or coupon screen ends
 * the form. Done server-side so a crafted request can't claim a coupon that
 * the form's logic would never show.
 */
export function findReachedCoupon(questions: Question[], answers: Record<string, AnswerValue>): Question | null {
  if (questions.length === 0) return null
  const hidden = computeHiddenQuestions(questions, answers)
  const visited = new Set<number>()
  let idx = 0
  while (idx < questions.length && !visited.has(idx)) {
    visited.add(idx)
    const q = questions[idx]
    if (isRewardType(q.type)) return hidden.has(q.id) ? null : q
    if (q.type === "thank_you" && idx > 0) return null
    idx = resolveNextIndex(idx, questions, answers, hidden)
  }
  return null
}

/** Builder rule checked before a form goes live; returns an error message or null. */
export function validateCouponScreens(questions: Pick<Question, "type">[]): string | null {
  const count = questions.filter((q) => isRewardType(q.type)).length
  if (count > 1) return "Use só uma tela de prêmio (cupom, roleta ou raspadinha) por formulário."
  return null
}
