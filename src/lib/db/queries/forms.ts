import { cache } from "react"
import { randomUUID } from "crypto"
import { eq, desc, isNull, sql, getTableColumns } from "drizzle-orm"
import { db } from "../client"
import { forms, questions } from "../schema"
import type { FormThemeConfig, FormSettings, FormDraft } from "../schema"
import type { ApiResponse } from "../../types/form"
import { generateSlug } from "../../utils/slug"
import { DEFAULT_SETTINGS, DEFAULT_THEME } from "../../utils/map-db-form"

// ─── Inferred row types ───────────────────────────────────────────────────────

type FormRow = typeof forms.$inferSelect
type QuestionRow = typeof questions.$inferSelect

export type FormListItem = FormRow & { questionCount: number }
export type FormWithQuestions = FormRow & {
  questions: QuestionRow[]
  createdBy?: { plan: string } | null
}

// ─── Input types ─────────────────────────────────────────────────────────────

export interface CreateFormInput {
  workspaceId: string
  createdById: string
  title?: string
  description?: string
  settings?: FormSettings
  theme?: FormThemeConfig
}

export type UpdateFormInput = Partial<
  Pick<FormRow, "title" | "description" | "slug" | "theme" | "settings">
>

// ─── Queries ─────────────────────────────────────────────────────────────────

/**
 * Lists all forms in a workspace, ordered by most recently updated.
 * Includes a computed `questionCount` alongside the stored `responseCount`.
 */
export async function getFormsByWorkspace(
  workspaceId: string
): Promise<ApiResponse<FormListItem[]>> {
  try {
    const result = await db
      .select({
        ...getTableColumns(forms),
        questionCount: sql<number>`(
          select count(*) from ${questions}
          where ${questions.formId} = ${forms.id} and ${questions.archivedAt} is null
        )::int`,
      })
      .from(forms)
      .where(eq(forms.workspaceId, workspaceId))
      .orderBy(desc(forms.updatedAt))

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
 * Fetches a published form by slug for the public renderer.
 * Includes all questions ordered by `order` asc.
 */
export const getFormBySlug = cache(
  async (slug: string): Promise<ApiResponse<FormWithQuestions | null>> => {
    try {
      const form = await db.query.forms.findFirst({
        where: eq(forms.slug, slug),
        with: {
          questions: { where: isNull(questions.archivedAt), orderBy: (q, { asc }) => [asc(q.order)] },
          createdBy: { columns: { plan: true } },
        },
      })

      return { success: true, data: form ?? null }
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
)

/**
 * Fetches a form by ID with its questions ordered by `order` asc.
 * Archived questions are excluded unless `includeArchived` — results views
 * need them to show answers collected before the question was removed.
 */
export async function getFormById(
  formId: string,
  options: { includeArchived?: boolean } = {}
): Promise<ApiResponse<FormWithQuestions | null>> {
  try {
    const form = await db.query.forms.findFirst({
      where: eq(forms.id, formId),
      with: {
        questions: {
          where: options.includeArchived ? undefined : isNull(questions.archivedAt),
          orderBy: (q, { asc }) => [asc(q.order)],
        },
      },
    })

    return { success: true, data: form ?? null }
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
 * Creates a new form with a generated slug. Returns the created form row.
 */
export async function createForm(
  input: CreateFormInput
): Promise<ApiResponse<FormRow>> {
  try {
    const title = input.title ?? "Formulário sem título"
    const slug = generateSlug(title)

    const [created] = await db
      .insert(forms)
      .values({
        workspaceId: input.workspaceId,
        createdById: input.createdById,
        title,
        description: input.description,
        slug,
        settings: input.settings ?? DEFAULT_SETTINGS,
        theme: input.theme ?? DEFAULT_THEME,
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
 * Partially updates a form. Only the provided fields are changed.
 * `updatedAt` is always refreshed.
 */
export async function updateForm(
  formId: string,
  input: UpdateFormInput
): Promise<ApiResponse<FormRow>> {
  try {
    const [updated] = await db
      .update(forms)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(forms.id, formId))
      .returning()

    if (!updated) {
      return { success: false, error: { code: "NOT_FOUND", message: "Form not found" } }
    }

    return { success: true, data: updated }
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
 * Deletes a form and all its cascaded data (questions, responses, answers).
 */
export async function deleteForm(formId: string): Promise<ApiResponse<void>> {
  try {
    await db.delete(forms).where(eq(forms.id, formId))
    return { success: true }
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
 * Publishes a form: sets status to "published" and records `publishedAt`.
 */
export async function publishForm(formId: string): Promise<ApiResponse<FormRow>> {
  try {
    const [updated] = await db
      .update(forms)
      .set({
        status: "published",
        publishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(forms.id, formId))
      .returning()

    if (!updated) {
      return { success: false, error: { code: "NOT_FOUND", message: "Form not found" } }
    }

    return { success: true, data: updated }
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
 * Duplicates a form (including all questions) as a new draft.
 */
export async function duplicateForm(
  formId: string,
  workspaceId: string,
  createdById: string
): Promise<ApiResponse<FormRow>> {
  try {
    const original = await db.query.forms.findFirst({
      where: eq(forms.id, formId),
      with: { questions: { where: isNull(questions.archivedAt), orderBy: (q, { asc }) => [asc(q.order)] } },
    })
    if (!original) return { success: false, error: { code: "NOT_FOUND", message: "Form not found" } }

    const [newForm] = await db
      .insert(forms)
      .values({
        workspaceId,
        createdById,
        title: `${original.title} (Cópia)`,
        description: original.description,
        slug: generateSlug(original.title + " copia"),
        status: "draft",
        theme: original.theme,
        settings: original.settings,
      })
      .returning()

    if (original.questions.length > 0) {
      const idMap = new Map<string, string>()
      
      const newQuestions = original.questions.map((q) => {
        const newId = randomUUID()
        idMap.set(q.id, newId)
        return {
          id: newId,
          formId: newForm.id,
          type: q.type,
          title: q.title,
          description: q.description,
          required: q.required,
          order: q.order,
          properties: q.properties,
          logicRules: q.logicRules,
        }
      })

      for (const q of newQuestions) {
        if (q.logicRules && q.logicRules.length > 0) {
          q.logicRules = q.logicRules.map((rule) => {
            const updatedCondition = { ...rule.condition }
            if (updatedCondition.questionId && idMap.has(updatedCondition.questionId)) {
              updatedCondition.questionId = idMap.get(updatedCondition.questionId)!
            }
            const updatedAction = { ...rule.action }
            if (updatedAction.targetQuestionId && idMap.has(updatedAction.targetQuestionId)) {
              updatedAction.targetQuestionId = idMap.get(updatedAction.targetQuestionId)!
            }
            return {
              ...rule,
              id: randomUUID(),
              condition: updatedCondition,
              action: updatedAction,
            }
          })
        }
      }

      await db.insert(questions).values(newQuestions)
    }

    return { success: true, data: newForm }
  } catch (error) {
    return { success: false, error: { code: "DB_ERROR", message: error instanceof Error ? error.message : "Database error" } }
  }
}

/**
 * Stores unpublished builder edits for a live form. The public form keeps
 * reading the regular columns/questions until the draft is applied.
 */
export async function saveFormDraft(formId: string, draft: FormDraft): Promise<ApiResponse<void>> {
  try {
    await db.update(forms).set({ draft }).where(eq(forms.id, formId))
    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: { code: "DB_ERROR", message: error instanceof Error ? error.message : "Database error" },
    }
  }
}

/** Drops unpublished builder edits (after applying or discarding them). */
export async function clearFormDraft(formId: string): Promise<ApiResponse<void>> {
  try {
    await db.update(forms).set({ draft: null }).where(eq(forms.id, formId))
    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: { code: "DB_ERROR", message: error instanceof Error ? error.message : "Database error" },
    }
  }
}

/**
 * Sets a form's status to "closed" (stops accepting responses).
 */
export async function closeForm(formId: string): Promise<ApiResponse<FormRow>> {
  try {
    const [updated] = await db
      .update(forms)
      .set({ status: "closed", updatedAt: new Date() })
      .where(eq(forms.id, formId))
      .returning()
    if (!updated) return { success: false, error: { code: "NOT_FOUND", message: "Form not found" } }
    return { success: true, data: updated }
  } catch (error) {
    return { success: false, error: { code: "DB_ERROR", message: error instanceof Error ? error.message : "Database error" } }
  }
}

/**
 * Atomically increments the view count for a form identified by slug.
 * Fire-and-forget — errors are silently swallowed to avoid breaking page loads.
 */
export async function incrementViewCount(slug: string): Promise<void> {
  try {
    await db
      .update(forms)
      .set({ viewCount: sql`${forms.viewCount} + 1` })
      .where(eq(forms.slug, slug))
  } catch {
    // Non-critical — don't propagate
  }
}
