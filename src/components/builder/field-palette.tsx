"use client"

import { useMemo, useRef, useState, useEffect } from "react"
import { Search, Type, X } from "lucide-react"
import type { QuestionType } from "@/lib/types/form"
import { QUESTION_TYPES } from "@/lib/types/form"
import { TYPE_ICONS, filterFieldGroups } from "@/components/builder/builder-constants"
import { cn } from "@/lib/utils"

export interface FieldPaletteProps {
  onAdd: (type: QuestionType) => void
  className?: string
}

/** Compact, grouped list of field types. "/" focuses the search. */
export function FieldPalette({ onAdd, className }: FieldPaletteProps) {
  const [query, setQuery] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)
  const groups = useMemo(() => filterFieldGroups(query), [query])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey) return
      const target = e.target
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return
      e.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  function add(type: QuestionType) {
    onAdd(type)
    setQuery("")
  }

  return (
    <div className={cn("space-y-5", className)}>
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && groups[0]?.types[0]) add(groups[0].types[0])
            if (e.key === "Escape") { setQuery(""); e.currentTarget.blur() }
          }}
          placeholder="Buscar campo…"
          aria-label="Buscar campo"
          className="w-full h-9 rounded-lg border border-input bg-background pl-8 pr-10 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Limpar busca"
            className="absolute right-2 top-2.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <kbd className="absolute right-2 top-2 rounded border bg-muted px-1.5 text-[10px] font-mono text-muted-foreground pointer-events-none">/</kbd>
        )}
      </div>

      {groups.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-4">Nenhum campo encontrado</p>
      )}

      {groups.map((group) => (
        <section key={group.id} className="space-y-2" aria-labelledby={`field-group-${group.id}`}>
          <h4
            id={`field-group-${group.id}`}
            className={cn(
              "text-[11px] font-semibold uppercase tracking-wider",
              group.featured ? "text-violet-700 dark:text-violet-400" : "text-muted-foreground",
            )}
          >
            {group.label}
          </h4>
          <div className="grid grid-cols-2 gap-1.5">
            {group.types.map((type) => {
              const Icon = TYPE_ICONS[type] ?? Type
              const meta = QUESTION_TYPES[type]
              return (
                <button
                  key={type}
                  type="button"
                  title={meta.description}
                  onClick={() => add(type)}
                  className={cn(
                    "group flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    group.featured
                      ? "border-violet-200 bg-violet-50 hover:bg-violet-100 dark:border-violet-900/60 dark:bg-violet-950/30 dark:hover:bg-violet-950/60"
                      : "border-border/70 bg-background hover:bg-muted",
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      group.featured ? "text-violet-600 dark:text-violet-400" : "text-muted-foreground group-hover:text-foreground",
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate">{meta.label}</span>
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
