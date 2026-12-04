"use client"

import { AlertCircle, Check, Loader2 } from "lucide-react"
import type { FormStatus } from "@/lib/types/form"
import type { SaveStatus } from "@/lib/hooks/use-auto-save"
import { cn } from "@/lib/utils"

export interface SaveIndicatorProps {
  status: SaveStatus
  errorMessage: string | null
  formStatus: FormStatus
  hasDraft: boolean
  onRetry: () => void
  className?: string
}

interface IndicatorView {
  label: string
  /** Compact label for narrower screens. */
  shortLabel?: string
  tone: "muted" | "amber" | "green" | "red"
  icon: "spin" | "check" | "dot" | "alert"
  title?: string
}

/** Decides what the toolbar says about saving/publication. Exported for tests. */
export function getIndicatorView({ status, errorMessage, formStatus, hasDraft }: Omit<SaveIndicatorProps, "onRetry" | "className">): IndicatorView {
  if (status === "error") {
    return { label: "Erro ao salvar", tone: "red", icon: "alert", title: errorMessage ?? undefined }
  }
  if (status === "saving" || status === "pending") {
    return { label: "Salvando…", tone: "muted", icon: "spin" }
  }
  if (formStatus === "draft") {
    return status === "saved"
      ? { label: "Rascunho salvo", tone: "muted", icon: "check" }
      : { label: "Rascunho", tone: "muted", icon: "dot" }
  }
  if (hasDraft) {
    return {
      label: "Alterações não publicadas",
      shortLabel: "Não publicado",
      tone: "amber",
      icon: "dot",
      title: "Suas edições estão salvas, mas o formulário no ar só muda quando você clicar em Atualizar.",
    }
  }
  return formStatus === "closed"
    ? { label: "Encerrado", tone: "muted", icon: "dot" }
    : { label: "Publicado", tone: "green", icon: "check" }
}

const TONE_CLASSES: Record<IndicatorView["tone"], string> = {
  muted: "text-muted-foreground",
  amber: "text-amber-700 dark:text-amber-400",
  green: "text-green-700 dark:text-green-400",
  red: "text-destructive",
}

/** Small status label in the builder toolbar ("Salvando…", "Alterações não publicadas"…). */
export function SaveIndicator({ className, onRetry, ...props }: SaveIndicatorProps) {
  const view = getIndicatorView(props)
  const content = (
    <>
      {view.icon === "spin" && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
      {view.icon === "check" && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
      {view.icon === "alert" && <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />}
      {view.icon === "dot" && (
        <span
          className={cn("h-1.5 w-1.5 rounded-full", view.tone === "amber" ? "bg-amber-500" : "bg-muted-foreground/50")}
          aria-hidden="true"
        />
      )}
      {view.shortLabel ? (
        <>
          <span className="2xl:hidden">{view.shortLabel}</span>
          <span className="hidden 2xl:inline">{view.label}</span>
        </>
      ) : (
        view.label
      )}
    </>
  )
  const classes = cn("flex h-8 items-center gap-1.5 whitespace-nowrap px-2 text-xs font-medium", TONE_CLASSES[view.tone], className)

  if (view.tone === "red") {
    return (
      <button type="button" onClick={onRetry} title={view.title} className={cn(classes, "rounded-full hover:bg-destructive/10")} aria-live="polite">
        {content}
        <span className="underline underline-offset-2">Tentar de novo</span>
      </button>
    )
  }
  return (
    <span role="status" aria-live="polite" title={view.title} className={classes}>
      {content}
    </span>
  )
}
