"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Copy, GripVertical, Trash2, Type } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Question, QuestionType } from "@/lib/types/form"
import { QUESTION_TYPES } from "@/lib/types/form"
import { TYPE_ICONS } from "@/components/builder/builder-constants"
import { cn } from "@/lib/utils"

export interface QuestionCardProps {
  question: Question
  index: number
  isSelected: boolean
  onSelect: () => void
  onDelete: () => void
  onDuplicate: () => void
}

export function QuestionCard({ question, index, isSelected, onSelect, onDelete, onDuplicate }: QuestionCardProps) {
  const Icon = TYPE_ICONS[question.type] ?? Type
  const typeLabel = QUESTION_TYPES[question.type as QuestionType]?.label ?? question.type
  const hasLogic = (question.logicRules?.length ?? 0) > 0

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: question.id })

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onSelect() }
      }}
      tabIndex={0}
      aria-current={isSelected ? "true" : undefined}
      aria-label={`Pergunta ${index + 1}: ${question.title || "Sem título"}`}
      className={cn(
        "group relative flex items-center gap-3 rounded-xl border bg-card p-4 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isSelected
          ? "border-violet-500 shadow-[0_8px_24px_-8px_rgba(124,58,237,0.35)] ring-1 ring-violet-500/30"
          : "border-border/60 hover:border-border hover:shadow-sm",
        isDragging && "z-10 opacity-60 shadow-xl",
      )}
    >
      <button
        type="button"
        className={cn(
          "-ml-1 flex h-8 w-5 shrink-0 items-center justify-center rounded text-muted-foreground/40 hover:text-foreground cursor-grab active:cursor-grabbing transition-opacity",
          isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
        )}
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        aria-label="Arrastar para reordenar"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      <div
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
          isSelected ? "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300" : "bg-muted text-muted-foreground",
        )}
        aria-hidden="true"
      >
        <Icon className="h-4 w-4" />
      </div>

      <div className="min-w-0 flex-1">
        <h3 className="truncate text-sm font-medium text-foreground">
          <span className="mr-1.5 tabular-nums text-muted-foreground">{index + 1}.</span>
          {question.title || <span className="italic text-muted-foreground/60">Sem título</span>}
          {question.required && (
            <span className="ml-0.5 text-violet-600" title="Obrigatória" aria-label="obrigatória">*</span>
          )}
        </h3>
        <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
          {typeLabel}
          {hasLogic && (
            <span className="rounded bg-amber-500/10 px-1.5 py-px text-[10px] font-medium text-amber-700 dark:text-amber-400">
              lógica
            </span>
          )}
        </p>
      </div>

      <div
        className={cn(
          "flex shrink-0 items-center gap-0.5 transition-opacity",
          isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
        )}
      >
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={(e) => { e.stopPropagation(); onDuplicate() }}
          aria-label="Duplicar pergunta"
          title="Duplicar"
        >
          <Copy className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          onClick={(e) => { e.stopPropagation(); onDelete() }}
          aria-label="Excluir pergunta"
          title="Excluir"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
