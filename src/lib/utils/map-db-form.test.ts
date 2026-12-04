import { describe, expect, it } from "vitest"
import { applyFormDraft, DEFAULT_SETTINGS, DEFAULT_THEME } from "./map-db-form"
import type { Form } from "@/lib/types/form"
import type { FormDraft } from "@/lib/db/schema"

const live: Form = {
  id: "f1", title: "No ar", slug: "no-ar", status: "published",
  theme: DEFAULT_THEME, settings: DEFAULT_SETTINGS, questions: [],
  responseCount: 12, viewCount: 40, createdAt: "2026-01-01", updatedAt: "2026-01-02",
}

const draft: FormDraft = {
  title: "Editado", description: null, slug: "editado", theme: DEFAULT_THEME, settings: DEFAULT_SETTINGS,
  questions: [
    { id: "11111111-1111-4111-8111-111111111111", type: "cpf", title: "CPF", description: null, required: true, order: 0, properties: {}, logicRules: [] },
    { id: "22222222-2222-4222-8222-222222222222", type: "nao-existe", title: "?", description: null, required: false, order: 1, properties: {}, logicRules: [] },
  ],
  savedAt: "2026-12-04T12:00:00Z",
}

describe("applyFormDraft", () => {
  it("returns the live form when there is no draft", () => {
    expect(applyFormDraft(live, null)).toBe(live)
  })

  it("overlays draft content but keeps live status and counters", () => {
    const merged = applyFormDraft(live, draft)
    expect(merged.title).toBe("Editado")
    expect(merged.slug).toBe("editado")
    expect(merged.status).toBe("published")
    expect(merged.responseCount).toBe(12)
    expect(merged.questions[0]).toMatchObject({ formId: "f1", type: "cpf", required: true })
  })

  it("drops questions with unknown types", () => {
    expect(applyFormDraft(live, draft).questions).toHaveLength(1)
  })
})
