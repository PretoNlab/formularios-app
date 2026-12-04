"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { FieldProps } from "./field-props"
import { CouponOutcome, hasPrizeToReveal } from "./coupon"

/** Share of the cover that must be scratched before it auto-reveals. */
const REVEAL_AT = 0.45
const BRUSH = 22

/**
 * ScratchCardField — playful reveal of a guaranteed coupon: the ticket is
 * already there under a scratchable cover. Nothing is drawn by chance.
 * Keyboard/screen-reader users get the "Revelar" button.
 */
export function ScratchCardField({ question, couponState = { kind: "preview" } }: FieldProps) {
    const [revealed, setRevealed] = useState(false)
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const wrapRef = useRef<HTMLDivElement>(null)
    const drawingRef = useRef(false)
    const movesRef = useRef(0)

    const playable = hasPrizeToReveal(couponState)

    // Paint the cover once the ticket has a size.
    useEffect(() => {
        if (!playable || revealed) return
        const canvas = canvasRef.current
        const wrap = wrapRef.current
        const ctx = canvas?.getContext("2d")
        if (!canvas || !wrap || !ctx) return
        const { width, height } = wrap.getBoundingClientRect()
        const dpr = window.devicePixelRatio || 1
        canvas.width = Math.max(1, Math.round(width * dpr))
        canvas.height = Math.max(1, Math.round(height * dpr))
        ctx.scale(dpr, dpr)

        const styles = getComputedStyle(wrap)
        const cover = styles.getPropertyValue("--ff-accent").trim() || "#9ca3af"
        const ink = styles.getPropertyValue("--ff-bg").trim() || "#ffffff"
        ctx.fillStyle = cover
        ctx.fillRect(0, 0, width, height)
        ctx.fillStyle = ink
        ctx.font = "700 18px system-ui, sans-serif"
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillText("✨ Raspe aqui ✨", width / 2, height / 2)
        ctx.globalCompositeOperation = "destination-out"
    }, [playable, revealed])

    const scratchedShare = useCallback((): number => {
        const canvas = canvasRef.current
        const ctx = canvas?.getContext("2d")
        if (!canvas || !ctx) return 1
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
        let clear = 0
        let total = 0
        // Sample every 16th pixel — plenty for a progress estimate.
        for (let i = 3; i < data.length; i += 64) {
            total++
            if (data[i] === 0) clear++
        }
        return total === 0 ? 1 : clear / total
    }, [])

    function scratchAt(clientX: number, clientY: number) {
        const canvas = canvasRef.current
        const ctx = canvas?.getContext("2d")
        if (!canvas || !ctx) return
        const rect = canvas.getBoundingClientRect()
        ctx.beginPath()
        ctx.arc(clientX - rect.left, clientY - rect.top, BRUSH, 0, Math.PI * 2)
        ctx.fill()
        movesRef.current++
        if (movesRef.current % 8 === 0 && scratchedShare() >= REVEAL_AT) setRevealed(true)
    }

    if (!playable) return <CouponOutcome question={question} couponState={couponState} />

    return (
        <div className="ff-scratch">
            <div ref={wrapRef} className="ff-scratch-area">
                <div aria-hidden={!revealed}>
                    <CouponOutcome question={question} couponState={couponState} />
                </div>
                {!revealed && (
                    <canvas
                        ref={canvasRef}
                        className="ff-scratch-cover"
                        aria-hidden
                        onPointerDown={(e) => {
                            drawingRef.current = true
                            e.currentTarget.setPointerCapture?.(e.pointerId)
                            scratchAt(e.clientX, e.clientY)
                        }}
                        onPointerMove={(e) => {
                            if (drawingRef.current) scratchAt(e.clientX, e.clientY)
                        }}
                        onPointerUp={() => {
                            drawingRef.current = false
                        }}
                        onPointerCancel={() => {
                            drawingRef.current = false
                        }}
                    />
                )}
            </div>
            {!revealed && (
                <button type="button" className="ff-scratch-skip" onClick={() => setRevealed(true)}>
                    Revelar sem raspar
                </button>
            )}
        </div>
    )
}
