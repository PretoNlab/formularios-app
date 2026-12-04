import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// The module opens a DB client on import; the tests drive a fake transaction.
vi.mock("../client", () => ({ db: {} }))

import { hashCouponIdentity, issueCouponInTx, type DbTransaction } from "./rewards"

/**
 * Minimal stand-in for a Drizzle transaction: every query chain is awaitable
 * and resolves to the next scripted result for its kind (select / insert).
 */
function fakeTx(script: { selects: unknown[][]; inserts: unknown[][] }) {
  const calls = { selects: 0, inserts: 0, insertedValues: [] as unknown[] }
  function chain(kind: "selects" | "inserts") {
    const result = () => {
      const queue = script[kind]
      const value = queue[calls[kind]] ?? []
      calls[kind]++
      return value
    }
    let resolved: unknown[] | null = null
    const node: Record<string, unknown> = {}
    for (const m of ["from", "where", "for", "limit", "onConflictDoNothing", "onConflictDoUpdate", "returning"]) {
      node[m] = () => node
    }
    node.values = (v: unknown) => {
      calls.insertedValues.push(v)
      return node
    }
    node.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => {
      resolved ??= result()
      return Promise.resolve(resolved).then(ok, fail)
    }
    return node
  }
  const tx = { select: () => chain("selects"), insert: () => chain("inserts") }
  // The fake implements only the chain methods issueCouponInTx uses.
  return { tx: tx as unknown as DbTransaction, calls }
}

const base = {
  formId: "f",
  questionId: "q",
  responseId: "r",
  now: new Date(2026, 0, 10, 12, 0),
}

describe("issueCouponInTx", () => {
  it("issues a code, saves it as the answer and reports the discount/expiry", async () => {
    // selects: lock, (no identity check), (no stock check)
    const { tx, calls } = fakeTx({ selects: [[{ id: "q" }]], inserts: [[{ id: "code-1" }], []] })
    const result = await issueCouponInTx(tx, {
      ...base,
      properties: { couponPrefix: "aurora", couponDiscount: " 10% OFF ", couponValidityDays: 7 },
      identityHash: null,
    })
    expect(result.status).toBe("issued")
    if (result.status !== "issued") return
    expect(result.code).toMatch(/^AURORA-[A-Z0-9]{6}$/)
    expect(result.discount).toBe("10% OFF")
    expect(result.expiresAt).not.toBeNull()
    // reward row + answer row
    expect(calls.insertedValues).toHaveLength(2)
    expect(calls.insertedValues[1]).toMatchObject({ responseId: "r", questionId: "q", value: result.code })
  })

  it("refuses a second coupon for the same person", async () => {
    const { tx, calls } = fakeTx({ selects: [[{ id: "q" }], [{ id: "existing" }]], inserts: [] })
    const result = await issueCouponInTx(tx, { ...base, properties: {}, identityHash: "h" })
    expect(result).toEqual({ status: "already_claimed" })
    expect(calls.inserts).toBe(0)
  })

  it("stops when the stock is used up", async () => {
    const { tx, calls } = fakeTx({ selects: [[{ id: "q" }], [], [{ count: 50 }]], inserts: [] })
    const result = await issueCouponInTx(tx, { ...base, properties: { couponStock: 50 }, identityHash: "h" })
    expect(result).toEqual({ status: "sold_out" })
    expect(calls.inserts).toBe(0)
  })

  it("retries when a generated code collides", async () => {
    const { tx, calls } = fakeTx({ selects: [[{ id: "q" }]], inserts: [[], [{ id: "code-2" }], []] })
    const result = await issueCouponInTx(tx, { ...base, properties: {}, identityHash: null })
    expect(result.status).toBe("issued")
    expect(calls.inserts).toBe(3)
  })
})

describe("hashCouponIdentity", () => {
  const original = process.env.IP_HASH_SALT
  beforeEach(() => { process.env.IP_HASH_SALT = "salt" })
  afterEach(() => { process.env.IP_HASH_SALT = original })

  it("is stable per question and never contains the raw identifier", () => {
    const a = hashCouponIdentity("cpf:12345678909", "q1")
    expect(a).toBe(hashCouponIdentity("cpf:12345678909", "q1"))
    expect(a).not.toContain("12345678909")
    expect(a).not.toBe(hashCouponIdentity("cpf:12345678909", "q2"))
  })

  it("changes with the salt", () => {
    const a = hashCouponIdentity("email:a@b.co", "q")
    process.env.IP_HASH_SALT = "other"
    expect(hashCouponIdentity("email:a@b.co", "q")).not.toBe(a)
  })
})
