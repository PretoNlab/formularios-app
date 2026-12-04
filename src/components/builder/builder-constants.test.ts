import { describe, expect, it } from "vitest"
import { FIELD_GROUPS, filterFieldGroups } from "./builder-constants"
import { QUESTION_TYPES } from "@/lib/types/form"
import type { QuestionType } from "@/lib/types/form"

describe("FIELD_GROUPS", () => {
  it("lists every question type exactly once", () => {
    const listed = FIELD_GROUPS.flatMap((g) => g.types)
    const all = Object.keys(QUESTION_TYPES) as QuestionType[]
    expect(new Set(listed).size).toBe(listed.length)
    expect([...listed].sort()).toEqual([...all].sort())
  })

  it("puts the Brazilian fields first", () => {
    expect(FIELD_GROUPS[0].types).toEqual(expect.arrayContaining(["cpf", "cnpj", "whatsapp"]))
  })
})

describe("filterFieldGroups", () => {
  it("returns all groups for an empty query", () => {
    expect(filterFieldGroups("  ")).toHaveLength(FIELD_GROUPS.length)
  })

  it("matches labels case-insensitively and drops empty groups", () => {
    const result = filterFieldGroups("cnpj")
    expect(result).toHaveLength(1)
    expect(result[0].types).toEqual(["cnpj"])
  })

  it("matches descriptions too", () => {
    const types = filterFieldGroups("brasileir").flatMap((g) => g.types)
    expect(types).toContain("cpf")
  })
})
