"use client"

import { useEffect, useRef, useState } from "react"
import type { FieldProps } from "./field-props"
import { CouponOutcome, hasPrizeToReveal } from "./coupon"

const SLICES = 8
const SPIN_MS = 3600
const SIZE = 260
const R = SIZE / 2

function slicePath(i: number): string {
    const a0 = (2 * Math.PI * i) / SLICES - Math.PI / 2
    const a1 = (2 * Math.PI * (i + 1)) / SLICES - Math.PI / 2
    const x0 = R + R * Math.cos(a0)
    const y0 = R + R * Math.sin(a0)
    const x1 = R + R * Math.cos(a1)
    const y1 = R + R * Math.sin(a1)
    return `M${R},${R} L${x0.toFixed(2)},${y0.toFixed(2)} A${R},${R} 0 0 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z`
}

function prefersReducedMotion(): boolean {
    return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
}

/**
 * PrizeWheelField — playful reveal of a guaranteed coupon. Every slice shows
 * the same benefit, so the spin decides nothing (no sorteio): it is only an
 * animation before the ticket appears.
 */
export function PrizeWheelField({ question, couponState = { kind: "preview" } }: FieldProps) {
    const [phase, setPhase] = useState<"idle" | "spinning" | "done">("idle")
    const [rotation, setRotation] = useState(0)
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => () => {
        if (timerRef.current) clearTimeout(timerRef.current)
    }, [])

    if (!hasPrizeToReveal(couponState) || phase === "done") {
        return <CouponOutcome question={question} couponState={couponState} />
    }

    const label = question.properties.couponDiscount?.trim() || "🎁"

    function spin() {
        if (phase !== "idle") return
        if (prefersReducedMotion()) {
            setPhase("done")
            return
        }
        // Five full turns, stopping on the middle of a slice (they're all equal).
        const sliceDeg = 360 / SLICES
        setRotation(360 * 5 + sliceDeg * Math.floor(Math.random() * SLICES) + sliceDeg / 2)
        setPhase("spinning")
        timerRef.current = setTimeout(() => setPhase("done"), SPIN_MS + 300)
    }

    return (
        <div className="ff-wheel">
            <div className="ff-wheel-stage">
                <div className="ff-wheel-pointer" aria-hidden />
                <svg
                    className="ff-wheel-disc"
                    width={SIZE}
                    height={SIZE}
                    viewBox={`0 0 ${SIZE} ${SIZE}`}
                    role="img"
                    aria-label={`Roleta: todas as fatias valem ${label}`}
                    style={{
                        transform: `rotate(${rotation}deg)`,
                        transition: phase === "spinning" ? `transform ${SPIN_MS}ms cubic-bezier(0.17, 0.67, 0.12, 1)` : undefined,
                    }}
                >
                    {Array.from({ length: SLICES }, (_, i) => {
                        const mid = (360 / SLICES) * (i + 0.5)
                        return (
                            <g key={i}>
                                <path d={slicePath(i)} className={i % 2 === 0 ? "ff-wheel-slice-a" : "ff-wheel-slice-b"} />
                                <text
                                    x={R}
                                    y={R * 0.32}
                                    transform={`rotate(${mid} ${R} ${R})`}
                                    textAnchor="middle"
                                    dominantBaseline="middle"
                                    className={i % 2 === 0 ? "ff-wheel-label-a" : "ff-wheel-label-b"}
                                >
                                    {label.length > 10 ? `${label.slice(0, 9)}…` : label}
                                </text>
                            </g>
                        )
                    })}
                    <circle cx={R} cy={R} r={R * 0.14} className="ff-wheel-hub" />
                </svg>
            </div>
            <button type="button" className="ff-cta-btn" onClick={spin} disabled={phase === "spinning"}>
                {phase === "spinning" ? "Girando…" : "Girar a roleta"}
            </button>
            <p className="ff-coupon-meta">Todas as fatias valem o mesmo prêmio — todo mundo ganha.</p>
        </div>
    )
}
