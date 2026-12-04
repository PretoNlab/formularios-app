"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useBuilderStore } from "@/stores/builder-store"
import { saveFormDraftAction } from "@/app/actions/forms"
import { toBuilderPayload } from "@/lib/builder-payload"

export const AUTO_SAVE_DELAY_MS = 2000

/** "pending" = edits waiting for the debounce; derived, never stored. */
export type SaveStatus = "idle" | "pending" | "saving" | "saved" | "error"

export interface UseAutoSaveOptions {
  /** The live form already has unpublished edits stored (published/closed forms). */
  initialHasDraft: boolean
  delay?: number
}

export interface UseAutoSaveResult {
  status: SaveStatus
  errorMessage: string | null
  /** A published/closed form has saved edits that aren't live yet. */
  hasDraft: boolean
  setHasDraft: (value: boolean) => void
  /** Saves immediately (Ctrl+S, retry). */
  saveNow: () => Promise<void>
  /**
   * Runs `task` after any in-flight save, with no auto-save scheduled to race
   * it. Use for publish/update/discard so a late draft save can't land after.
   */
  runExclusive: <T>(task: () => Promise<T>) => Promise<T>
}

/**
 * Debounced auto-save for the builder. Draft-status forms are saved directly;
 * published/closed forms get their edits stored as a draft (see
 * `saveFormDraftAction`). Saves are serialized so they never overlap.
 */
export function useAutoSave({ initialHasDraft, delay = AUTO_SAVE_DELAY_MS }: UseAutoSaveOptions): UseAutoSaveResult {
  const form = useBuilderStore((s) => s.form)
  const hasUnsavedChanges = useBuilderStore((s) => s.hasUnsavedChanges)
  const markSaved = useBuilderStore((s) => s.markSaved)

  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [hasDraft, setHasDraft] = useState(initialHasDraft)

  const queueRef = useRef<Promise<unknown>>(Promise.resolve())
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = queueRef.current.then(task, task)
    queueRef.current = run.catch(() => undefined)
    return run
  }, [])

  const cancelScheduled = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const saveNow = useCallback(() => {
    cancelScheduled()
    return enqueue(async () => {
      const { form: snapshot, hasUnsavedChanges: dirty } = useBuilderStore.getState()
      if (!snapshot || !dirty) return
      setSaving(true)
      try {
        const result = await saveFormDraftAction(snapshot.id, toBuilderPayload(snapshot))
        if (!result.success) throw new Error(result.error?.message ?? "Erro ao salvar")
        // Only clear the dirty flag if nothing changed while the request was in flight
        if (useBuilderStore.getState().form === snapshot) markSaved()
        if (result.data?.mode === "draft") setHasDraft(true)
        setErrorMessage(null)
        setSaved(true)
      } catch (err: unknown) {
        console.error("Auto-save failed:", err)
        setErrorMessage(err instanceof Error ? err.message : "Erro ao salvar")
      } finally {
        setSaving(false)
      }
    })
  }, [cancelScheduled, enqueue, markSaved])

  const runExclusive = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    cancelScheduled()
    return enqueue(task)
  }, [cancelScheduled, enqueue])

  // Debounce: every edit (new `form` reference) restarts the timer.
  useEffect(() => {
    if (!form || !hasUnsavedChanges) return
    timerRef.current = setTimeout(() => { void saveNow() }, delay)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [form, hasUnsavedChanges, delay, saveNow])

  const status: SaveStatus = saving
    ? "saving"
    : errorMessage
      ? "error"
      : hasUnsavedChanges
        ? "pending"
        : saved
          ? "saved"
          : "idle"

  return { status, errorMessage, hasDraft, setHasDraft, saveNow, runExclusive }
}
