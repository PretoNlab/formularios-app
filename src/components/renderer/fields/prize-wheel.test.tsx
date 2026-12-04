import { act, fireEvent, render, screen } from "@testing-library/react"
import { vi } from "vitest"
import { PrizeWheelField } from "./prize-wheel"
import { makeQuestion, noop } from "./test-helpers"
import type { CouponScreenState } from "@/lib/rewards/coupon"

const question = makeQuestion({ type: "prize_wheel", properties: { couponDiscount: "10% OFF" } })
const issued: CouponScreenState = {
  kind: "result",
  result: { status: "issued", code: "PROMO-K7P2QX", discount: "10% OFF", expiresAt: null, emailed: false },
}

function renderWith(couponState: CouponScreenState) {
  return render(<PrizeWheelField question={question} value={null} onChange={noop} onSubmit={noop} couponState={couponState} />)
}

describe("PrizeWheelField", () => {
  afterEach(() => vi.useRealTimers())

  it("shows the same benefit on every slice", () => {
    const { container } = renderWith(issued)
    const labels = [...container.querySelectorAll("text")].map((t) => t.textContent)
    expect(labels).toHaveLength(8)
    expect(new Set(labels)).toEqual(new Set(["10% OFF"]))
    expect(screen.queryByTestId("coupon-code")).not.toBeInTheDocument()
  })

  it("reveals the issued code after spinning", () => {
    vi.useFakeTimers()
    renderWith(issued)
    fireEvent.click(screen.getByRole("button", { name: "Girar a roleta" }))
    expect(screen.getByRole("button", { name: "Girando…" })).toBeDisabled()
    act(() => { vi.advanceTimersByTime(5000) })
    expect(screen.getByTestId("coupon-code")).toHaveTextContent("PROMO-K7P2QX")
  })

  it("skips the wheel when there is no prize to reveal", () => {
    renderWith({ kind: "result", result: { status: "sold_out" } })
    expect(screen.queryByRole("button", { name: "Girar a roleta" })).not.toBeInTheDocument()
    expect(screen.getByText(/esgotaram/)).toBeInTheDocument()
  })
})
