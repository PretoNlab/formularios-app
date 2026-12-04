import { describe, expect, it } from "vitest"
import { builderPayloadSchema, toBuilderPayload } from "./builder-payload"
import { createQuestion } from "@/components/builder/builder-constants"
import { DEFAULT_SETTINGS, DEFAULT_THEME } from "@/lib/utils/map-db-form"
import type { Form } from "@/lib/types/form"

function makeForm(): Form {
  const questions = [createQuestion("cpf", "f1", 7), createQuestion("email", "f1", 3)]
  return {
    id: "f1", title: "Teste", slug: "teste-abc123", status: "draft",
    theme: DEFAULT_THEME, settings: DEFAULT_SETTINGS, questions,
    responseCount: 0, viewCount: 0, createdAt: "2026-01-01", updatedAt: "2026-01-01",
  }
}

describe("toBuilderPayload", () => {
  it("produces a payload the server schema accepts", () => {
    expect(builderPayloadSchema.safeParse(toBuilderPayload(makeForm())).success).toBe(true)
  })

  it("renumbers order from the array position", () => {
    expect(toBuilderPayload(makeForm()).questions.map((q) => q.order)).toEqual([0, 1])
  })
})

describe("builderPayloadSchema", () => {
  it("rejects unknown question types", () => {
    const payload = toBuilderPayload(makeForm())
    const bad = { ...payload, questions: [{ ...payload.questions[0], type: "hack" }] }
    expect(builderPayloadSchema.safeParse(bad).success).toBe(false)
  })

  it("rejects slugs with unsafe characters", () => {
    const payload = toBuilderPayload(makeForm())
    expect(builderPayloadSchema.safeParse({ ...payload, slug: "../admin" }).success).toBe(false)
  })

  it("rejects non-object properties", () => {
    const payload = toBuilderPayload(makeForm())
    const bad = { ...payload, questions: [{ ...payload.questions[0], properties: "x" }] }
    expect(builderPayloadSchema.safeParse(bad).success).toBe(false)
  })
})
