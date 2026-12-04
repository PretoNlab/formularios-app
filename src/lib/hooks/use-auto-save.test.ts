import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, renderHook } from "@testing-library/react"

const saveFormDraftAction = vi.fn()
vi.mock("@/app/actions/forms", () => ({ saveFormDraftAction: (...args: unknown[]) => saveFormDraftAction(...args) }))

import { useAutoSave } from "./use-auto-save"
import { useBuilderStore } from "@/stores/builder-store"
import { createQuestion } from "@/components/builder/builder-constants"
import { DEFAULT_SETTINGS, DEFAULT_THEME } from "@/lib/utils/map-db-form"
import type { Form } from "@/lib/types/form"

function makeForm(status: Form["status"]): Form {
  return {
    id: "f1", title: "Teste", slug: "teste", status,
    theme: DEFAULT_THEME, settings: DEFAULT_SETTINGS, questions: [createQuestion("cpf", "f1", 0)],
    responseCount: 0, viewCount: 0, createdAt: "2026-01-01", updatedAt: "2026-01-01",
  }
}

async function flush() {
  await act(async () => { await vi.runOnlyPendingTimersAsync() })
}

describe("useAutoSave", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    saveFormDraftAction.mockReset()
    saveFormDraftAction.mockResolvedValue({ success: true, data: { mode: "live" } })
  })
  afterEach(() => vi.useRealTimers())

  it("does nothing without edits", async () => {
    useBuilderStore.getState().setForm(makeForm("draft"))
    renderHook(() => useAutoSave({ initialHasDraft: false }))
    await flush()
    expect(saveFormDraftAction).not.toHaveBeenCalled()
  })

  it("debounces a burst of edits into one save", async () => {
    useBuilderStore.getState().setForm(makeForm("draft"))
    const { result } = renderHook(() => useAutoSave({ initialHasDraft: false }))

    act(() => {
      useBuilderStore.getState().updateFormTitle("A")
      useBuilderStore.getState().updateFormTitle("AB")
    })
    expect(result.current.status).toBe("pending")
    act(() => { vi.advanceTimersByTime(1500) })
    act(() => { useBuilderStore.getState().updateFormTitle("ABC") })
    expect(saveFormDraftAction).not.toHaveBeenCalled()

    await flush()
    expect(saveFormDraftAction).toHaveBeenCalledTimes(1)
    expect(saveFormDraftAction.mock.calls[0][1]).toMatchObject({ title: "ABC" })
    expect(useBuilderStore.getState().hasUnsavedChanges).toBe(false)
    expect(result.current.status).toBe("saved")
  })

  it("marks a live form as having unpublished edits", async () => {
    saveFormDraftAction.mockResolvedValue({ success: true, data: { mode: "draft" } })
    useBuilderStore.getState().setForm(makeForm("published"))
    const { result } = renderHook(() => useAutoSave({ initialHasDraft: false }))

    act(() => { useBuilderStore.getState().updateFormTitle("Novo") })
    await flush()
    expect(result.current.hasDraft).toBe(true)
  })

  it("keeps changes unsaved and reports the error when saving fails", async () => {
    saveFormDraftAction.mockResolvedValue({ success: false, error: { code: "SAVE_ERROR", message: "Sem conexão" } })
    vi.spyOn(console, "error").mockImplementation(() => {})
    useBuilderStore.getState().setForm(makeForm("draft"))
    const { result } = renderHook(() => useAutoSave({ initialHasDraft: false }))

    act(() => { useBuilderStore.getState().updateFormTitle("X") })
    await flush()
    expect(result.current.status).toBe("error")
    expect(result.current.errorMessage).toBe("Sem conexão")
    expect(useBuilderStore.getState().hasUnsavedChanges).toBe(true)
  })

  it("does not clear the dirty flag if the form changed during the request", async () => {
    let resolveSave: (v: unknown) => void = () => {}
    saveFormDraftAction.mockImplementation(() => new Promise((r) => { resolveSave = r }))
    useBuilderStore.getState().setForm(makeForm("draft"))
    renderHook(() => useAutoSave({ initialHasDraft: false }))

    act(() => { useBuilderStore.getState().updateFormTitle("Primeiro") })
    await flush() // request in flight
    act(() => { useBuilderStore.getState().updateFormTitle("Segundo") })
    await act(async () => { resolveSave({ success: true, data: { mode: "live" } }) })
    expect(useBuilderStore.getState().hasUnsavedChanges).toBe(true)
  })

  it("runExclusive cancels a scheduled save", async () => {
    useBuilderStore.getState().setForm(makeForm("draft"))
    const { result } = renderHook(() => useAutoSave({ initialHasDraft: false }))

    act(() => { useBuilderStore.getState().updateFormTitle("Y") })
    const task = vi.fn(async () => { useBuilderStore.getState().markSaved() })
    await act(async () => { await result.current.runExclusive(task) })
    await flush()
    expect(task).toHaveBeenCalledOnce()
    expect(saveFormDraftAction).not.toHaveBeenCalled()
  })
})
