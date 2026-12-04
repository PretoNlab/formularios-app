import { createHash } from "crypto"
import { and, eq, sql } from "drizzle-orm"
import { db } from "../client"
import { answers, questions, rewardCodes } from "../schema"
import type { QuestionProperties } from "../../types/form"
import {
  computeCouponExpiry,
  couponStockLimit,
  generateCouponCode,
  type RewardResult,
} from "../../rewards/coupon"

/** The transaction handle `db.transaction` passes to its callback. */
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

const MAX_CODE_ATTEMPTS = 5

/**
 * Salted hash of the respondent's identifier (LGPD: the CPF/phone/e-mail is
 * never stored in reward_codes). Same salt policy as IP hashing.
 */
export function hashCouponIdentity(identity: string, questionId: string): string {
  const salt = process.env.IP_HASH_SALT
  if (!salt && process.env.NODE_ENV === "production") {
    throw new Error("IP_HASH_SALT must be set in production")
  }
  return createHash("sha256")
    .update(`coupon:${questionId}:${identity}:${salt ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}`)
    .digest("hex")
    .slice(0, 40)
}

/**
 * Issues a coupon inside the response's transaction. The coupon question row
 * is locked (`FOR UPDATE`) so concurrent submits can't oversell the stock or
 * issue two coupons to the same person. The code is also saved as the coupon
 * question's answer, so it shows up in results, exports, Sheets and webhooks.
 *
 * Returns a non-issued status (instead of throwing) when the person already
 * got one or the stock ran out — the response itself is still saved.
 */
export async function issueCouponInTx(
  tx: DbTransaction,
  params: {
    formId: string
    questionId: string
    properties: QuestionProperties
    responseId: string
    identityHash: string | null
    now?: Date
  },
): Promise<RewardResult> {
  const { formId, questionId, properties, responseId, identityHash, now = new Date() } = params

  await tx.select({ id: questions.id }).from(questions).where(eq(questions.id, questionId)).for("update")

  if (identityHash) {
    const [existing] = await tx
      .select({ id: rewardCodes.id })
      .from(rewardCodes)
      .where(and(eq(rewardCodes.questionId, questionId), eq(rewardCodes.identityHash, identityHash)))
      .limit(1)
    if (existing) return { status: "already_claimed" }
  }

  const stock = couponStockLimit(properties)
  if (stock !== null) {
    const [row] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(rewardCodes)
      .where(eq(rewardCodes.questionId, questionId))
    if ((row?.count ?? 0) >= stock) return { status: "sold_out" }
  }

  const expiresAt = computeCouponExpiry(now, properties.couponValidityDays)

  let code: string | null = null
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS && !code; attempt++) {
    const candidate = generateCouponCode(properties.couponPrefix)
    const inserted = await tx
      .insert(rewardCodes)
      .values({ formId, questionId, responseId, code: candidate, identityHash, expiresAt })
      .onConflictDoNothing()
      .returning({ id: rewardCodes.id })
    if (inserted.length > 0) code = candidate
  }
  if (!code) throw new Error("Não foi possível gerar um código de cupom único.")

  await tx
    .insert(answers)
    .values({ responseId, questionId, value: code })
    .onConflictDoUpdate({
      target: [answers.responseId, answers.questionId],
      set: { value: sql`excluded.value`, answeredAt: now },
    })

  return {
    status: "issued",
    code,
    discount: properties.couponDiscount?.trim() || null,
    expiresAt: expiresAt ? expiresAt.toISOString() : null,
    emailed: false,
  }
}
