"use client"

import { Info, TriangleAlert } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { useBuilderStore } from "@/stores/builder-store"
import type { Question, QuestionProperties } from "@/lib/types/form"
import { QUESTION_TYPES } from "@/lib/types/form"
import {
  COUPON_PREFIX_MAX,
  couponIdentitySources,
  normalizeCouponPrefix,
  validateCouponScreens,
} from "@/lib/rewards/coupon"

/** Parses a positive integer input; empty/invalid → undefined (= no limit). */
function positiveInt(raw: string): number | undefined {
  if (raw.trim() === "") return undefined
  const n = Math.floor(Number(raw))
  return Number.isFinite(n) && n > 0 ? n : undefined
}

export function CouponEditor({ question }: { question: Question }) {
  const updateQuestion = useBuilderStore((s) => s.updateQuestion)
  const questions = useBuilderStore((s) => s.form?.questions ?? [])
  const props = question.properties

  const set = (patch: Partial<QuestionProperties>) =>
    updateQuestion(question.id, { properties: { ...props, ...patch } })

  const identitySources = couponIdentitySources(questions)
  const hasEmailField = questions.some((q) => q.type === "email")
  const multipleError = validateCouponScreens(questions)

  return (
    <div className="space-y-4">
      <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Prêmio</label>

      {question.type !== "coupon" && (
        <p className="flex gap-2 rounded-md bg-muted/60 p-2.5 text-[11px] leading-snug text-muted-foreground">
          <Info className="mt-px h-3.5 w-3.5 shrink-0" />
          {question.type === "prize_wheel"
            ? "Todas as fatias da roleta mostram o mesmo benefício: todo mundo ganha, a roleta só revela o cupom. Sem sorteio: o resultado não depende de sorte."
            : "A raspadinha esconde o mesmo cupom para todo mundo: raspar só revela. Sem sorteio: o resultado não depende de sorte."}
        </p>
      )}

      {multipleError && (
        <p className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2.5 text-[11px] leading-snug text-destructive">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
          {multipleError}
        </p>
      )}

      <div className="space-y-1">
        <label htmlFor="coupon-discount" className="text-[11px] text-muted-foreground">Benefício (aparece em destaque)</label>
        <Input
          id="coupon-discount"
          value={props.couponDiscount ?? ""}
          maxLength={60}
          onChange={(e) => set({ couponDiscount: e.target.value || undefined })}
          placeholder="ex: 10% OFF, Frete grátis"
          className="text-sm h-8"
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="coupon-prefix" className="text-[11px] text-muted-foreground">Prefixo do código</label>
        <Input
          id="coupon-prefix"
          value={props.couponPrefix ?? ""}
          maxLength={COUPON_PREFIX_MAX}
          onChange={(e) => set({ couponPrefix: e.target.value || undefined })}
          placeholder="PROMO"
          className="text-sm h-8 font-mono uppercase"
        />
        <p className="text-[11px] text-muted-foreground">
          Cada pessoa recebe um código único, ex: <span className="font-mono">{normalizeCouponPrefix(props.couponPrefix)}-X7K2P9</span>
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label htmlFor="coupon-validity" className="text-[11px] text-muted-foreground">Validade (dias)</label>
          <Input
            id="coupon-validity"
            type="number"
            min={1}
            value={props.couponValidityDays ?? ""}
            onChange={(e) => set({ couponValidityDays: positiveInt(e.target.value) })}
            placeholder="Sem validade"
            className="text-sm h-8"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="coupon-stock" className="text-[11px] text-muted-foreground">Quantidade</label>
          <Input
            id="coupon-stock"
            type="number"
            min={1}
            value={props.couponStock ?? ""}
            onChange={(e) => set({ couponStock: positiveInt(e.target.value) })}
            placeholder="Ilimitado"
            className="text-sm h-8"
          />
        </div>
      </div>

      <div className="flex items-center justify-between rounded-lg border p-3">
        <div className="pr-3">
          <p className="text-sm font-medium">Enviar por e-mail</p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {hasEmailField ? "Usa o e-mail respondido no formulário" : "Adicione um campo de E-mail para ativar"}
          </p>
        </div>
        <Switch
          checked={!!props.couponSendEmail}
          disabled={!hasEmailField && !props.couponSendEmail}
          onCheckedChange={(v) => set({ couponSendEmail: v || undefined })}
        />
      </div>

      {identitySources.length > 0 ? (
        <p className="flex gap-2 rounded-md bg-muted/60 p-2.5 text-[11px] leading-snug text-muted-foreground">
          <Info className="mt-px h-3.5 w-3.5 shrink-0" />
          Um cupom por pessoa, identificada pelo {QUESTION_TYPES[identitySources[0]].label} respondido.
        </p>
      ) : (
        <p className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-2.5 text-[11px] leading-snug text-amber-700 dark:text-amber-400">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
          Sem campo de CPF, WhatsApp, telefone ou e-mail, cada resposta gera um cupom novo. Adicione um deles para limitar a um por pessoa.
        </p>
      )}

      <p className="text-[11px] leading-snug text-muted-foreground">
        Coloque as regras na descrição (ex: válido em compras acima de R$ 50). O cupom aparece depois do envio e o código fica salvo nas respostas.
      </p>
    </div>
  )
}
