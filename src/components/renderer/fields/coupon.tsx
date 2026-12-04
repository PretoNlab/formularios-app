"use client"

import { useEffect, useRef, useState } from "react"
import type { FieldProps } from "./field-props"
import type { CouponScreenState } from "@/lib/rewards/coupon"
import { normalizeCouponPrefix } from "@/lib/rewards/coupon"

const PREVIEW_SUFFIX = "X7K2P9"

function formatExpiry(iso: string): string {
    return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date(iso))
}

function previewExpiry(days: number | undefined): string | null {
    if (!days || days <= 0) return null
    const d = new Date()
    d.setDate(d.getDate() + Math.floor(days))
    return d.toISOString()
}

interface TicketProps {
    code: string
    discount: string | null
    expiresAt: string | null
}

function CouponTicket({ code, discount, expiresAt }: TicketProps) {
    const [copied, setCopied] = useState(false)
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => () => {
        if (timerRef.current) clearTimeout(timerRef.current)
    }, [])

    async function copy() {
        try {
            await navigator.clipboard.writeText(code)
            setCopied(true)
            if (timerRef.current) clearTimeout(timerRef.current)
            timerRef.current = setTimeout(() => setCopied(false), 2000)
        } catch {
            // Clipboard blocked (http, old browser): the code is selectable anyway.
        }
    }

    return (
        <div className="ff-coupon-ticket">
            {discount && <p className="ff-coupon-discount">{discount}</p>}
            <code className="ff-coupon-code" data-testid="coupon-code">{code}</code>
            <button type="button" className="ff-coupon-copy" onClick={copy}>
                {copied ? "Copiado ✓" : "Copiar código"}
            </button>
            {expiresAt && <p className="ff-coupon-meta" style={{ marginTop: 12 }}>Válido até {formatExpiry(expiresAt)}</p>}
        </div>
    )
}

/**
 * True when there is a prize to reveal (a real coupon, or the builder preview).
 * Wheel/scratch screens only play their animation in that case — nobody
 * spins a wheel just to read "esgotado".
 */
export function hasPrizeToReveal(state: CouponScreenState): boolean {
    return state.kind === "preview" || (state.kind === "result" && state.result.status === "issued")
}

/**
 * Renders the outcome of issuing a coupon: the ticket (code, copy button,
 * validity) or the explanation when none was issued. Shared by every promo
 * screen (cupom, roleta, raspadinha).
 */
export function CouponOutcome({ question, couponState }: { question: FieldProps["question"]; couponState: CouponScreenState }) {
    const props = question.properties
    const discount = props.couponDiscount?.trim() || null

    switch (couponState.kind) {
        case "preview":
            return (
                <div className="ff-coupon" aria-live="polite">
                    <CouponTicket
                        code={`${normalizeCouponPrefix(props.couponPrefix)}-${PREVIEW_SUFFIX}`}
                        discount={discount}
                        expiresAt={previewExpiry(props.couponValidityDays)}
                    />
                    <span className="ff-coupon-badge">Prévia — o código real é gerado no envio</span>
                </div>
            )
        case "offline":
            return (
                <div className="ff-coupon" aria-live="polite">
                    <p className="ff-coupon-message">
                        Você está offline. Seu cupom será gerado assim que a resposta for enviada
                        {props.couponSendEmail ? " e chegará no seu e-mail." : "."}
                    </p>
                </div>
            )
        case "unavailable":
            return (
                <div className="ff-coupon" aria-live="polite">
                    <p className="ff-coupon-message">Não foi possível gerar seu cupom agora.</p>
                </div>
            )
        case "result": {
            const result = couponState.result
            if (result.status === "already_claimed") {
                return (
                    <div className="ff-coupon" aria-live="polite">
                        <p className="ff-coupon-message">
                            Esses dados já receberam um cupom nesta promoção — é um por pessoa.
                        </p>
                    </div>
                )
            }
            if (result.status === "sold_out") {
                return (
                    <div className="ff-coupon" aria-live="polite">
                        <p className="ff-coupon-message">
                            Os cupons desta promoção esgotaram. Obrigado por participar!
                        </p>
                    </div>
                )
            }
            return (
                <div className="ff-coupon" aria-live="polite">
                    <CouponTicket code={result.code} discount={result.discount} expiresAt={result.expiresAt} />
                    {result.emailed && <p className="ff-coupon-meta">Também enviamos o cupom para o seu e-mail.</p>}
                </div>
            )
        }
    }
}

/**
 * CouponField — "Cupom garantido" end screen. The code is issued by the server
 * on submit (unique, one per CPF/WhatsApp/e-mail, optional stock); this only
 * renders the outcome passed down by the renderer.
 */
export function CouponField({ question, couponState = { kind: "preview" } }: FieldProps) {
    return <CouponOutcome question={question} couponState={couponState} />
}
