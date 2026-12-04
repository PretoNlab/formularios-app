import { fireEvent, render, screen } from "@testing-library/react"
import { ScratchCardField } from "./scratch-card"
import { makeQuestion, noop } from "./test-helpers"
import type { CouponScreenState } from "@/lib/rewards/coupon"

const question = makeQuestion({ type: "scratch_card", properties: { couponDiscount: "Frete grátis" } })
const issued: CouponScreenState = {
  kind: "result",
  result: { status: "issued", code: "PROMO-K7P2QX", discount: "Frete grátis", expiresAt: null, emailed: false },
}

function renderWith(couponState: CouponScreenState) {
  return render(<ScratchCardField question={question} value={null} onChange={noop} onSubmit={noop} couponState={couponState} />)
}

describe("ScratchCardField", () => {
  it("covers the ticket until revealed", () => {
    const { container } = renderWith(issued)
    expect(container.querySelector("canvas")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Revelar sem raspar" }))
    expect(container.querySelector("canvas")).not.toBeInTheDocument()
    expect(screen.getByTestId("coupon-code")).toHaveTextContent("PROMO-K7P2QX")
  })

  it("shows the message directly when there is no prize", () => {
    const { container } = renderWith({ kind: "result", result: { status: "already_claimed" } })
    expect(container.querySelector("canvas")).not.toBeInTheDocument()
    expect(screen.getByText(/um por pessoa/)).toBeInTheDocument()
  })
})
