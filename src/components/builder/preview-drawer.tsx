"use client"

import { useEffect, useState } from "react"
import { Eye, Monitor, RefreshCw, Smartphone, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { FormRenderer } from "@/components/renderer/form-renderer"
import type { Form } from "@/lib/types/form"
import { cn } from "@/lib/utils"

export interface PreviewDrawerProps {
  form: Form
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Changing this remounts the renderer (restart the preview). */
  resetKey: number
  onReset: () => void
}

type Device = "desktop" | "mobile"

/**
 * Live preview as a slide-over drawer, so it doesn't permanently take a
 * column from the editor. Non-modal: the form stays editable behind it.
 */
export function PreviewDrawer({ form, open, onOpenChange, resetKey, onReset }: PreviewDrawerProps) {
  const [device, setDevice] = useState<Device>("mobile")

  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onOpenChange(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open, onOpenChange])

  async function handleSubmit() {
    toast.success("Preview concluído", { description: "No modo preview as respostas não são salvas." })
    return { preview: true }
  }

  return (
    <aside
      aria-label="Pré-visualização do formulário"
      aria-hidden={!open}
      inert={!open}
      className={cn(
        "fixed right-0 top-16 bottom-0 z-40 flex w-full max-w-[460px] flex-col border-l bg-muted transition-[transform,box-shadow] duration-300 ease-out",
        open ? "translate-x-0 shadow-2xl" : "translate-x-full shadow-none",
      )}
    >
      <div className="flex h-12 shrink-0 items-center justify-between border-b bg-card px-3">
        <div className="flex items-center gap-1" role="group" aria-label="Dispositivo">
          <Button
            size="icon"
            variant={device === "mobile" ? "secondary" : "ghost"}
            className="h-8 w-8"
            onClick={() => setDevice("mobile")}
            aria-label="Celular"
            aria-pressed={device === "mobile"}
          >
            <Smartphone className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant={device === "desktop" ? "secondary" : "ghost"}
            className="h-8 w-8"
            onClick={() => setDevice("desktop")}
            aria-label="Desktop"
            aria-pressed={device === "desktop"}
          >
            <Monitor className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onReset} aria-label="Reiniciar preview">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
        <span className="text-sm font-medium">Pré-visualização</span>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => onOpenChange(false)} aria-label="Fechar preview">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex flex-1 items-center justify-center overflow-hidden p-4">
        {!open ? null : form.questions.length === 0 ? (
          <div className="flex flex-col items-center gap-3 text-center text-muted-foreground">
            <Eye className="h-10 w-10 opacity-20" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium">Nenhuma pergunta ainda</p>
              <p className="mt-1 text-xs">Adicione campos para ver o preview.</p>
            </div>
          </div>
        ) : device === "mobile" ? (
          <div className="relative flex h-[640px] max-h-full w-[300px] shrink-0 flex-col overflow-hidden rounded-[2.5rem] border-[6px] border-zinc-900 bg-background shadow-xl">
            <div className="pointer-events-none absolute inset-x-0 top-0 z-50 flex h-5 justify-center">
              <div className="h-5 w-24 rounded-b-2xl bg-zinc-900" />
            </div>
            <FormRenderer key={`mobile-${resetKey}`} form={form} className="!min-h-full !justify-start" onSubmit={handleSubmit} />
          </div>
        ) : (
          <div className="flex h-full w-full flex-col overflow-hidden rounded-lg border bg-background shadow-md">
            <div className="flex h-8 shrink-0 items-center gap-1.5 border-b bg-muted/40 px-3">
              <div className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
              <div className="h-2.5 w-2.5 rounded-full bg-yellow-400/80" />
              <div className="h-2.5 w-2.5 rounded-full bg-green-400/80" />
              <div className="ml-3 flex max-w-xs flex-1 select-none items-center justify-center rounded border bg-background px-2 py-0.5 font-mono text-[9px] text-muted-foreground/60">
                /f/{form.slug || "meu-form"}
              </div>
            </div>
            <div className="relative flex-1 overflow-auto">
              <FormRenderer key={`desktop-${resetKey}`} form={form} className="!min-h-full !justify-start" onSubmit={handleSubmit} />
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
