import { z } from "zod"
import { eq, asc, and, gte, isNull, sql } from "drizzle-orm"
import { createHash } from "crypto"
import { db } from "@/lib/db/client"
import { forms, questions, responses, answers, users } from "@/lib/db/schema"
import { getIntegrationsByForm, updateIntegration } from "@/lib/db/queries/integrations"
import { sendResponseNotification, sendFirstResponseEmail, sendAutoResponderEmail, sendCouponEmail } from "@/lib/email"
import { appendGoogleSheetsRow } from "@/lib/google-sheets"
import { hashCouponIdentity, issueCouponInTx } from "@/lib/db/queries/rewards"
import { REWARD_TYPES, findReachedCoupon, pickCouponIdentity, type RewardResult } from "@/lib/rewards/coupon"
import { isQuestionType } from "@/lib/builder-payload"
import type { AnswerValue, FormSettings, IntegrationConfig } from "@/lib/db/schema"
import type { Question } from "@/lib/types/form"

// ─── Constants ────────────────────────────────────────────────────────────────

const RATE_LIMIT_MAX = 5
const RATE_LIMIT_WINDOW_MIN = 60
const NON_INPUT_TYPES = new Set(["welcome", "thank_you", "statement"])
/** Filled by the server (never by the respondent) — e.g. the issued coupon code. */
const SERVER_FILLED_TYPES: ReadonlySet<string> = new Set(REWARD_TYPES)
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// ─── Validation schemas (exported so callers can reuse) ───────────────────────

/**
 * A file answer's `fileUrl` is rendered as an `<a href>` in the owner's
 * dashboard. The public submit endpoint is unauthenticated, so an attacker
 * could send `javascript:` / `data:` here directly (bypassing the real upload
 * route) to get stored XSS against the form owner. Only absolute HTTPS URLs
 * are accepted — that is the only shape the upload route ever produces.
 */
export function isSafeFileUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:"
  } catch {
    return false
  }
}

const fileAnswerSchema = z.object({
  fileUrl: z.string().refine(isSafeFileUrl, "URL de arquivo inválida."),
  fileName: z.string(),
})

export const answerValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
  fileAnswerSchema,
  // Matrix answers. Must not be allowed to smuggle a `fileUrl` key, or the
  // stricter file schema above would be bypassed by falling through the union.
  z
    .record(z.string(), z.string())
    .refine((r) => !("fileUrl" in r), "URL de arquivo inválida."),
  z.null(),
])

export const submitBodySchema = z.object({
  formId: z.string().uuid("ID de formulário inválido."),
  answers: z.record(z.string(), answerValueSchema),
  clientMeta: z
    .object({
      utmSource: z.string().max(200).optional(),
      utmMedium: z.string().max(200).optional(),
      utmCampaign: z.string().max(200).optional(),
      referrer: z.string().max(500).optional(),
      deviceType: z.enum(["desktop", "mobile", "tablet"]).optional(),
    })
    .optional(),
  responseId: z.string().uuid().optional(),
  honeypot: z.string().optional(),
})

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function hashIp(ip: string): string {
  const salt = process.env.IP_HASH_SALT
  if (!salt && process.env.NODE_ENV === "production") {
    throw new Error("IP_HASH_SALT must be set in production")
  }
  return createHash("sha256")
    .update(ip + (salt ?? process.env.NEXT_PUBLIC_SUPABASE_URL))
    .digest("hex")
    .slice(0, 32)
}

// Private IP ranges and localhost — blocked to prevent SSRF
// Covers: RFC1918, link-local, loopback, IPv6 ULA/link-local, 0.0.0.0, and IPv6-mapped IPv4
const PRIVATE_IP_RE =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.0\.0\.0|::1$|fc00:|fe80:|::ffff:)/i

export function isAllowedWebhookUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== "https:") return false
    // Strip IPv6 brackets — URL API returns "[::1]" for IPv6, but regex expects "::1"
    const hostname = parsed.hostname.replace(/^\[|\]$/g, "")
    if (PRIVATE_IP_RE.test(hostname)) return false
    return true
  } catch {
    return false
  }
}

export function isAnswerEmpty(value: AnswerValue | undefined): boolean {
  if (value === null || value === undefined) return true
  if (typeof value === "string") return value.trim() === ""
  if (Array.isArray(value)) return value.length === 0
  // Empty matrix object (Record with no entries)
  if (typeof value === "object" && !("fileUrl" in value) && !Array.isArray(value) && Object.keys(value).length === 0) return true
  return false
}

async function isRateLimited(formId: string, ipHash: string): Promise<boolean> {
  const windowStart = new Date(Date.now() - RATE_LIMIT_WINDOW_MIN * 60 * 1000)
  const [result] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(responses)
    .where(
      and(
        eq(responses.formId, formId),
        gte(responses.startedAt, windowStart),
        sql`${responses.metadata}->>'ipHash' = ${ipHash}`
      )
    )
  return (result?.count ?? 0) >= RATE_LIMIT_MAX
}

// ─── Core submission logic ────────────────────────────────────────────────────

export interface SubmitResult {
  /** Present when the respondent reached a "Cupom garantido" screen. */
  reward?: RewardResult
}

export async function submitResponseCore(params: {
  formId: string
  answers: Record<string, AnswerValue>
  clientMeta?: {
    utmSource?: string
    utmMedium?: string
    utmCampaign?: string
    referrer?: string
    deviceType?: "desktop" | "mobile" | "tablet"
  }
  ipHash: string
  userAgent: string | null
  responseId?: string
  honeypot?: string
}): Promise<SubmitResult> {
  const { formId, answers: parsedAnswers, clientMeta = {}, ipHash, userAgent, responseId, honeypot } = params

  // Bot protection: if honeypot was filled, quietly discard without database or quota impact
  if (honeypot && honeypot.trim().length > 0) {
    return {}
  }

  // 1. Fetch form for status + settings validation
  const form = await db.query.forms.findFirst({
    where: eq(forms.id, formId),
    columns: { id: true, status: true, title: true, settings: true, responseCount: true, createdById: true },
  })

  if (!form) throw new Error("Formulário não encontrado.")
  if (form.status !== "published") throw new Error("Este formulário não está aceitando respostas.")

  // 1b. If the client supplied a responseId (resumed partial session), verify
  // that it belongs to this form and is still open. Without this check, an
  // attacker can complete a partial session from form B while reporting form
  // A's formId — corrupting form B's record and inflating form A's counters /
  // burning form A owner's response quota.
  if (responseId) {
    const existing = await db.query.responses.findFirst({
      where: eq(responses.id, responseId),
      columns: { id: true, formId: true, completedAt: true },
    })
    if (!existing || existing.formId !== formId || existing.completedAt !== null) {
      throw new Error("Sessão de resposta inválida.")
    }
  }

  const settings = form.settings as FormSettings

  // 2. Check owner response quota
  const formOwner = await db.query.users.findFirst({
    where: eq(users.id, form.createdById),
    columns: { responseQuota: true, responseUsed: true, planExpiresAt: true },
  })

  if (formOwner) {
    const planActive = !formOwner.planExpiresAt || formOwner.planExpiresAt > new Date()
    if (!planActive || formOwner.responseUsed >= formOwner.responseQuota) {
      throw new Error("Este formulário atingiu o limite de respostas disponíveis.")
    }
  }

  // 3. Check response limit and closure date
  if (settings.responseLimit !== null && settings.responseLimit !== undefined) {
    if (form.responseCount >= settings.responseLimit) {
      throw new Error("Este formulário atingiu o limite de respostas.")
    }
  }
  if (settings.closedAt && new Date(settings.closedAt) < new Date()) {
    throw new Error("Este formulário foi encerrado e não aceita mais respostas.")
  }

  // 3. Fetch questions for required-field validation + ID allowlist
  const formQuestions = await db
    .select({
      id: questions.id,
      required: questions.required,
      type: questions.type,
      title: questions.title,
      description: questions.description,
      order: questions.order,
      properties: questions.properties,
      logicRules: questions.logicRules,
    })
    .from(questions)
    .where(and(eq(questions.formId, formId), isNull(questions.archivedAt)))
    .orderBy(asc(questions.order))

  const validQuestionIds = new Set(
    formQuestions.filter((q) => !SERVER_FILLED_TYPES.has(q.type)).map((q) => q.id)
  )

  // 4. Validate required fields
  for (const q of formQuestions) {
    if (q.required && !NON_INPUT_TYPES.has(q.type) && !SERVER_FILLED_TYPES.has(q.type)) {
      if (isAnswerEmpty(parsedAnswers[q.id] as AnswerValue | undefined)) {
        throw new Error("Campo obrigatório não preenchido.")
      }
    }
  }

  // 5. Sanitize: only save answers for questions that belong to this form
  // Also strip the "__uploading__" sentinel that the renderer uses to block
  // navigation during an in-progress file upload.
  const sanitizedAnswers = Object.fromEntries(
    Object.entries(parsedAnswers).filter(
      ([qId, v]) => validQuestionIds.has(qId) && v !== "__uploading__"
    )
  ) as Record<string, AnswerValue>

  // 6. Rate limit check
  if (await isRateLimited(formId, ipHash)) {
    throw new Error("Muitas respostas enviadas. Aguarde um momento e tente novamente.")
  }

  // 6b. Coupon screen: replay the form's logic to confirm the respondent
  // actually reaches it, and derive the "one per person" identity.
  const typedQuestions: Question[] = formQuestions.flatMap((q) =>
    isQuestionType(q.type)
      ? [{
        id: q.id,
        formId,
        type: q.type,
        title: q.title,
        description: q.description ?? undefined,
        required: q.required,
        order: q.order,
        properties: q.properties ?? {},
        logicRules: q.logicRules ?? [],
      }]
      : []
  )
  const couponQuestion = findReachedCoupon(typedQuestions, sanitizedAnswers)
  const couponIdentity = couponQuestion ? pickCouponIdentity(typedQuestions, sanitizedAnswers) : null
  const couponIdentityHash =
    couponQuestion && couponIdentity ? hashCouponIdentity(couponIdentity, couponQuestion.id) : null

  // 7-9. Atomically save answers and mark complete
  const answerList = Object.entries(sanitizedAnswers).map(([questionId, value]) => ({
    questionId,
    value,
  }))

  const { row: response, reward: issuedReward } = await db.transaction(async (tx) => {
    let targetId: string

    if (responseId) {
      // Partial session: use existing response record
      targetId = responseId
    } else {
      // New submission: create response record now
      const [created] = await tx
        .insert(responses)
        .values({
          formId,
          metadata: {
            userAgent,
            ipHash,
            utmSource: clientMeta.utmSource ?? null,
            utmMedium: clientMeta.utmMedium ?? null,
            utmCampaign: clientMeta.utmCampaign ?? null,
            referrer: clientMeta.referrer ?? null,
            deviceType: clientMeta.deviceType ?? null,
          },
        })
        .returning()
      targetId = created.id
    }

    if (answerList.length > 0) {
      await tx
        .insert(answers)
        .values(
          answerList.map((a) => ({
            responseId: targetId,
            questionId: a.questionId,
            value: a.value,
          }))
        )
        .onConflictDoUpdate({
          target: [answers.responseId, answers.questionId],
          set: { value: sql`excluded.value`, answeredAt: new Date() },
        })
    }

    let txReward: RewardResult | undefined
    if (couponQuestion) {
      txReward = await issueCouponInTx(tx, {
        formId,
        questionId: couponQuestion.id,
        properties: couponQuestion.properties,
        responseId: targetId,
        identityHash: couponIdentityHash,
      })
    }

    await tx
      .update(responses)
      .set({ completedAt: new Date(), lastActiveAt: new Date() })
      .where(eq(responses.id, targetId))

    await tx
      .update(forms)
      .set({ responseCount: sql`${forms.responseCount} + 1` })
      .where(eq(forms.id, formId))

    await tx
      .update(users)
      .set({ responseUsed: sql`${users.responseUsed} + 1` })
      .where(eq(users.id, form.createdById))

    const [row] = await tx
      .select()
      .from(responses)
      .where(eq(responses.id, targetId))

    return { row, reward: txReward }
  }).catch(() => {
    throw new Error("Falha ao registrar resposta.")
  })

  let reward = issuedReward

  // The coupon code is part of the response from here on (notifications,
  // webhooks, Sheets).
  if (couponQuestion && reward?.status === "issued") {
    sanitizedAnswers[couponQuestion.id] = reward.code

    // 9b. Coupon by e-mail (fire-and-forget) to the first valid e-mail answered.
    if (couponQuestion.properties.couponSendEmail) {
      const leadEmail = formQuestions
        .filter((q) => q.type === "email")
        .map((q) => sanitizedAnswers[q.id])
        .find((v): v is string => typeof v === "string" && EMAIL_REGEX.test(v.trim()))
      if (leadEmail) {
        reward = { ...reward, emailed: true }
        sendCouponEmail({
          toEmail: leadEmail.trim(),
          formTitle: form.title,
          screenTitle: couponQuestion.title,
          code: reward.code,
          discount: reward.discount,
          expiresAt: reward.expiresAt,
          instructions: couponQuestion.description ?? null,
        }).catch((err) => console.error("[coupon email]", err))
      }
    }
  }

  // 10. Send email notification (fire-and-forget, supports comma-separated recipients)
  if (settings.notifyOnResponse && settings.notificationEmail) {
    const recipients = settings.notificationEmail
      .split(",")
      .map((e) => e.trim())
      .filter((e) => EMAIL_REGEX.test(e))
    if (recipients.length > 0) {
      sendResponseNotification({
        toEmail: recipients,
        formId,
        formTitle: form.title,
        questions: formQuestions.map((q) => ({ id: q.id, title: q.title, type: q.type, order: q.order })),
        answers: sanitizedAnswers,
      }).catch((err) => console.error("[email notification]", err))
    }
  }

  // 10b. First-response milestone email (fire-and-forget)
  if (form.responseCount === 0) {
    db.query.users
      .findFirst({ where: eq(users.id, form.createdById), columns: { email: true } })
      .then((creator) => {
        if (creator?.email) {
          sendFirstResponseEmail({ toEmail: creator.email, formId, formTitle: form.title }).catch(() => { })
        }
      })
      .catch(() => { })
  }

  // 10c. Auto-Responder / Email to Lead (fire-and-forget)
  if (
    settings.autoResponderEnabled &&
    settings.autoResponderEmailFieldId &&
    sanitizedAnswers[settings.autoResponderEmailFieldId]
  ) {
    const rawLeadEmail = sanitizedAnswers[settings.autoResponderEmailFieldId]
    const leadEmail = typeof rawLeadEmail === "string" ? rawLeadEmail.trim() : ""

    if (EMAIL_REGEX.test(leadEmail)) {
      sendAutoResponderEmail({
        toEmail: leadEmail,
        formTitle: form.title,
        subject: (settings.autoResponderSubject || `Confirmação de Resposta: ${form.title}`).replace(/[\r\n]+/g, " ").trim(),
        bodyRaw: settings.autoResponderBody || "Recebemos sua resposta com sucesso! Obrigado.",
      }).catch((err) => console.error("[auto-responder]", err))
    }
  }

  // 11. Fire webhooks (fire-and-forget)
  const { data: webhooks } = await getIntegrationsByForm(formId, "webhook")
  if (webhooks && webhooks.length > 0) {
    const payload = JSON.stringify({
      event: "response.completed",
      formId,
      responseId: response.id,
      answers: sanitizedAnswers,
      submittedAt: new Date().toISOString(),
    })
    for (const wh of webhooks) {
      if (!wh.enabled) continue
      const url = (wh.config as { url?: string })?.url
      if (!url || !isAllowedWebhookUrl(url)) continue
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      }).catch(() => { })
    }
  }

  // 12. Append to Google Sheets (fire-and-forget)
  const { data: sheetsIntegrations } = await getIntegrationsByForm(formId, "google_sheets")
  if (sheetsIntegrations && sheetsIntegrations.length > 0) {
    const questionOrder = formQuestions
      .filter((q) => !NON_INPUT_TYPES.has(q.type))
      .map((q) => ({ id: q.id, title: q.title, order: q.order }))

    for (const integration of sheetsIntegrations) {
      const config = integration.config as IntegrationConfig
      if (!integration.enabled) continue
      if (!config.accessToken || !config.refreshToken || !config.spreadsheetId || !config.sheetName) continue
      try {
        await appendGoogleSheetsRow({
          accessToken: config.accessToken,
          refreshToken: config.refreshToken,
          tokenExpiry: config.tokenExpiry,
          spreadsheetId: config.spreadsheetId,
          sheetName: config.sheetName,
          questionOrder,
          answers: sanitizedAnswers as Record<string, unknown>,
          onTokenRefresh: (newAccessToken, newExpiry) => {
            updateIntegration(integration.id, {
              config: { ...config, accessToken: newAccessToken, tokenExpiry: newExpiry },
            }).catch(() => { })
          },
        })
        // Refetch to pick up any token rotation that onTokenRefresh may have persisted
        // while appendGoogleSheetsRow was running — writing the in-memory `config` here
        // would clobber the fresh access token.
        const { data: fresh } = await getIntegrationsByForm(formId, "google_sheets")
        const freshConfig = (fresh?.find((i) => i.id === integration.id)?.config ?? config) as IntegrationConfig
        const { lastError: _e, lastErrorAt: _ea, ...cleanConfig } = freshConfig
        await updateIntegration(integration.id, { lastTriggeredAt: new Date(), config: cleanConfig })
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Erro desconhecido"
        console.error("[Google Sheets] Falha ao appender linha:", msg, { integrationId: integration.id, spreadsheetId: config.spreadsheetId })
        // invalid_grant = refresh token inválido (revogado, expirado, ou app em modo Testing).
        // Única recuperação é reconectar OAuth — desabilita para evitar tentativas em loop.
        const isInvalidGrant = msg.includes("invalid_grant")
        await updateIntegration(integration.id, {
          enabled: isInvalidGrant ? false : integration.enabled,
          config: { ...config, lastError: msg, lastErrorAt: new Date().toISOString() },
        })
      }
    }
  }

  return reward ? { reward } : {}
}
