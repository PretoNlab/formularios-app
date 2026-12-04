"use client"

import { Plus } from "lucide-react"
import type { QuestionType } from "@/lib/types/form"
import { AddQuestionMenu } from "@/components/builder/add-question-menu"

export interface InsertSlotProps {
  /** Position the new question will take. */
  index: number
  onInsert: (type: QuestionType, index: number) => void
}

/** Thin gap between questions that reveals "+ Inserir aqui" on hover/focus. */
export function InsertSlot({ index, onInsert }: InsertSlotProps) {
  return (
    <div className="group/slot relative flex h-5 items-center">
      <div className="h-px flex-1 bg-violet-400/0 transition-colors group-hover/slot:bg-violet-400/60 group-focus-within/slot:bg-violet-400/60" />
      <AddQuestionMenu onAdd={(type) => onInsert(type, index)}>
        <button
          type="button"
          aria-label={`Inserir pergunta na posição ${index + 1}`}
          className="mx-2 flex items-center gap-1 rounded-full border border-violet-300 bg-background px-2.5 py-0.5 text-[11px] font-medium text-violet-700 opacity-0 shadow-sm transition-opacity focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/slot:opacity-100 data-[state=open]:opacity-100 dark:border-violet-800 dark:text-violet-300"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          Inserir aqui
        </button>
      </AddQuestionMenu>
      <div className="h-px flex-1 bg-violet-400/0 transition-colors group-hover/slot:bg-violet-400/60 group-focus-within/slot:bg-violet-400/60" />
    </div>
  )
}
