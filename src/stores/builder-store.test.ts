import { beforeEach, describe, expect, it, vi, afterEach } from "vitest"
import { useBuilderStore } from "./builder-store"
import { createQuestion } from "@/components/builder/builder-constants"
import { DEFAULT_SETTINGS, DEFAULT_THEME } from "@/lib/utils/map-db-form"
import type { Form } from "@/lib/types/form"

function makeForm(): Form {
  return {
    id: "form-1",
    title: "Teste",
    slug: "teste",
    status: "draft",
    theme: DEFAULT_THEME,
    settings: DEFAULT_SETTINGS,
    questions: [
      createQuestion("short_text", "form-1", 0),
      createQuestion("email", "form-1", 1),
    ],
    responseCount: 0,
    viewCount: 0,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  }
}

const store = () => useBuilderStore.getState()
const types = () => store().form.questions.map((q) => q.type)

describe("builder store", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-04T12:00:00Z"))
    store().setForm(makeForm())
  })
  afterEach(() => vi.useRealTimers())

  it("inserts a question at the given index and renumbers order", () => {
    const q = createQuestion("cpf", "form-1", 1)
    store().addQuestion(q, 1)
    expect(types()).toEqual(["short_text", "cpf", "email"])
    expect(store().form.questions.map((x) => x.order)).toEqual([0, 1, 2])
    expect(store().selectedQuestionId).toBe(q.id)
  })

  it("appends when no index is given", () => {
    store().addQuestion(createQuestion("cnpj", "form-1", 2))
    expect(types()).toEqual(["short_text", "email", "cnpj"])
  })

  it("undoes and redoes a delete", () => {
    const id = store().form.questions[0].id
    store().deleteQuestion(id)
    expect(types()).toEqual(["email"])
    store().undo()
    expect(types()).toEqual(["short_text", "email"])
    store().redo()
    expect(types()).toEqual(["email"])
  })

  it("collapses rapid typing into one undo step", () => {
    const id = store().form.questions[0].id
    const original = store().form.questions[0].title
    for (const title of ["N", "No", "Nom", "Nome"]) {
      store().updateQuestion(id, { title })
      vi.advanceTimersByTime(200)
    }
    store().undo()
    expect(store().form.questions[0].title).toBe(original)
  })

  it("starts a new undo step after a pause in typing", () => {
    const id = store().form.questions[0].id
    store().updateQuestion(id, { title: "Primeiro" })
    vi.advanceTimersByTime(1500)
    store().updateQuestion(id, { title: "Segundo" })
    store().undo()
    expect(store().form.questions[0].title).toBe("Primeiro")
  })

  it("keeps the publication status when undoing", () => {
    store().addQuestion(createQuestion("cpf", "form-1", 2))
    store().updateFormStatus("published")
    store().undo()
    expect(types()).toEqual(["short_text", "email"])
    expect(store().form.status).toBe("published")
  })

  it("clears the selection when undo removes the selected question", () => {
    const q = createQuestion("cpf", "form-1", 2)
    store().addQuestion(q)
    store().undo()
    expect(store().selectedQuestionId).toBeNull()
  })

  it("a new edit clears the redo stack", () => {
    store().deleteQuestion(store().form.questions[0].id)
    store().undo()
    store().addQuestion(createQuestion("cpf", "form-1", 2))
    store().redo()
    expect(types()).toEqual(["short_text", "email", "cpf"])
  })
})
