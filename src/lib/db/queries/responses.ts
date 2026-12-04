import { eq, and, desc, asc, sql, inArray, isNull, isNotNull, type SQL } from "drizzle-orm"
import { resultsQuestionTitle } from "../../utils/question-title"
import { db } from "../client"
import { forms, questions, responses, answers } from "../schema"
import type { ResponseMetadata, AnswerValue } from "../schema"
import type { ApiResponse, PaginatedResponse, FormAnalytics, QuestionAnalytics, QuestionType, AnalyticsPeriod } from "../../types/form"
import { aggregateMatrix, aggregateRanking } from "./analytics-aggregation"

// ─── Inferred row types ───────────────────────────────────────────────────────

type ResponseRow = typeof responses.$inferSelect
type AnswerRow = typeof answers.$inferSelect

export type ResponseWithAnswers = ResponseRow & { answers: AnswerRow[] }

// ─── Input types ─────────────────────────────────────────────────────────────

export interface SaveAnswerInput {
  questionId: string
  value: AnswerValue
}

export type FilterPeriod = "today" | "7d" | "30d" | "90d"
export type FilterStatus = "complete" | "partial"
export type FilterDevice = "desktop" | "mobile" | "tablet" | "unknown"

export interface ResponseFilters {
  period?: FilterPeriod
  status?: FilterStatus
  device?: FilterDevice
  source?: string
  answerFilter?: { questionId: string; value: string }
}

// ─── Filter helpers (shared between list, analytics, delete-by-filter) ───────

const SOURCE_EXPR = sql<string>`coalesce(nullif(${responses.metadata}->>'utmSource', ''), nullif(${responses.metadata}->>'referrer', ''), 'Direto')`

function answerExistsWhere(filter: { questionId: string; value: string }): SQL {
  const jsonValue = JSON.stringify(filter.value)
  const arrayValue = JSON.stringify([filter.value])
  return sql`EXISTS (
    SELECT 1 FROM ${answers} a
    WHERE a.response_id = ${responses.id}
      AND a.question_id = ${filter.questionId}
      AND (
        a.value::jsonb = ${jsonValue}::jsonb OR
        a.value::jsonb @> ${arrayValue}::jsonb
      )
  )`
}

function periodWhereForListing(period: FilterPeriod): SQL {
  if (period === "today") {
    return sql`${responses.startedAt} >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'`
  }
  const days = { "7d": 7, "30d": 30, "90d": 90 }[period]
  return sql`${responses.startedAt} >= now() - make_interval(days => ${days})`
}

/**
 * Builds the WHERE clause shared by listing, count, and bulk-delete-by-filter.
 * Always anchored to `formId`. All other clauses are optional.
 */
export function buildResponsesFilter(formId: string, filters?: ResponseFilters): SQL {
  const clauses: SQL[] = [eq(responses.formId, formId)]

  if (filters?.period) clauses.push(periodWhereForListing(filters.period))
  if (filters?.status === "complete") clauses.push(isNotNull(responses.completedAt))
  if (filters?.status === "partial") clauses.push(isNull(responses.completedAt))
  if (filters?.device) {
    clauses.push(sql`coalesce(nullif(${responses.metadata}->>'deviceType', ''), 'unknown') = ${filters.device}`)
  }
  if (filters?.source) clauses.push(sql`${SOURCE_EXPR} = ${filters.source}`)
  if (filters?.answerFilter) clauses.push(answerExistsWhere(filters.answerFilter))

  return and(...clauses)!
}

// ─── Queries ─────────────────────────────────────────────────────────────────

/**
 * Starts a new response session. Call this when the respondent opens the form.
 * Returns the response row with its generated ID, which must be stored client-side
 * and passed to subsequent `saveAnswers` / `completeResponse` calls.
 */
export async function createResponse(
  formId: string,
  metadata: Partial<ResponseMetadata> = {}
): Promise<ApiResponse<ResponseRow>> {
  try {
    const [created] = await db
      .insert(responses)
      .values({
        formId,
        metadata: {
          userAgent: null,
          ipHash: null,
          utmSource: null,
          utmMedium: null,
          utmCampaign: null,
          referrer: null,
          deviceType: null,
          ...metadata,
        },
      })
      .returning()

    return { success: true, data: created }
  } catch (error) {
    return {
      success: false,
      error: {
        code: "DB_ERROR",
        message: error instanceof Error ? error.message : "Database error",
      },
    }
  }
}

/**
 * Batch-upserts answers for a response.
 * Safe to call multiple times — subsequent calls update existing answers.
 * Also updates `lastActiveAt` on the parent response.
 */
export async function saveAnswers(
  responseId: string,
  answerList: SaveAnswerInput[]
): Promise<ApiResponse<AnswerRow[]>> {
  try {
    if (answerList.length === 0) return { success: true, data: [] }

    const result = await db.transaction(async (tx) => {
      const rows = await tx
        .insert(answers)
        .values(
          answerList.map((a) => ({
            responseId,
            questionId: a.questionId,
            value: a.value,
          }))
        )
        .onConflictDoUpdate({
          target: [answers.responseId, answers.questionId],
          set: {
            value: sql`excluded.value`,
            answeredAt: new Date(),
          },
        })
        .returning()

      await tx
        .update(responses)
        .set({ lastActiveAt: new Date() })
        .where(eq(responses.id, responseId))

      return rows
    })

    return { success: true, data: result }
  } catch (error) {
    return {
      success: false,
      error: {
        code: "DB_ERROR",
        message: error instanceof Error ? error.message : "Database error",
      },
    }
  }
}

/**
 * Marks a response as complete and increments the form's `responseCount`.
 * Call this when the respondent reaches the thank-you screen.
 */
export async function completeResponse(
  responseId: string
): Promise<ApiResponse<ResponseRow>> {
  try {
    const result = await db.transaction(async (tx) => {
      const [completed] = await tx
        .update(responses)
        .set({ completedAt: new Date(), lastActiveAt: new Date() })
        .where(eq(responses.id, responseId))
        .returning()

      if (!completed) return null

      await tx
        .update(forms)
        .set({ responseCount: sql`${forms.responseCount} + 1` })
        .where(eq(forms.id, completed.formId))

      return completed
    })

    if (!result) {
      return { success: false, error: { code: "NOT_FOUND", message: "Response not found" } }
    }

    return { success: true, data: result }
  } catch (error) {
    return {
      success: false,
      error: {
        code: "DB_ERROR",
        message: error instanceof Error ? error.message : "Database error",
      },
    }
  }
}

/**
 * Returns paginated responses for a form, newest first.
 * Each response includes its answers array.
 */
export async function getResponsesByForm(
  formId: string,
  page: number,
  pageSize: number,
  filters?: ResponseFilters,
): Promise<PaginatedResponse<ResponseWithAnswers>> {
  try {
    const offset = (page - 1) * pageSize
    // Listing-only: hide "noise" rows (started form, never answered anything)
    const meaningfulRow = sql`(${responses.completedAt} IS NOT NULL OR EXISTS (
      SELECT 1 FROM ${answers} a WHERE a.response_id = ${responses.id}
    ))`
    const where = and(buildResponsesFilter(formId, filters), meaningfulRow)!

    const [totalResult, rows] = await Promise.all([
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(responses)
        .where(where),

      db.query.responses.findMany({
        where,
        orderBy: [desc(responses.startedAt)],
        limit: pageSize,
        offset,
        with: { answers: true },
      }),
    ])

    const total = totalResult[0]?.total ?? 0
    const totalPages = Math.ceil(total / pageSize)

    return {
      success: true,
      data: rows,
      pagination: { page, pageSize, total, totalPages },
    }
  } catch (error) {
    return {
      success: false,
      error: {
        code: "DB_ERROR",
        message: error instanceof Error ? error.message : "Database error",
      },
      pagination: { page, pageSize, total: 0, totalPages: 0 },
    }
  }
}

/**
 * Lightweight form-level counters (all-time, no period scoping, no per-question aggregation).
 * Used for the summary cards above the responses table.
 */
export async function getFormCounters(formId: string): Promise<ApiResponse<{
  total: number
  completed: number
  averageCompletionTime: number
  totalViews: number
}>> {
  try {
    const [statsRows, form] = await Promise.all([
      db
        .select({
          total: sql<number>`count(*)::int`,
          completed: sql<number>`count(case when ${responses.completedAt} is not null then 1 end)::int`,
          avgSeconds: sql<number | null>`avg(case when ${responses.completedAt} is not null then extract(epoch from (${responses.completedAt} - ${responses.startedAt})) end)`,
        })
        .from(responses)
        .where(eq(responses.formId, formId)),
      db.query.forms.findFirst({
        where: eq(forms.id, formId),
        columns: { viewCount: true },
      }),
    ])

    const stats = statsRows[0]
    return {
      success: true,
      data: {
        total: stats?.total ?? 0,
        completed: stats?.completed ?? 0,
        averageCompletionTime: Math.round(stats?.avgSeconds ?? 0),
        totalViews: form?.viewCount ?? 0,
      },
    }
  } catch (error) {
    return {
      success: false,
      error: {
        code: "DB_ERROR",
        message: error instanceof Error ? error.message : "Database error",
      },
    }
  }
}

/**
 * Fast count of total (not necessarily completed) responses for a form.
 */
export async function getResponseCount(formId: string): Promise<ApiResponse<number>> {
  try {
    const [result] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(responses)
      .where(eq(responses.formId, formId))

    return { success: true, data: result?.total ?? 0 }
  } catch (error) {
    return {
      success: false,
      error: {
        code: "DB_ERROR",
        message: error instanceof Error ? error.message : "Database error",
      },
    }
  }
}

const LAYOUT_TYPES = new Set(["welcome", "statement", "thank_you"])
const SELECTION_TYPES = new Set(["multiple_choice", "dropdown", "yes_no"])
const CHECKBOX_TYPES = new Set(["checkbox"])
const NUMERIC_TYPES = new Set(["rating", "scale", "nps", "number", "opinion_scale"])

const PERIOD_DAYS: Record<Exclude<AnalyticsPeriod, "all">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
}

function periodWhere(period: AnalyticsPeriod): SQL | undefined {
  if (period === "all") return undefined
  const days = PERIOD_DAYS[period]
  return sql`${responses.startedAt} >= now() - make_interval(days => ${days})`
}

/**
 * Computes analytics for a form within a time window (default last 30 days).
 *  - Total responses, completion rate, avg time (period-scoped)
 *  - totalViews: cumulative, not scoped (form-level counter)
 *  - Responses by day, dropoff, per-question stats, sources, hour heatmap, devices
 *    — all scoped to the period
 */
export async function getFormAnalytics(
  formId: string,
  period: AnalyticsPeriod = "30d",
  answerFilter?: { questionId: string; value: string } | null
): Promise<ApiResponse<FormAnalytics>> {
  try {
    const periodFilter = periodWhere(period)
    let formWhere = periodFilter
      ? and(eq(responses.formId, formId), periodFilter)
      : eq(responses.formId, formId)
      
    if (answerFilter) {
      formWhere = and(formWhere, answerExistsWhere(answerFilter))
    }

    // ── 1. Form-level counters ───────────────────────────────────────────────
    const form = await db.query.forms.findFirst({
      where: eq(forms.id, formId),
      columns: { viewCount: true, responseCount: true },
    })

    if (!form) {
      return { success: false, error: { code: "NOT_FOUND", message: "Form not found" } }
    }

    // ── 2. Response completion stats + mobile detection ───────────────────────
    const [stats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        completed: sql<number>`count(case when ${responses.completedAt} is not null then 1 end)::int`,
        avgSeconds: sql<number | null>`
          avg(extract(epoch from (${responses.completedAt} - ${responses.startedAt})))
        `,
        mobileCount: sql<number>`
          count(case when
            lower(${responses.metadata}->>'userAgent') like '%mobile%' or
            lower(${responses.metadata}->>'userAgent') like '%android%' or
            lower(${responses.metadata}->>'userAgent') like '%iphone%'
          then 1 end)::int
        `,
      })
      .from(responses)
      .where(formWhere)

    const total = stats?.total ?? 0
    const completed = stats?.completed ?? 0
    const completionRate = total > 0 ? completed / total : 0
    const averageCompletionTime = Math.round(stats?.avgSeconds ?? 0)
    const mobilePercentage = total > 0 ? (stats?.mobileCount ?? 0) / total : 0

    // ── 3. Responses per day (scoped to period) ──────────────────────────────
    const responsesByDay = await db
      .select({
        date: sql<string>`date(${responses.startedAt})::text`,
        count: sql<number>`count(*)::int`,
      })
      .from(responses)
      .where(formWhere)
      .groupBy(sql`date(${responses.startedAt})`)
      .orderBy(sql`date(${responses.startedAt})`)

    // ── 4. Questions metadata ─────────────────────────────────────────────────
    const formQuestions = await db
      .select({ id: questions.id, title: questions.title, type: questions.type, properties: questions.properties, archivedAt: questions.archivedAt })
      .from(questions)
      .where(eq(questions.formId, formId))
      .orderBy(asc(questions.order))

    // ── 5. Dropoff by question ────────────────────────────────────────────────
    const answerCounts = await db
      .select({
        questionId: answers.questionId,
        respondentCount: sql<number>`count(distinct ${answers.responseId})::int`,
      })
      .from(answers)
      .innerJoin(responses, eq(answers.responseId, responses.id))
      .where(formWhere)
      .groupBy(answers.questionId)

    const answerCountMap = new Map(
      answerCounts.map((a) => [a.questionId, a.respondentCount])
    )

    // Removed (archived) questions are no longer asked, so they'd distort the funnel
    const dropoffByQuestion = formQuestions.filter((q) => !q.archivedAt).map((q) => ({
      questionId: q.id,
      dropoffRate: total > 0 ? 1 - (answerCountMap.get(q.id) ?? 0) / total : 0,
    }))

    // ── 6. Per-question answer distributions ─────────────────────────────────
    const inputQuestions = formQuestions.filter((q) => !LAYOUT_TYPES.has(q.type))

    const questionStats: QuestionAnalytics[] = []

    if (inputQuestions.length > 0) {
      const allAnswers = await db
        .select({ questionId: answers.questionId, value: answers.value })
        .from(answers)
        .innerJoin(responses, eq(answers.responseId, responses.id))
        .where(and(formWhere, inArray(answers.questionId, inputQuestions.map((q) => q.id))))

      // Group raw answers by questionId
      const byQuestion = new Map<string, unknown[]>()
      for (const a of allAnswers) {
        const arr = byQuestion.get(a.questionId) ?? []
        arr.push(a.value)
        byQuestion.set(a.questionId, arr)
      }

      for (const q of inputQuestions) {
        const qAnswers = byQuestion.get(q.id) ?? []
        const totalAnswers = qAnswers.length
        const skipRate = total > 0 ? 1 - totalAnswers / total : 0
        const base = {
          questionId: q.id,
          questionTitle: resultsQuestionTitle(q),
          questionType: q.type as QuestionType,
          totalAnswers,
          skipRate,
        }

        // Selection (multiple_choice, dropdown, yes_no)
        if (SELECTION_TYPES.has(q.type)) {
          const counts = new Map<string, number>()
          for (const v of qAnswers) {
            const key = q.type === "yes_no"
              ? (v === true || v === "true" ? "Sim" : v === false || v === "false" ? "Não" : "")
              : String(v ?? "")
            if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
          }
          const optionCounts = Array.from(counts.entries())
            .map(([option, count]) => ({
              option,
              count,
              percentage: totalAnswers > 0 ? count / totalAnswers : 0,
            }))
            .sort((a, b) => b.count - a.count)
          questionStats.push({ ...base, optionCounts })
          continue
        }

        // Checkbox (value is string[])
        if (CHECKBOX_TYPES.has(q.type)) {
          const counts = new Map<string, number>()
          for (const v of qAnswers) {
            const items = Array.isArray(v) ? v : [String(v ?? "")]
            for (const item of items) {
              if (item) counts.set(item, (counts.get(item) ?? 0) + 1)
            }
          }
          const optionCounts = Array.from(counts.entries())
            .map(([option, count]) => ({
              option,
              count,
              percentage: totalAnswers > 0 ? count / totalAnswers : 0,
            }))
            .sort((a, b) => b.count - a.count)
          questionStats.push({ ...base, optionCounts })
          continue
        }

        // Numeric (rating, scale, nps, number)
        if (NUMERIC_TYPES.has(q.type)) {
          const nums = qAnswers
            .map((v) => (typeof v === "number" ? v : parseFloat(String(v ?? ""))))
            .filter((n) => !isNaN(n))

          if (nums.length === 0) { questionStats.push(base); continue }

          const avg = nums.reduce((a, b) => a + b, 0) / nums.length
          const distMap = new Map<number, number>()
          for (const n of nums) distMap.set(n, (distMap.get(n) ?? 0) + 1)
          const distribution = Array.from(distMap.entries())
            .map(([value, count]) => ({ value, count }))
            .sort((a, b) => a.value - b.value)

          let npsScore: number | undefined
          let npsPromoters: number | undefined
          let npsPassives: number | undefined
          let npsDetractors: number | undefined

          const props = q.properties as {
            scaleMin?: number; scaleMax?: number
            scaleMinLabel?: string; scaleMaxLabel?: string
            ratingMax?: number; ratingStyle?: string
          } | null
          const isNpsScale = q.type === "scale" && props?.scaleMin === 0 && props?.scaleMax === 10
          if (q.type === "nps" || isNpsScale) {
            const promoters = nums.filter((n) => n >= 9).length
            const passives = nums.filter((n) => n >= 7 && n <= 8).length
            const detractors = nums.filter((n) => n <= 6).length
            npsScore = Math.round(((promoters - detractors) / nums.length) * 100)
            npsPromoters = Math.round((promoters / nums.length) * 100)
            npsPassives = Math.round((passives / nums.length) * 100)
            npsDetractors = Math.round((detractors / nums.length) * 100)
          }

          questionStats.push({
            ...base,
            average: Math.round(avg * 10) / 10,
            min: Math.min(...nums),
            max: Math.max(...nums),
            distribution,
            // Rating context
            ...(q.type === "rating" && {
              ratingMax: props?.ratingMax ?? 5,
              ratingStyle: (props?.ratingStyle ?? "stars") as "stars" | "hearts" | "thumbs" | "numbers",
            }),
            // Scale context (non-NPS)
            ...(!isNpsScale && q.type === "scale" && {
              scaleMin: props?.scaleMin ?? 1,
              scaleMax: props?.scaleMax ?? 10,
              scaleMinLabel: props?.scaleMinLabel,
              scaleMaxLabel: props?.scaleMaxLabel,
            }),
            npsScore,
            npsPromoters,
            npsPassives,
            npsDetractors,
          })
          continue
        }

        // File upload — show file names as text samples
        if (q.type === "file_upload") {
          const fileNames = qAnswers
            .filter((v) => typeof v === "object" && v !== null && "fileName" in (v as object))
            .slice(-5)
            .reverse()
            .map((v) => (v as { fileName: string }).fileName)
          questionStats.push({ ...base, textSamples: fileNames })
          continue
        }

        // Signature — count only, no text rendering
        if (q.type === "signature") {
          questionStats.push(base)
          continue
        }

        // Matrix — value is Record<rowLabel, colLabel>
        if (q.type === "matrix") {
          const props = q.properties as { matrixRows?: string[]; matrixColumns?: string[] } | null
          const matrixData = aggregateMatrix(qAnswers, props?.matrixRows ?? [], props?.matrixColumns ?? [])
          questionStats.push({ ...base, matrixData })
          continue
        }

        // Ranking — value is string[] in chosen order
        if (q.type === "ranking") {
          const rankingData = aggregateRanking(qAnswers)
          questionStats.push({ ...base, rankingData })
          continue
        }

        // Text types — store last 5 non-empty samples
        const textSamples = qAnswers
          .filter((v) => typeof v === "string" && (v as string).trim().length > 0)
          .slice(-5)
          .reverse() as string[]
        questionStats.push({ ...base, textSamples })
      }
    }

    // ── 7. Source breakdown with completion rate + avg time ───────────────────
    const SOURCE_EXPR = sql<string>`coalesce(nullif(${responses.metadata}->>'utmSource', ''), nullif(${responses.metadata}->>'referrer', ''), 'Direto')`
    const sourceRows = await db
      .select({
        source: SOURCE_EXPR,
        count: sql<number>`count(*)::int`,
        completed: sql<number>`count(case when ${responses.completedAt} is not null then 1 end)::int`,
        avgSeconds: sql<number | null>`avg(case when ${responses.completedAt} is not null then extract(epoch from (${responses.completedAt} - ${responses.startedAt})) end)`,
      })
      .from(responses)
      .where(formWhere)
      .groupBy(SOURCE_EXPR)
      .orderBy(sql`count(*) desc`)

    const sourceBreakdown = sourceRows.map((r) => ({
      source: r.source,
      count: r.count,
      percentage: total > 0 ? r.count / total : 0,
      completionRate: r.count > 0 ? r.completed / r.count : 0,
      avgTime: Math.round(r.avgSeconds ?? 0),
    }))

    // ── 8. Heatmap: responses by day-of-week × hour (America/Sao_Paulo) ───────
    const hourRows = await db
      .select({
        dow: sql<number>`extract(dow from ${responses.startedAt} at time zone 'America/Sao_Paulo')::int`,
        hour: sql<number>`extract(hour from ${responses.startedAt} at time zone 'America/Sao_Paulo')::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(responses)
      .where(formWhere)
      .groupBy(
        sql`extract(dow from ${responses.startedAt} at time zone 'America/Sao_Paulo')`,
        sql`extract(hour from ${responses.startedAt} at time zone 'America/Sao_Paulo')`,
      )

    const responsesByHour = hourRows.map((r) => ({ dow: r.dow, hour: r.hour, count: r.count }))

    // ── 9. Device breakdown ───────────────────────────────────────────────────
    const deviceRows = await db
      .select({
        device: sql<string>`coalesce(nullif(${responses.metadata}->>'deviceType', ''), 'unknown')`,
        count: sql<number>`count(*)::int`,
      })
      .from(responses)
      .where(formWhere)
      .groupBy(sql`coalesce(nullif(${responses.metadata}->>'deviceType', ''), 'unknown')`)
      .orderBy(sql`count(*) desc`)

    const deviceBreakdown = deviceRows.map((r) => ({
      device: r.device,
      count: r.count,
      percentage: total > 0 ? r.count / total : 0,
    }))

    return {
      success: true,
      data: {
        totalViews: form.viewCount,
        totalResponses: total,
        completionRate,
        averageCompletionTime,
        responsesByDay,
        dropoffByQuestion,
        questionStats,
        mobilePercentage,
        sourceBreakdown,
        deviceBreakdown,
        responsesByHour,
      },
    }
  } catch (error) {
    return {
      success: false,
      error: {
        code: "DB_ERROR",
        message: error instanceof Error ? error.message : "Database error",
      },
    }
  }
}

// ─── Bulk Import ────────────────────────────────────────────────────────────

interface BulkImportRow {
  timestamp: Date | null
  answers: { questionId: string; value: AnswerValue }[]
}

/**
 * Imports CSV-parsed responses in batches of 100.
 * Each response is marked with `importedAt` in metadata.
 * Also increments the form's `responseCount`.
 */
export async function bulkImportResponses(
  formId: string,
  rows: BulkImportRow[],
): Promise<ApiResponse<{ imported: number; errors: number }>> {
  const BATCH_SIZE = 100
  let imported = 0
  let errors = 0
  const importedAt = new Date().toISOString()

  try {
    for (let start = 0; start < rows.length; start += BATCH_SIZE) {
      const batch = rows.slice(start, start + BATCH_SIZE)

      await db.transaction(async (tx) => {
        for (const row of batch) {
          try {
            const now = row.timestamp ?? new Date()

            const [created] = await tx
              .insert(responses)
              .values({
                formId,
                startedAt: now,
                completedAt: now,
                lastActiveAt: now,
                metadata: {
                  userAgent: null,
                  ipHash: null,
                  utmSource: null,
                  utmMedium: null,
                  utmCampaign: null,
                  referrer: null,
                  deviceType: null,
                  importedAt,
                } as ResponseMetadata & { importedAt: string },
              })
              .returning({ id: responses.id })

            if (row.answers.length > 0) {
              await tx.insert(answers).values(
                row.answers.map((a) => ({
                  responseId: created.id,
                  questionId: a.questionId,
                  value: a.value,
                })),
              )
            }

            imported++
          } catch {
            errors++
          }
        }
      })
    }

    // Update form response count
    if (imported > 0) {
      await db
        .update(forms)
        .set({ responseCount: sql`${forms.responseCount} + ${imported}` })
        .where(eq(forms.id, formId))
    }

    return { success: true, data: { imported, errors } }
  } catch (error) {
    return {
      success: false,
      error: {
        code: "DB_ERROR",
        message: error instanceof Error ? error.message : "Database error",
      },
    }
  }
}

// ─── Synthetic Respondents (SSR) Bulk Insert ────────────────────────────────

export interface SyntheticResponseInsert {
  personaSummary: string
  archetype: string
  deviceType: "desktop" | "mobile" | "tablet"
  durationSeconds: number
  answers: { questionId: string; value: AnswerValue }[]
}

export async function insertSyntheticResponses(
  formId: string,
  sourceLabel: string,
  items: SyntheticResponseInsert[]
): Promise<ApiResponse<{ inserted: number }>> {
  if (items.length === 0) {
    return { success: true, data: { inserted: 0 } }
  }

  try {
    let inserted = 0
    await db.transaction(async (tx) => {
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        const completedAt = new Date(Date.now() - (items.length - i) * 1000)
        const startedAt = new Date(
          completedAt.getTime() - Math.max(15, item.durationSeconds) * 1000
        )

        const [created] = await tx
          .insert(responses)
          .values({
            formId,
            startedAt,
            completedAt,
            lastActiveAt: completedAt,
            metadata: {
              userAgent: `Persona SSR: ${item.personaSummary}`,
              ipHash: null,
              utmSource: sourceLabel,
              utmMedium: "synthetic_ssr",
              utmCampaign: item.archetype,
              referrer: null,
              deviceType: item.deviceType,
            },
          })
          .returning({ id: responses.id })

        if (item.answers.length > 0) {
          await tx.insert(answers).values(
            item.answers.map((a) => ({
              responseId: created.id,
              questionId: a.questionId,
              value: a.value,
            }))
          )
        }
        inserted++
      }

      if (inserted > 0) {
        await tx
          .update(forms)
          .set({ responseCount: sql`${forms.responseCount} + ${inserted}` })
          .where(eq(forms.id, formId))
      }
    })

    return { success: true, data: { inserted } }
  } catch (error) {
    return {
      success: false,
      error: {
        code: "DB_ERROR",
        message: error instanceof Error ? error.message : "Database error",
      },
    }
  }
}
