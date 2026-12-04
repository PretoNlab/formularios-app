import { describe, expect, it } from "vitest"
import { resultsQuestionTitle } from "./question-title"

describe("resultsQuestionTitle", () => {
  it("keeps active question titles unchanged", () => {
    expect(resultsQuestionTitle({ title: "Nome", archivedAt: null })).toBe("Nome")
  })

  it("flags archived questions", () => {
    expect(resultsQuestionTitle({ title: "Nome", archivedAt: new Date() })).toBe("Nome (removida)")
  })
})
