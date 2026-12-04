import { describe, expect, it, vi } from "vitest"
import { render, screen, fireEvent } from "@testing-library/react"
import { SaveIndicator, getIndicatorView } from "./save-indicator"

const base = { status: "idle" as const, errorMessage: null, formStatus: "draft" as const, hasDraft: false }

describe("getIndicatorView", () => {
  it("shows saving while edits are pending or in flight", () => {
    expect(getIndicatorView({ ...base, status: "pending" }).label).toBe("Salvando…")
    expect(getIndicatorView({ ...base, status: "saving" }).label).toBe("Salvando…")
  })

  it("distinguishes a saved draft-status form", () => {
    expect(getIndicatorView({ ...base, status: "saved" }).label).toBe("Rascunho salvo")
    expect(getIndicatorView(base).label).toBe("Rascunho")
  })

  it("warns about unpublished edits on a live form", () => {
    const view = getIndicatorView({ ...base, status: "saved", formStatus: "published", hasDraft: true })
    expect(view.label).toBe("Alterações não publicadas")
    expect(view.tone).toBe("amber")
  })

  it("shows the live state when there is no draft", () => {
    expect(getIndicatorView({ ...base, formStatus: "published" }).label).toBe("Publicado")
    expect(getIndicatorView({ ...base, formStatus: "closed" }).label).toBe("Encerrado")
  })

  it("errors take priority", () => {
    expect(getIndicatorView({ ...base, status: "error", formStatus: "published", hasDraft: true }).tone).toBe("red")
  })
})

describe("SaveIndicator", () => {
  it("offers a retry on error", () => {
    const onRetry = vi.fn()
    render(<SaveIndicator {...base} status="error" errorMessage="falhou" onRetry={onRetry} />)
    fireEvent.click(screen.getByRole("button", { name: /tentar de novo/i }))
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it("renders a polite status otherwise", () => {
    render(<SaveIndicator {...base} status="saved" onRetry={() => {}} />)
    expect(screen.getByRole("status")).toHaveTextContent("Rascunho salvo")
  })
})
