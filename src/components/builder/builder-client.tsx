"use client"

import { useEffect, useTransition, useState, useMemo, useSyncExternalStore } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  Settings2, Eye, Plus,
  Loader2, Share2,
  CheckCircle2, BarChart3,
  Zap,
  Upload,
  ExternalLink,
  Copy, PartyPopper,
  Mail, Palette, Sparkles, FlaskConical,
} from "lucide-react"
import { toast } from "sonner"
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"

import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { FormShareDialog } from "@/components/dashboard/form-share-dialog"
import { SyntheticPanelModal } from "@/components/dashboard/synthetic-panel-modal"

import { useBuilderStore } from "@/stores/builder-store"
import { useShallow } from "zustand/react/shallow"
import { saveAndPublishFormAction, discardFormDraftAction } from "@/app/actions/forms"
import { toBuilderPayload } from "@/lib/builder-payload"
import { useAutoSave } from "@/lib/hooks/use-auto-save"
import type { Form, QuestionType } from "@/lib/types/form"
import type { WorkspaceBrandKit } from "@/lib/db/schema"
import { cn } from "@/lib/utils"

import { createQuestion } from "@/components/builder/builder-constants"
import { FieldPalette } from "@/components/builder/field-palette"
import { AddQuestionMenu } from "@/components/builder/add-question-menu"
import { InsertSlot } from "@/components/builder/insert-slot"
import { PreviewDrawer } from "@/components/builder/preview-drawer"
import { SaveIndicator } from "@/components/builder/save-indicator"
import { BuilderTour } from "@/components/builder/builder-tour"
import { QuestionCard } from "@/components/builder/question-card"
import { ThemePickerPanel } from "@/components/builder/panels/theme-picker"
import { FormConfigPanel } from "@/components/builder/panels/form-config"
import { WebhooksPanel } from "@/components/builder/panels/webhooks"
import { GoogleSheetsPanel } from "@/components/builder/panels/google-sheets"
import { PropertiesPanel } from "@/components/builder/panels/properties-panel"
import { LogicPanel } from "@/components/builder/panels/logic-panel"
import { OnboardingBanner } from "@/components/shared/onboarding-banner"
import { ONBOARDING_KEYS, readFlag, setFlag } from "@/lib/utils/onboarding"

/** The platform never changes during a session, so there is nothing to subscribe to. */
function subscribeNoop(): () => void {
  return () => {}
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function BuilderClient({
  initialForm,
  initialHasDraft = false,
  workspaceBrandKit,
}: {
  initialForm: Form
  /** The live form has unpublished edits (auto-saved draft) loaded into the builder. */
  initialHasDraft?: boolean
  workspaceBrandKit?: WorkspaceBrandKit | null
}) {
  const { storeForm, setForm } = useBuilderStore(
    useShallow((s) => ({ storeForm: s.form, setForm: s.setForm }))
  )

  useEffect(() => {
    setForm(initialForm)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialForm.id])

  const form = storeForm?.id === initialForm.id ? storeForm : initialForm
  const autoSave = useAutoSave({ initialHasDraft })
  const [showDiscardDialog, setShowDiscardDialog] = useState(false)

  const markSaved = useBuilderStore((s) => s.markSaved)

  const { hasUnsavedChanges, selectedQuestionId } = useBuilderStore(
    useShallow((s) => ({ hasUnsavedChanges: s.hasUnsavedChanges, selectedQuestionId: s.selectedQuestionId }))
  )

  const {
    selectQuestion, addQuestion, deleteQuestion, duplicateQuestion,
    updateFormStatus, updateFormTitle, updateFormDescription,
    updateFormSettings, updateFormSlug, updateFormTheme,
    reorderQuestions, undo, redo,
  } = useBuilderStore(
    useShallow((s) => ({
      selectQuestion: s.selectQuestion,
      addQuestion: s.addQuestion,
      deleteQuestion: s.deleteQuestion,
      duplicateQuestion: s.duplicateQuestion,
      updateFormStatus: s.updateFormStatus,
      updateFormTitle: s.updateFormTitle,
      updateFormDescription: s.updateFormDescription,
      updateFormSettings: s.updateFormSettings,
      updateFormSlug: s.updateFormSlug,
      updateFormTheme: s.updateFormTheme,
      reorderQuestions: s.reorderQuestions,
      undo: s.undo,
      redo: s.redo,
    }))
  )

  const searchParams = useSearchParams()
  const initialTabParam = searchParams.get("tab")
  const initialTab: "fields" | "config" | "webhooks" | "theme" =
    initialTabParam === "theme" || initialTabParam === "config" || initialTabParam === "webhooks"
      ? initialTabParam
      : "fields"
  const [sidebarTab, setSidebarTab] = useState<"fields" | "config" | "webhooks" | "theme">(initialTab)
  const [builderMode, setBuilderMode] = useState<"editor" | "logic">("editor")
  const [logicHintDismissed, setLogicHintDismissed] = useState(true)
  useEffect(() => {
    setLogicHintDismissed(readFlag(ONBOARDING_KEYS.LOGIC_HINT_DISMISSED))
  }, [])
  const [previewOpen, setPreviewOpen] = useState(false)
  const modKey = useSyncExternalStore(
    subscribeNoop,
    () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl"),
    () => "Ctrl",
  )
  const [previewKey, setPreviewKey] = useState<number>(Date.now())
  const [showShareDialog, setShowShareDialog] = useState(false)
  const [showSyntheticModal, setShowSyntheticModal] = useState(false)
  const [copied, setCopied] = useState(false)
  const [isPersisting, startPersistTransition] = useTransition()
  const selectedQuestion = form.questions.find((q) => q.id === selectedQuestionId) ?? null

  // Prevent accidental exits with unsaved changes
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (hasUnsavedChanges || autoSave.status === "saving") {
        e.preventDefault()
        e.returnValue = ""
        return ""
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [hasUnsavedChanges, autoSave.status])

  // Keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target
      const isTyping =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)

      const mod = e.metaKey || e.ctrlKey

      if (mod && e.key === "z" && !e.shiftKey) { e.preventDefault(); undo(); return }
      if (mod && (e.key === "y" || (e.key === "z" && e.shiftKey))) { e.preventDefault(); redo(); return }
      if (mod && e.key === "s") {
        e.preventDefault()
        void autoSave.saveNow()
        return
      }

      if (isTyping) return

      if (mod && e.key === "d" && selectedQuestionId) { e.preventDefault(); duplicateQuestion(selectedQuestionId); return }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedQuestionId) {
        e.preventDefault()
        handleDeleteQuestion(selectedQuestionId)
        return
      }
      if (e.key === "Escape") { selectQuestion(null); return }
      if (e.key === "ArrowUp" && selectedQuestionId) {
        e.preventDefault()
        const idx = form.questions.findIndex((q) => q.id === selectedQuestionId)
        if (idx > 0) selectQuestion(form.questions[idx - 1].id)
        return
      }
      if (e.key === "ArrowDown" && selectedQuestionId) {
        e.preventDefault()
        const idx = form.questions.findIndex((q) => q.id === selectedQuestionId)
        if (idx < form.questions.length - 1) selectQuestion(form.questions[idx + 1].id)
        return
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [selectedQuestionId, form.questions, undo, redo, duplicateQuestion, handleDeleteQuestion, selectQuestion, autoSave])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const fromIndex = form.questions.findIndex((q) => q.id === active.id)
    const toIndex = form.questions.findIndex((q) => q.id === over.id)
    if (fromIndex !== -1 && toIndex !== -1) reorderQuestions(fromIndex, toIndex)
  }

  function handleAddQuestion(type: QuestionType, index: number = form.questions.length) {
    const question = createQuestion(type, form.id, index)
    addQuestion(question, index)
    // Bring the new question into view once it renders
    requestAnimationFrame(() => {
      document.getElementById(`question-${question.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })
    })
  }

  function handleDeleteQuestion(questionId: string) {
    const title = form.questions.find((q) => q.id === questionId)?.title
    deleteQuestion(questionId)
    toast("Pergunta excluída", {
      description:
        form.status !== "draft" && form.responseCount > 0
          ? "As respostas já coletadas continuam nos resultados."
          : title || undefined,
      action: { label: "Desfazer", onClick: () => undo() },
    })
  }

  /**
   * "Publicar" (draft form) or "Atualizar" (live form): applies the current
   * builder state to the public form and clears any pending draft.
   */
  function handleApply() {
    const publishing = form.status === "draft"
    startPersistTransition(async () => {
      try {
        await autoSave.runExclusive(async () => {
          const snapshot = useBuilderStore.getState().form
          const result = await saveAndPublishFormAction(snapshot.id, toBuilderPayload(snapshot), publishing)
          if (!result.success) throw new Error(result.error?.message || "Erro ao salvar")
          if (useBuilderStore.getState().form === snapshot) markSaved()
        })
        autoSave.setHasDraft(false)
        setPreviewKey(Date.now())
        if (publishing) {
          updateFormStatus("published")
          setShowShareDialog(true)
        } else {
          toast.success("Formulário atualizado", { description: "As alterações já estão no ar." })
        }
      } catch (err: unknown) {
        console.error("Failed to apply:", err)
        toast.error(publishing ? "Não foi possível publicar" : "Não foi possível atualizar", {
          description: err instanceof Error ? err.message : "Tente novamente em instantes.",
          action: { label: "Tentar de novo", onClick: handleApply },
        })
      }
    })
  }

  function handleDiscardDraft() {
    startPersistTransition(async () => {
      try {
        await autoSave.runExclusive(async () => {
          const result = await discardFormDraftAction(form.id)
          if (!result.success) throw new Error(result.error?.message || "Erro ao descartar")
        })
        markSaved()
        // Reload to get the live version back into the builder (and a clean undo history)
        window.location.reload()
      } catch (err: unknown) {
        toast.error("Não foi possível descartar", {
          description: err instanceof Error ? err.message : "Tente novamente em instantes.",
        })
      }
    })
  }

  function handleCopyLink() {
    const link = `${typeof window !== "undefined" ? window.location.origin : "https://formularios.ia"}/f/${form.slug}`
    navigator.clipboard.writeText(link)
    setFlag(ONBOARDING_KEYS.SHARE_COMPLETED)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }


  const showLogicHint = useMemo(
    () =>
      form.questions.length >= 3 &&
      form.questions.every((q) => !q.logicRules || q.logicRules.length === 0),
    [form.questions]
  )


  return (
    <div className="flex h-full w-full">

      {/* ── LEFT SIDEBAR ─────────────────────────────────────────────── */}
      <aside className="w-72 xl:w-80 flex-shrink-0 border-r bg-card flex flex-col overflow-hidden">
        <div className="p-3 border-b">
          <Tabs value={sidebarTab} onValueChange={(v) => {
            const tab = v as typeof sidebarTab
            setSidebarTab(tab)
            if (tab === "theme") setPreviewOpen(true)
          }}>
            <TabsList className="grid w-full grid-cols-4 h-10">
              <TabsTrigger value="fields" className="text-xs px-1">Campos</TabsTrigger>
              <TabsTrigger value="theme" className="text-xs px-1">Tema</TabsTrigger>
              <TabsTrigger value="config" className="text-xs px-1">Config</TabsTrigger>
              <TabsTrigger value="webhooks" className="text-xs px-1">Integrar</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <ScrollArea className="flex-1">
          <div className="p-4 pb-20">
            {sidebarTab === "fields" && (
              <div className="space-y-5">
                <FieldPalette onAdd={(type) => handleAddQuestion(type)} />

                <div className="rounded-lg bg-muted/50 p-3 space-y-1.5">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Atalhos</p>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    {[
                      ["/", "Buscar campo"],
                      ["↑ ↓", "Navegar"],
                      [`${modKey} D`, "Duplicar"],
                      ["Del", "Excluir"],
                      [`${modKey} Z`, "Desfazer"],
                      [`${modKey} S`, "Salvar"],
                    ].map(([key, label]) => (
                      <div key={label} className="flex items-center gap-1.5">
                        <dt><kbd className="rounded border bg-background px-1 font-mono text-[10px]">{key}</kbd></dt>
                        <dd>{label}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            )}

            {sidebarTab === "theme" && (
              <ThemePickerPanel
                form={form}
                onSelect={updateFormTheme}
                onUpdateLogo={(logo) => updateFormTheme({ ...form.theme, logo })}
                workspaceBrandKit={workspaceBrandKit ?? null}
              />
            )}

            {sidebarTab === "config" && (
              <FormConfigPanel
                form={form}
                formId={form.id}
                onTitleChange={updateFormTitle}
                onDescriptionChange={updateFormDescription}
                onSettingsChange={updateFormSettings}
                onSlugChange={updateFormSlug}
              />
            )}

            {sidebarTab === "webhooks" && (
              <>
                <WebhooksPanel formId={form.id} />
                <GoogleSheetsPanel formId={form.id} />
              </>
            )}
          </div>
        </ScrollArea>
      </aside>

      {/* ── CENTER CANVAS ─────────────────────────────────────────────── */}
      <main className="flex-1 flex flex-col bg-muted/10 relative">
        {/* Floating toolbar */}
        <div className="absolute top-6 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-full border border-border/50 bg-background/60 backdrop-blur-xl p-1.5 shadow-md z-10 whitespace-nowrap">
          <Button
            variant="ghost"
            size="sm"
            className={`rounded-full px-3 2xl:px-4 h-8 text-xs font-medium transition-all ${builderMode === "editor" ? "bg-accent text-accent-foreground" : "text-muted-foreground"}`}
            onClick={() => setBuilderMode("editor")}
          >
            Editor
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={`relative rounded-full px-3 2xl:px-4 h-8 text-xs font-medium transition-all ${builderMode === "logic" ? "bg-accent text-accent-foreground" : "text-muted-foreground"}`}
            onClick={() => setBuilderMode("logic")}
          >
            Lógica
            {showLogicHint && !logicHintDismissed && builderMode !== "logic" && (
              <span className="absolute -top-1 -right-1 flex h-2 w-2" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
              </span>
            )}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              "rounded-full px-3 2xl:px-4 h-8 text-xs font-medium transition-all",
              previewOpen ? "bg-accent text-accent-foreground" : "text-muted-foreground",
            )}
            onClick={() => setPreviewOpen((v) => !v)}
            aria-pressed={previewOpen}
            aria-label="Pré-visualizar"
            title="Pré-visualizar"
          >
            <Eye className="h-4 w-4 2xl:mr-1.5" aria-hidden="true" />
            <span className="hidden 2xl:inline">Pré-visualizar</span>
          </Button>
          <Separator orientation="vertical" className="h-4" />
          <Link
            href={`/f/${form.slug}?preview=1`}
            target="_blank"
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            title="Abrir em nova guia"
            aria-label="Abrir formulário em nova guia"
          >
            <ExternalLink className="h-4 w-4" />
          </Link>
          <Link
            href={`/responses/${form.id}`}
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            title="Ver respostas"
            aria-label="Ver respostas"
          >
            <BarChart3 className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={() => {
              // Simulation reads the saved form; flush pending edits first
              void autoSave.saveNow()
              setShowSyntheticModal(true)
            }}
            className="flex h-8 items-center gap-1.5 px-2.5 rounded-full text-xs font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-500/10 transition-colors"
            title="Simular Consumidores Sintéticos (Método SSR)"
            aria-label="Simular Consumidores Sintéticos"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span className="hidden 2xl:inline">Simular SSR</span>
          </button>
          <Separator orientation="vertical" className="h-4" />
          {/* Save status + Publish / Update / Discard */}
          <div className="flex items-center gap-1 2xl:gap-2 pl-1">
            <SaveIndicator
              status={autoSave.status}
              errorMessage={autoSave.errorMessage}
              formStatus={form.status}
              hasDraft={autoSave.hasDraft}
              onRetry={() => void autoSave.saveNow()}
            />
            {form.status === "draft" ? (
              <Button
                size="sm"
                className="rounded-full px-4 h-8 text-xs font-semibold shadow-sm"
                onClick={handleApply}
                disabled={isPersisting}
              >
                {isPersisting ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Upload className="mr-1.5 h-3.5 w-3.5" />}
                Publicar
              </Button>
            ) : autoSave.hasDraft || hasUnsavedChanges ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-full px-3 h-8 text-xs font-medium text-muted-foreground"
                  onClick={() => setShowDiscardDialog(true)}
                  disabled={isPersisting}
                >
                  Descartar
                </Button>
                <Button
                  size="sm"
                  className="rounded-full px-4 h-8 text-xs font-semibold shadow-sm"
                  onClick={handleApply}
                  disabled={isPersisting}
                >
                  {isPersisting ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Upload className="mr-1.5 h-3.5 w-3.5" />}
                  Atualizar
                </Button>
              </>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="rounded-full px-3 h-8 text-xs font-medium border-primary/20 hover:bg-primary/5"
                onClick={() => setShowShareDialog(true)}
              >
                <Share2 className="mr-1.5 h-3 w-3" />
                Compartilhar
              </Button>
            )}
          </div>
        </div>

        <ScrollArea className="flex-1 p-8 pt-24">
            <div className="mx-auto max-w-2xl space-y-4">
              {searchParams.get("welcome") === "true" && form.status === "draft" && (
                <OnboardingBanner
                  storageKey={`welcome_signup_${form.id}`}
                  icon={Sparkles}
                  title="Parabéns! Seu formulário foi criado com sucesso 🎉"
                  description="Seus créditos já estão disponíveis na conta. Revise as perguntas abaixo e clique em 'Publicar' para começar a coletar respostas!"
                  className="mb-6 border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-primary/10"
                  actions={[
                    {
                      label: "Publicar formulário",
                      icon: Upload,
                      onClick: handleApply,
                    },
                    {
                      label: "Personalizar tema",
                      icon: Palette,
                      onClick: () => setSidebarTab("theme"),
                    },
                  ]}
                />
              )}

              {form.status === "published" && (
                <OnboardingBanner
                  storageKey={ONBOARDING_KEYS.postPublish(form.id)}
                  icon={PartyPopper}
                  title="Formulário publicado! Próximos passos"
                  description="Maximize seu formulário com estes 3 cliques."
                  className="mb-6"
                  actions={[
                    {
                      label: copied ? "Link copiado!" : "Copiar link",
                      icon: copied ? CheckCircle2 : Copy,
                      onClick: handleCopyLink,
                    },
                    {
                      label: "Configurar notificação",
                      icon: Mail,
                      onClick: () => {
                        setSidebarTab("config")
                      },
                    },
                    {
                      label: "Personalizar tema",
                      icon: Palette,
                      onClick: () => {
                        setSidebarTab("theme")
                      },
                    },
                  ]}
                />
              )}

              {/* Logotipo do formulário */}
            {form.theme.logo?.url && (
              <div
                className={cn(
                  "mb-8 flex",
                  form.theme.logo.position === "left" ? "justify-start" :
                  form.theme.logo.position === "right" ? "justify-end" : "justify-center"
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={form.theme.logo.url} alt="Logo do formulário" className="max-h-20 object-contain" />
              </div>
            )}

            {/* Editable form title */}
            <div className="mb-8 group">
              <input
                className="w-full text-4xl font-bold bg-transparent border-0 outline-none focus:ring-0 placeholder:text-muted-foreground/20 font-heading tracking-tight transition-colors hover:bg-muted/30 focus:bg-transparent rounded-lg px-2 -ml-2 py-1"
                value={form.title}
                onChange={(e) => updateFormTitle(e.target.value)}
                placeholder="Formulário sem título"
              />
              <textarea
                className="w-full mt-2 text-base text-muted-foreground bg-transparent border-0 outline-none focus:ring-0 placeholder:text-muted-foreground/30 resize-none transition-colors hover:bg-muted/30 focus:bg-transparent rounded-lg px-2 -ml-2 py-1"
                rows={2}
                value={form.description ?? ""}
                onChange={(e) => updateFormDescription(e.target.value || "")}
                placeholder="Descrição do formulário (opcional)..."
              />
            </div>

            {form.questions.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground/60 border-2 border-dashed border-border/50 rounded-2xl bg-muted/10 transition-colors hover:bg-muted/20 hover:border-border">
                <div className="h-12 w-12 rounded-full bg-muted/50 flex items-center justify-center mb-4 border border-border/50 shadow-sm">
                  <Plus className="h-6 w-6 text-muted-foreground/70" />
                </div>
                <h3 className="text-base font-semibold text-foreground mb-1">Comece a construir</h3>
                <p className="text-sm">Escolha um campo à esquerda ou use o botão abaixo.</p>
              </div>
            )}

            <DndContext id="builder-questions" sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={form.questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
                <div>
                  {form.questions.map((q, i) => (
                    <div key={q.id} id={`question-${q.id}`} className="scroll-mt-24">
                      {i > 0 && <InsertSlot index={i} onInsert={handleAddQuestion} />}
                      <QuestionCard
                        question={q}
                        index={i}
                        isSelected={q.id === selectedQuestionId}
                        onSelect={() => selectQuestion(q.id)}
                        onDelete={() => handleDeleteQuestion(q.id)}
                        onDuplicate={() => duplicateQuestion(q.id)}
                      />
                    </div>
                  ))}
                </div>
              </SortableContext>
            </DndContext>

            <AddQuestionMenu onAdd={(type) => handleAddQuestion(type)}>
              <Button
                variant="outline"
                className="w-full h-14 border-dashed text-muted-foreground hover:text-foreground mt-6"
              >
                <Plus className="mr-2 h-4 w-4" /> Adicionar pergunta
              </Button>
            </AddQuestionMenu>
          </div>
          </ScrollArea>
      </main>

      {/* ── RIGHT SIDEBAR ────────────────────────────────────────────── */}
      <aside className="w-72 xl:w-80 flex-shrink-0 border-l bg-card flex flex-col overflow-hidden">
        <div className="flex h-14 items-center border-b px-4">
          {builderMode === "logic" ? (
            <><Zap className="mr-2 h-4 w-4 text-muted-foreground" /><h3 className="font-semibold text-sm">Lógica</h3></>
          ) : (
            <><Settings2 className="mr-2 h-4 w-4 text-muted-foreground" /><h3 className="font-semibold text-sm">Propriedades</h3></>
          )}
        </div>
        <ScrollArea className="flex-1">
          {builderMode === "logic" ? (
            selectedQuestion ? (
              <LogicPanel question={selectedQuestion} allQuestions={form.questions} />
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-8 text-center text-muted-foreground">
                <Zap className="h-8 w-8 mb-4 opacity-20" />
                <p className="text-sm">Selecione uma pergunta para definir sua lógica.</p>
              </div>
            )
          ) : (
            selectedQuestion ? (
              <PropertiesPanel question={selectedQuestion} />
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-8 text-center text-muted-foreground">
                <Settings2 className="h-8 w-8 mb-4 opacity-20" />
                <p className="text-sm">Selecione uma pergunta para editar suas propriedades.</p>
              </div>
            )
          )}
        </ScrollArea>
      </aside>

      {/* ── LIVE PREVIEW (drawer) ───────────────────────────────────── */}
      <PreviewDrawer
        form={form}
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        resetKey={previewKey}
        onReset={() => setPreviewKey(Date.now())}
      />

      {/* ── BUILDER TOUR ─────────────────────────────────────────────── */}
      <BuilderTour />

      {/* ── DISCARD DRAFT ───────────────────────────────────────────── */}
      <AlertDialog open={showDiscardDialog} onOpenChange={setShowDiscardDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações não publicadas?</AlertDialogTitle>
            <AlertDialogDescription>
              O editor volta para a versão que está no ar agora. As edições feitas desde a última
              atualização serão perdidas. As respostas recebidas não são afetadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction onClick={handleDiscardDraft}>Descartar alterações</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── SHARE DIALOG ────────────────────────────────────────────── */}
      <FormShareDialog
        form={form}
        open={showShareDialog}
        onOpenChange={setShowShareDialog}
      />

      {/* ── SYNTHETIC PANEL (SSR) ───────────────────────────────────── */}
      <SyntheticPanelModal
        formId={form.id}
        formTitle={form.title}
        open={showSyntheticModal}
        onOpenChange={setShowSyntheticModal}
      />
    </div>
  )
}
