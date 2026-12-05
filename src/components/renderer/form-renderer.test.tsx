import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import { vi } from "vitest"
import { FormRenderer } from "./form-renderer"
import type { Form, Question } from "@/lib/types/form"
import { getThemeById } from "@/config/themes"

function makeForm(questions: Question[]): Form {
  return {
    id: "f",
    title: "Promo",
    slug: "promo",
    status: "published",
    theme: getThemeById("midnight"),
    settings: {
      showProgressBar: false, showQuestionNumbers: false, allowPartialResponses: false,
      notifyOnResponse: false, notificationEmail: null, redirectUrl: null, closeMessage: "",
      responseLimit: null, closedAt: null, downloadUrl: null, downloadLabel: null,
      autoResponderEnabled: false, autoResponderEmailFieldId: null, autoResponderSubject: null, autoResponderBody: null,
    },
    questions,
    responseCount: 0,
    viewCount: 0,
    createdAt: "",
    updatedAt: "",
  }
}

const name: Question = { id: "n", formId: "f", type: "short_text", title: "Seu nome", required: false, order: 0, properties: {}, logicRules: [] }
const coupon: Question = {
  id: "c", formId: "f", type: "coupon", title: "Aqui está seu cupom", required: false, order: 1,
  properties: { couponDiscount: "10% OFF" }, logicRules: [],
}

describe("FormRenderer — coupon screen", () => {
  it("submits when reaching the coupon and shows the issued code", async () => {
    const onSubmit = vi.fn().mockResolvedValue({
      reward: { status: "issued", code: "PROMO-K7P2QX", discount: "10% OFF", expiresAt: null, emailed: false },
    })
    render(<FormRenderer form={makeForm([name, coupon])} onSubmit={onSubmit} />)
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Ana" } })
    fireEvent.click(screen.getByRole("button", { name: /OK/ }))
    await waitFor(() => expect(screen.getByTestId("coupon-code")).toHaveTextContent("PROMO-K7P2QX"))
    expect(onSubmit).toHaveBeenCalledWith({ n: "Ana" })
    expect(screen.getByText("Aqui está seu cupom")).toBeInTheDocument()
  })

  it("shows a failure message instead of a code when submit fails", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("boom"))
    vi.spyOn(console, "error").mockImplementation(() => {})
    render(<FormRenderer form={makeForm([name, coupon])} onSubmit={onSubmit} />)
    fireEvent.click(screen.getByRole("button", { name: /OK/ }))
    await waitFor(() => expect(screen.getByText(/Não foi possível gerar/)).toBeInTheDocument())
  })

  it("renders viral attribution badge only when showBranding is true", () => {
    const { rerender } = render(<FormRenderer form={makeForm([name, coupon])} showBranding={true} />)
    expect(screen.getByRole("link", { name: /Criado com formularios\.ia/i })).toBeInTheDocument()

    rerender(<FormRenderer form={makeForm([name, coupon])} showBranding={false} />)
    expect(screen.queryByRole("link", { name: /Criado com formularios\.ia/i })).toBeNull()
  })
})
