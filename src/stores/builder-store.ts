import { create } from "zustand"
import { immer } from "zustand/middleware/immer"
import type { Draft } from "immer"
import type { Form, Question, ThemeConfig, FormSettings, BuilderState } from "@/lib/types/form"

interface BuilderActions {
  setForm: (form: Form) => void
  updateFormTitle: (title: string) => void
  updateFormDescription: (description: string) => void
  updateFormTheme: (theme: ThemeConfig) => void
  updateFormSettings: (settings: Partial<FormSettings>) => void
  updateFormSlug: (slug: string) => void
  updateFormStatus: (status: Form["status"]) => void
  /** Inserts at `index` (defaults to the end) and selects the new question. */
  addQuestion: (question: Question, index?: number) => void
  updateQuestion: (questionId: string, updates: Partial<Question>) => void
  deleteQuestion: (questionId: string) => void
  duplicateQuestion: (questionId: string) => void
  reorderQuestions: (fromIndex: number, toIndex: number) => void
  selectQuestion: (questionId: string | null) => void
  setDragging: (isDragging: boolean) => void
  undo: () => void
  redo: () => void
  saveSnapshot: () => void
  markSaved: () => void
}

const MAX_UNDO_STACK = 50
/** Rapid edits to the same target (typing a title) collapse into one undo step. */
const COALESCE_MS = 1000

type BuilderDraft = Draft<BuilderState & BuilderActions>

/**
 * Swaps in a form from history. Publication status is server state, not an
 * edit, so it is kept as-is; the selection is cleared if its question is gone.
 */
function restoreForm(state: BuilderDraft, snapshot: Form | undefined) {
  if (!snapshot) return
  const status = state.form.status
  state.form = { ...snapshot, status }
  if (state.selectedQuestionId && !snapshot.questions.some((q) => q.id === state.selectedQuestionId)) {
    state.selectedQuestionId = null
  }
  state.hasUnsavedChanges = true
}

let lastSnapshot: { key: string; at: number } | null = null

/**
 * Pushes the current form onto the undo stack before a mutation.
 * Pass a `coalesceKey` for continuous edits (typing) so they don't create one
 * undo step per keystroke; structural changes (add/delete/reorder) omit it.
 */
function recordHistory(state: BuilderDraft, coalesceKey?: string) {
  const now = Date.now()
  if (coalesceKey && lastSnapshot && lastSnapshot.key === coalesceKey && now - lastSnapshot.at < COALESCE_MS) {
    lastSnapshot.at = now
    return
  }
  lastSnapshot = coalesceKey ? { key: coalesceKey, at: now } : null
  const snapshot: Form = JSON.parse(JSON.stringify(state.form))
  state.undoStack.push(snapshot)
  if (state.undoStack.length > MAX_UNDO_STACK) state.undoStack.shift()
  state.redoStack = []
}

export const useBuilderStore = create<BuilderState & BuilderActions>()(
  immer((set) => ({
    form: null as unknown as Form,
    selectedQuestionId: null,
    isDragging: false,
    hasUnsavedChanges: false,
    undoStack: [],
    redoStack: [],

    setForm: (form) => set((state) => {
      lastSnapshot = null
      state.form = form
      state.hasUnsavedChanges = false
      state.undoStack = []
      state.redoStack = []
    }),

    updateFormTitle: (title) => set((state) => {
      recordHistory(state, "form:title")
      state.form.title = title
      state.hasUnsavedChanges = true
    }),

    updateFormDescription: (description) => set((state) => {
      recordHistory(state, "form:description")
      state.form.description = description
      state.hasUnsavedChanges = true
    }),

    updateFormTheme: (theme) => set((state) => {
      recordHistory(state, "form:theme")
      state.form.theme = theme
      state.hasUnsavedChanges = true
    }),

    updateFormSettings: (settings) => set((state) => {
      recordHistory(state, "form:settings")
      state.form.settings = { ...state.form.settings, ...settings }
      state.hasUnsavedChanges = true
    }),

    updateFormSlug: (slug) => set((state) => {
      recordHistory(state, "form:slug")
      state.form.slug = slug
      state.hasUnsavedChanges = true
    }),

    // Status mirrors the server after publish/close — not an edit to save.
    updateFormStatus: (status) => set((state) => {
      state.form.status = status
    }),

    addQuestion: (question, index) => set((state) => {
      recordHistory(state)
      const at = index === undefined ? state.form.questions.length : Math.max(0, Math.min(index, state.form.questions.length))
      state.form.questions.splice(at, 0, question)
      state.form.questions.forEach((q: Question, i: number) => { q.order = i })
      state.selectedQuestionId = question.id
      state.hasUnsavedChanges = true
    }),

    updateQuestion: (questionId, updates) => set((state) => {
      const idx = state.form.questions.findIndex((q: Question) => q.id === questionId)
      if (idx !== -1) {
        recordHistory(state, `question:${questionId}:${Object.keys(updates).sort().join(",")}`)
        state.form.questions[idx] = { ...state.form.questions[idx], ...updates }
        state.hasUnsavedChanges = true
      }
    }),

    deleteQuestion: (questionId) => set((state) => {
      if (!state.form.questions.some((q: Question) => q.id === questionId)) return
      recordHistory(state)
      state.form.questions = state.form.questions.filter((q: Question) => q.id !== questionId)
      state.form.questions.forEach((q: Question, i: number) => { q.order = i })
      if (state.selectedQuestionId === questionId) {
        state.selectedQuestionId = null
      }
      state.hasUnsavedChanges = true
    }),

    duplicateQuestion: (questionId) => set((state) => {
      const idx = state.form.questions.findIndex((q: Question) => q.id === questionId)
      if (idx !== -1) {
        recordHistory(state)
        const original = state.form.questions[idx]
        const duplicate: Question = {
          ...JSON.parse(JSON.stringify(original)),
          id: crypto.randomUUID(),
          title: original.title + " (cópia)",
          order: idx + 1,
        }
        state.form.questions.splice(idx + 1, 0, duplicate)
        state.form.questions.forEach((q: Question, i: number) => { q.order = i })
        state.selectedQuestionId = duplicate.id
        state.hasUnsavedChanges = true
      }
    }),

    reorderQuestions: (fromIndex, toIndex) => set((state) => {
      recordHistory(state)
      const questions = state.form.questions
      const [moved] = questions.splice(fromIndex, 1)
      questions.splice(toIndex, 0, moved)
      questions.forEach((q: Question, i: number) => { q.order = i })
      state.hasUnsavedChanges = true
    }),

    selectQuestion: (questionId) => set((state) => {
      state.selectedQuestionId = questionId
    }),

    setDragging: (isDragging) => set((state) => {
      state.isDragging = isDragging
    }),

    saveSnapshot: () => set((state) => {
      recordHistory(state)
    }),

    undo: () => set((state) => {
      if (state.undoStack.length === 0) return
      lastSnapshot = null
      const current = JSON.parse(JSON.stringify(state.form))
      state.redoStack.push(current)
      restoreForm(state, state.undoStack.pop())
    }),

    redo: () => set((state) => {
      if (state.redoStack.length === 0) return
      lastSnapshot = null
      const current = JSON.parse(JSON.stringify(state.form))
      state.undoStack.push(current)
      restoreForm(state, state.redoStack.pop())
    }),

    markSaved: () => set((state) => {
      state.hasUnsavedChanges = false
    }),
  }))
)
