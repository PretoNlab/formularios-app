import { describe, expect, it } from "vitest"
import type { Question, QuestionType } from "@/lib/types/form"
import {
  COUPON_ALPHABET,
  computeCouponExpiry,
  couponIdentitySources,
  couponStockLimit,
  findReachedCoupon,
  generateCouponCode,
  normalizeCouponPrefix,
  pickCouponIdentity,
  toCouponScreenState,
  validateCouponScreens,
} from "./coupon"

function q(id: string, type: QuestionType, overrides: Partial<Question> = {}): Question {
  return { id, formId: "f", type, title: id, required: false, order: 0, properties: {}, logicRules: [], ...overrides }
}

describe("normalizeCouponPrefix", () => {
  it("uppercases, strips accents and symbols, and caps the length", () => {
    expect(normalizeCouponPrefix("café-aurora 10%")).toBe("CAFEAURORA10")
    expect(normalizeCouponPrefix("abcdefghijklmnop")).toHaveLength(12)
  })

  it("falls back to the default prefix", () => {
    expect(normalizeCouponPrefix(undefined)).toBe("CUPOM")
    expect(normalizeCouponPrefix("!!!")).toBe("CUPOM")
  })
})

describe("generateCouponCode", () => {
  it("builds PREFIX-XXXXXX from the unambiguous alphabet", () => {
    expect(generateCouponCode("promo", () => 0)).toBe("PROMO-AAAAAA")
    const code = generateCouponCode("promo")
    expect(code).toMatch(new RegExp(`^PROMO-[${COUPON_ALPHABET}]{6}$`))
    expect(code.split("-")[1]).not.toMatch(/[01OIL]/)
  })
})

describe("computeCouponExpiry", () => {
  it("returns the end of the last valid day", () => {
    const end = computeCouponExpiry(new Date(2026, 0, 10, 9, 30), 7)
    expect(end?.getDate()).toBe(17)
    expect(end?.getHours()).toBe(23)
    expect(end?.getMinutes()).toBe(59)
  })

  it("returns null for no/invalid validity", () => {
    expect(computeCouponExpiry(new Date(), undefined)).toBeNull()
    expect(computeCouponExpiry(new Date(), 0)).toBeNull()
    expect(computeCouponExpiry(new Date(), -3)).toBeNull()
  })
})

describe("couponStockLimit", () => {
  it("treats missing or non-positive stock as unlimited", () => {
    expect(couponStockLimit({})).toBeNull()
    expect(couponStockLimit({ couponStock: 0 })).toBeNull()
    expect(couponStockLimit({ couponStock: 50.7 })).toBe(50)
  })
})

describe("pickCouponIdentity", () => {
  const questions = [q("email", "email"), q("phone", "whatsapp"), q("cpf", "cpf")]

  it("prefers CPF over WhatsApp over e-mail, normalized", () => {
    expect(pickCouponIdentity(questions, { cpf: "123.456.789-09", phone: "(11) 98888-7777", email: "a@b.co" }))
      .toBe("cpf:12345678909")
    expect(pickCouponIdentity(questions, { phone: "+55 (11) 98888-7777", email: "a@b.co" }))
      .toBe("whatsapp:11988887777")
    expect(pickCouponIdentity(questions, { email: "  Ana@Exemplo.COM " })).toBe("email:ana@exemplo.com")
  })

  it("matches the same phone with and without the country code", () => {
    expect(pickCouponIdentity(questions, { phone: "11988887777" }))
      .toBe(pickCouponIdentity(questions, { phone: "+55 11 98888-7777" }))
  })

  it("skips invalid values and returns null when nothing identifies the person", () => {
    expect(pickCouponIdentity(questions, { cpf: "123", email: "not-an-email" })).toBeNull()
    expect(pickCouponIdentity([q("name", "short_text")], { name: "Ana" })).toBeNull()
  })

  it("lists which identity fields the form collects", () => {
    expect(couponIdentitySources(questions)).toEqual(["cpf", "whatsapp", "email"])
  })
})

describe("findReachedCoupon", () => {
  it("finds the coupon at the end of a linear form", () => {
    const qs = [q("a", "short_text"), q("c", "coupon")]
    expect(findReachedCoupon(qs, { a: "x" })?.id).toBe("c")
  })

  it("returns null when a thank-you screen comes first", () => {
    const qs = [q("a", "short_text"), q("t", "thank_you"), q("c", "coupon")]
    expect(findReachedCoupon(qs, {})).toBeNull()
  })

  it("honours end_form logic", () => {
    const qs = [
      q("a", "yes_no", {
        logicRules: [{
          id: "r", condition: { questionId: "a", operator: "equals", value: "false" },
          action: { type: "end_form" },
        }],
      }),
      q("c", "coupon"),
    ]
    expect(findReachedCoupon(qs, { a: false })).toBeNull()
    expect(findReachedCoupon(qs, { a: true })?.id).toBe("c")
  })

  it("honours jumps past the coupon and hidden coupons", () => {
    const jump = [
      q("a", "yes_no", {
        logicRules: [{
          id: "r", condition: { questionId: "a", operator: "equals", value: "false" },
          action: { type: "jump_to", targetQuestionId: "t" },
        }],
      }),
      q("c", "coupon"),
      q("t", "thank_you"),
    ]
    expect(findReachedCoupon(jump, { a: false })).toBeNull()

    const hide = [
      q("a", "yes_no", {
        logicRules: [{
          id: "r", condition: { questionId: "a", operator: "equals", value: "false" },
          action: { type: "hide_question", targetQuestionId: "c" },
        }],
      }),
      q("c", "coupon"),
    ]
    expect(findReachedCoupon(hide, { a: false })).toBeNull()
  })

  it("does not loop forever on circular jumps", () => {
    const qs = [
      q("a", "short_text", {
        logicRules: [{
          id: "r", condition: { questionId: "a", operator: "is_not_empty", value: "" },
          action: { type: "jump_to", targetQuestionId: "a" },
        }],
      }),
      q("c", "coupon"),
    ]
    expect(findReachedCoupon(qs, { a: "x" })).toBeNull()
  })
})

describe("toCouponScreenState", () => {
  const issued = { status: "issued", code: "P-AAAAAA", discount: null, expiresAt: null, emailed: false } as const

  it("maps submit outcomes to what the screen shows", () => {
    expect(toCouponScreenState(undefined, false)).toEqual({ kind: "preview" })
    expect(toCouponScreenState({ preview: true }, false)).toEqual({ kind: "preview" })
    expect(toCouponScreenState({ reward: issued }, false)).toEqual({ kind: "result", result: issued })
    expect(toCouponScreenState({ offline: true }, false)).toEqual({ kind: "offline" })
    expect(toCouponScreenState({}, false)).toEqual({ kind: "unavailable" })
    expect(toCouponScreenState({ reward: issued }, true)).toEqual({ kind: "unavailable" })
  })
})

describe("validateCouponScreens", () => {
  it("allows at most one prize screen of any kind", () => {
    expect(validateCouponScreens([q("a", "coupon")])).toBeNull()
    expect(validateCouponScreens([q("a", "coupon"), q("b", "coupon")])).toMatch(/só uma/)
    expect(validateCouponScreens([q("a", "prize_wheel"), q("b", "scratch_card")])).toMatch(/só uma/)
  })
})

describe("reveal screens", () => {
  it("issue coupons just like the plain coupon screen", () => {
    expect(findReachedCoupon([q("a", "short_text"), q("w", "prize_wheel")], {})?.id).toBe("w")
    expect(findReachedCoupon([q("a", "short_text"), q("s", "scratch_card")], {})?.id).toBe("s")
  })
})
