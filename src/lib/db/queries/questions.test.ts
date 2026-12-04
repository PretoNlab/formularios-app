import { describe, expect, it, vi } from "vitest"

// The module opens a DB client on import; the pure helper under test doesn't need it.
vi.mock("../client", () => ({ db: {} }))

import { partitionRemovedQuestions } from "./questions"

describe("partitionRemovedQuestions", () => {
  it("archives questions that have answers and deletes the rest", () => {
    const result = partitionRemovedQuestions(["a", "b", "c"], new Set(["b"]))
    expect(result).toEqual({ toArchive: ["b"], toDelete: ["a", "c"] })
  })

  it("never deletes an answered question", () => {
    const answered = new Set(["a", "b"])
    const { toDelete } = partitionRemovedQuestions(["a", "b"], answered)
    expect(toDelete).toEqual([])
  })

  it("handles nothing removed", () => {
    expect(partitionRemovedQuestions([], new Set(["x"]))).toEqual({ toArchive: [], toDelete: [] })
  })
})
