"use client"

import type { ReactNode } from "react"
import { Type } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { QuestionType } from "@/lib/types/form"
import { QUESTION_TYPES } from "@/lib/types/form"
import { FIELD_GROUPS, TYPE_ICONS } from "@/components/builder/builder-constants"

export interface AddQuestionMenuProps {
  onAdd: (type: QuestionType) => void
  /** The trigger element (rendered with `asChild`). */
  children: ReactNode
  align?: "start" | "center" | "end"
}

/** Dropdown listing every field type by group; used for "insert here" and the add button. */
export function AddQuestionMenu({ onAdd, children, align = "center" }: AddQuestionMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} collisionPadding={12} className="w-64 max-h-[min(70vh,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto">
        {FIELD_GROUPS.map((group, i) => (
          <DropdownMenuGroup key={group.id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {group.label}
            </DropdownMenuLabel>
            {group.types.map((type) => {
              const Icon = TYPE_ICONS[type] ?? Type
              return (
                <DropdownMenuItem key={type} onSelect={() => onAdd(type)} className="gap-2">
                  <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  {QUESTION_TYPES[type].label}
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
