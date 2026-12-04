import { z } from "zod"
import { QUESTION_TYPES } from "@/lib/types/form"
import type { Form, FormSettings, LogicRule, QuestionProperties, QuestionType, ThemeConfig } from "@/lib/types/form"

/**
 * What the builder sends to the server on every save (auto-save, publish,
 * update). Validated at the Server Action boundary.
 */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isQuestionType(value: unknown): value is QuestionType {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(QUESTION_TYPES, value)
}

const builderQuestionSchema = z.object({
  id: z.uuid(),
  type: z.custom<QuestionType>(isQuestionType, "Tipo de pergunta inválido"),
  title: z.string().max(2000),
  description: z.string().max(10000).nullable(),
  required: z.boolean(),
  order: z.number().int().min(0),
  properties: z.custom<QuestionProperties>(isPlainObject, "Propriedades inválidas"),
  logicRules: z.custom<LogicRule[]>((v) => Array.isArray(v) && v.every(isPlainObject), "Regras de lógica inválidas"),
})

export const builderPayloadSchema = z.object({
  title: z.string().max(300),
  description: z.string().max(10000).nullable(),
  slug: z.string().min(1).max(120).regex(/^[a-z0-9-]+$/, "Endereço inválido"),
  theme: z.custom<ThemeConfig>(isPlainObject, "Tema inválido"),
  settings: z.custom<FormSettings>(isPlainObject, "Configurações inválidas"),
  questions: z.array(builderQuestionSchema).max(500),
})

export type BuilderPayload = z.infer<typeof builderPayloadSchema>

/** Serializes the builder's form state into the save payload. */
export function toBuilderPayload(form: Form): BuilderPayload {
  return {
    title: form.title,
    description: form.description ?? null,
    slug: form.slug,
    theme: form.theme,
    settings: {
      ...form.settings,
      autoResponderEnabled: form.settings.autoResponderEnabled ?? false,
      autoResponderEmailFieldId: form.settings.autoResponderEmailFieldId ?? null,
      autoResponderSubject: form.settings.autoResponderSubject ?? null,
      autoResponderBody: form.settings.autoResponderBody ?? null,
    },
    questions: form.questions.map((q, i) => ({
      id: q.id,
      type: q.type,
      title: q.title,
      description: q.description ?? null,
      required: q.required,
      order: i,
      properties: q.properties,
      logicRules: q.logicRules,
    })),
  }
}

export { isQuestionType }
