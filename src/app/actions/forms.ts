"use server"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import {
  createForm,
  closeForm,
  deleteForm,
  duplicateForm,
  publishForm,
  updateForm,
  saveFormDraft,
  clearFormDraft,
} from "@/lib/db/queries/forms"
import { db } from "@/lib/db/client"
import { forms, users } from "@/lib/db/schema"
import { eq, and, sql as drizzleSql } from "drizzle-orm"
import { upsertQuestions, type UpsertQuestionInput } from "@/lib/db/queries/questions"
import { builderPayloadSchema, type BuilderPayload } from "@/lib/builder-payload"
import { validateCouponScreens } from "@/lib/rewards/coupon"
import { FORM_TEMPLATES } from "@/config/templates"
import { type ApiResponse } from "@/lib/types/form"
import { requireUser, requireFormOwner } from "@/lib/auth"

// ─── Actions ─────────────────────────────────────────────────────────────────

/**
 * Creates a new blank form and redirects to the builder.
 */
export async function createFormAction() {
  const user = await requireUser()

  const result = await createForm({
    workspaceId: user.defaultWorkspace.id,
    createdById: user.id,
    title: "Formulário sem título",
  })

  if (!result.success || !result.data) {
    throw new Error("Falha ao criar formulário.")
  }

  revalidatePath("/dashboard")
  redirect(`/builder/${result.data.id}`)
}

/**
 * Deletes a form and revalidates the dashboard.
 */
export async function deleteFormAction(formId: string) {
  await requireFormOwner(formId)
  await deleteForm(formId)
  revalidatePath("/dashboard")
}

/**
 * Publishes a form (draft → published).
 * Enforces the user's published form quota.
 */
export async function publishFormAction(formId: string) {
  const { user } = await requireFormOwner(formId)
  await assertCanPublish(user.id)

  const result = await publishForm(formId)
  if (!result.success) throw new Error("Falha ao publicar formulário.")
  revalidatePath("/dashboard")
}

function parsePayload(payload: unknown): BuilderPayload {
  const parsed = builderPayloadSchema.safeParse(payload)
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Dados do formulário inválidos.")
  }
  return parsed.data
}

/** Writes the builder state to the live form (columns + questions). */
async function applyPayloadLive(formId: string, payload: BuilderPayload) {
  const [formResult, questionsResult] = await Promise.all([
    updateForm(formId, {
      title: payload.title,
      description: payload.description,
      slug: payload.slug,
      theme: payload.theme,
      settings: payload.settings,
    }),
    // Always sync questions, even when empty: removing every question is a real edit.
    upsertQuestions(formId, payload.questions.map((q) => ({ ...q, formId }))),
  ])
  if (!formResult.success) throw new Error(formResult.error?.message ?? "Falha ao salvar o formulário.")
  if (!questionsResult.success) throw new Error(questionsResult.error?.message ?? "Falha ao salvar as perguntas.")
}

async function assertCanPublish(userId: string) {
  const [owner, publishedResult] = await Promise.all([
    db.query.users.findFirst({
      where: eq(users.id, userId),
      columns: { formQuota: true, planExpiresAt: true },
    }),
    db.select({ total: drizzleSql<number>`count(*)::int` }).from(forms).where(
      and(eq(forms.createdById, userId), eq(forms.status, "published"))
    ),
  ])

  if (owner?.planExpiresAt && owner.planExpiresAt <= new Date()) {
    throw new Error("Seu plano expirou. Renove em /billing para publicar formulários.")
  }

  const publishedCount = publishedResult[0]?.total ?? 0
  const quota = owner?.formQuota ?? 3
  if (publishedCount >= quota) {
    throw new Error(`Limite de ${quota} formulário${quota !== 1 ? "s" : ""} publicado${quota !== 1 ? "s" : ""} atingido. Faça uma recarga para publicar mais.`)
  }
}

function revalidateFormPaths(formId: string, slugs: string[]) {
  revalidatePath("/dashboard")
  revalidatePath(`/builder/${formId}`)
  for (const slug of new Set(slugs)) revalidatePath(`/f/${slug}`)
}

export type SaveDraftResult = ApiResponse<{ mode: "live" | "draft" }>

/**
 * Auto-save target. A form still in draft status isn't public, so changes go
 * straight to it. A published/closed form keeps serving its current version;
 * edits are stored in `forms.draft` until "Atualizar" applies them.
 */
export async function saveFormDraftAction(formId: string, payload: unknown): Promise<SaveDraftResult> {
  try {
    const { form } = await requireFormOwner(formId)
    const data = parsePayload(payload)

    if (form.status === "draft") {
      await applyPayloadLive(formId, data)
      // Draft forms aren't public, and revalidating the builder route would
      // re-render it on every auto-save — the dashboard list is all that changes.
      revalidatePath("/dashboard")
      return { success: true, data: { mode: "live" } }
    }

    const result = await saveFormDraft(formId, { ...data, savedAt: new Date().toISOString() })
    if (!result.success) throw new Error(result.error?.message ?? "Falha ao salvar rascunho.")
    return { success: true, data: { mode: "draft" } }
  } catch (error) {
    return {
      success: false,
      error: { code: "SAVE_ERROR", message: error instanceof Error ? error.message : "Erro ao salvar formulário" },
    }
  }
}

/**
 * Applies the builder state to the live form ("Publicar" / "Atualizar") and
 * clears any pending draft. Publishing a draft-status form checks the quota.
 * Questions removed in the builder that already have answers are archived,
 * not deleted, so collected responses are never lost.
 */
export async function saveAndPublishFormAction(
  formId: string,
  payload: unknown,
  shouldPublish: boolean = false
): Promise<ApiResponse<void>> {
  try {
    const { form, user } = await requireFormOwner(formId)
    const data = parsePayload(payload)
    const couponError = validateCouponScreens(data.questions)
    if (couponError) throw new Error(couponError)

    const publishing = shouldPublish && form.status === "draft"
    if (publishing) await assertCanPublish(user.id)

    await applyPayloadLive(formId, data)
    if (publishing) {
      const published = await publishForm(formId)
      if (!published.success) throw new Error("Falha ao publicar formulário.")
    }
    await clearFormDraft(formId)

    revalidateFormPaths(formId, [form.slug, data.slug])
    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: {
        code: "SAVE_ERROR",
        message: error instanceof Error ? error.message : "Erro ao salvar formulário",
      },
    }
  }
}

/** Throws away unpublished edits of a live form. */
export async function discardFormDraftAction(formId: string): Promise<ApiResponse<void>> {
  try {
    await requireFormOwner(formId)
    const result = await clearFormDraft(formId)
    if (!result.success) throw new Error(result.error?.message ?? "Falha ao descartar alterações.")
    revalidatePath(`/builder/${formId}`)
    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: { code: "DISCARD_ERROR", message: error instanceof Error ? error.message : "Erro ao descartar alterações" },
    }
  }
}

/**
 * Creates a new form pre-populated with a template's questions,
 * then redirects to the builder.
 */
export async function createFormFromTemplateAction(templateId: string) {
  const user = await requireUser()

  const template = FORM_TEMPLATES.find((t) => t.id === templateId)
  if (!template) throw new Error("Template não encontrado.")

  const formResult = await createForm({
    workspaceId: user.defaultWorkspace.id,
    createdById: user.id,
    title: template.title,
  })

  if (!formResult.success || !formResult.data) {
    throw new Error("Falha ao criar formulário.")
  }

  const questions: UpsertQuestionInput[] = template.questions.map((q) => ({
    formId: formResult.data!.id,
    type: q.type,
    title: q.title,
    description: q.description,
    required: q.required,
    order: q.order,
    properties: q.properties ?? {},
    logicRules: [],
  }))

  await upsertQuestions(formResult.data.id, questions)

  revalidatePath("/dashboard")
  redirect(`/builder/${formResult.data.id}`)
}

/**
 * Duplicates a form as a new draft and revalidates the dashboard.
 */
export async function duplicateFormAction(formId: string) {
  const { user } = await requireFormOwner(formId)
  const result = await duplicateForm(formId, user.defaultWorkspace.id, user.id)
  if (!result.success) throw new Error("Falha ao duplicar formulário.")
  revalidatePath("/dashboard")
}

/**
 * Closes a published form (stops accepting responses).
 */
export async function closeFormAction(formId: string) {
  await requireFormOwner(formId)
  const result = await closeForm(formId)
  if (!result.success) throw new Error("Falha ao encerrar formulário.")
  revalidatePath("/dashboard")
}
