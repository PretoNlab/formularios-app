import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import { vi } from "vitest"
import { CouponField } from "./coupon"
import { makeQuestion, noop } from "./test-helpers"
import type { CouponScreenState } from "@/lib/rewards/coupon"

const question = makeQuestion({
  type: "coupon",
  properties: { couponPrefix: "aurora", couponDiscount: "10% OFF", couponValidityDays: 7, couponSendEmail: true },
})

function renderWith(couponState?: CouponScreenState) {
  return render(
    <CouponField question={question} value={null} onChange={noop} onSubmit={noop} couponState={couponState} />
  )
}

describe("CouponField", () => {
  it("shows a sample code in preview", () => {
    renderWith({ kind: "preview" })
    expect(screen.getByTestId("coupon-code")).toHaveTextContent("AURORA-X7K2P9")
    expect(screen.getByText(/Prévia/)).toBeInTheDocument()
    expect(screen.getByText("10% OFF")).toBeInTheDocument()
  })

  it("shows the issued code, validity and e-mail note", () => {
    renderWith({
      kind: "result",
      result: { status: "issued", code: "AURORA-K7P2QX", discount: "10% OFF", expiresAt: "2026-01-17T23:59:59.000Z", emailed: true },
    })
    expect(screen.getByTestId("coupon-code")).toHaveTextContent("AURORA-K7P2QX")
    expect(screen.getByText(/Válido até 17\/01\/2026/)).toBeInTheDocument()
    expect(screen.getByText(/enviamos o cupom para o seu e-mail/)).toBeInTheDocument()
    expect(screen.queryByText(/Prévia/)).not.toBeInTheDocument()
  })

  it("copies the code to the clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
    renderWith({
      kind: "result",
      result: { status: "issued", code: "AURORA-K7P2QX", discount: null, expiresAt: null, emailed: false },
    })
    fireEvent.click(screen.getByRole("button", { name: "Copiar código" }))
    expect(writeText).toHaveBeenCalledWith("AURORA-K7P2QX")
    await waitFor(() => expect(screen.getByRole("button", { name: /Copiado/ })).toBeInTheDocument())
  })

  it("explains when the person already got a coupon or stock ran out", () => {
    const { unmount } = renderWith({ kind: "result", result: { status: "already_claimed" } })
    expect(screen.getByText(/um por pessoa/)).toBeInTheDocument()
    expect(screen.queryByTestId("coupon-code")).not.toBeInTheDocument()
    unmount()
    renderWith({ kind: "result", result: { status: "sold_out" } })
    expect(screen.getByText(/esgotaram/)).toBeInTheDocument()
  })

  it("handles offline and failures without showing a code", () => {
    const { unmount } = renderWith({ kind: "offline" })
    expect(screen.getByText(/offline.*e-mail/)).toBeInTheDocument()
    unmount()
    renderWith({ kind: "unavailable" })
    expect(screen.getByText(/Não foi possível gerar/)).toBeInTheDocument()
    expect(screen.queryByTestId("coupon-code")).not.toBeInTheDocument()
  })
})
