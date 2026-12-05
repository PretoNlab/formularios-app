"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import type {
    AnswerValue,
    Form,
    RendererState,
} from "@/lib/types/form"
import { getThemeCSSVariables } from "@/config/themes"
import { RichText } from "@/components/ui/rich-text"
import { FIELD_COMPONENTS } from "@/components/renderer/fields"
import { FormStyles } from "@/components/renderer/form-styles"
import { computeHiddenQuestions, resolveNextIndex } from "@/lib/logic-engine"
import { isSafeUrl } from "@/lib/utils/safe-url"
import { REWARD_TYPES, toCouponScreenState, type CouponScreenState, type SubmitOutcome } from "@/lib/rewards/coupon"

/** Screens with no answer to collect. */
const LAYOUT_TYPES: ReadonlySet<string> = new Set(["welcome", "statement", "thank_you", ...REWARD_TYPES])
/** Reaching one of these submits the form and ends it there. */
const END_SCREEN_TYPES: ReadonlySet<string> = new Set(["thank_you", ...REWARD_TYPES])

// Re-export FormStyles so existing imports keep working
export { FormStyles } from "@/components/renderer/form-styles"

// ─── Progress Bar ──────────────────────────────────────────────────────────────

function ProgressBar({ current, total }: { current: number; total: number }) {
    const pct = total === 0 ? 0 : Math.min(100, Math.round((current / total) * 100))
    return (
        <div className="ff-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="ff-progress-track">
                <div className="ff-progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <span className="ff-progress-label">{pct}%</span>
        </div>
    )
}

// ─── Navigation ───────────────────────────────────────────────────────────────

interface NavProps {
    canGoBack: boolean
    onBack: () => void
    onNext: () => void
    isLayoutType: boolean
    isSubmitting: boolean
}

function Nav({ canGoBack, onBack, onNext, isLayoutType, isSubmitting }: NavProps) {
    if (isLayoutType) return null
    return (
        <div className="ff-nav">
            {canGoBack && (
                <button className="ff-nav-back" onClick={onBack} aria-label="Voltar">
                    ↑
                </button>
            )}
            <button
                className="ff-nav-ok"
                onClick={onNext}
                disabled={isSubmitting}
            >
                {isSubmitting ? (
                    <span className="ff-spinner" />
                ) : (
                    <>
                        OK <span className="ff-nav-enter">↵</span>
                    </>
                )}
            </button>
        </div>
    )
}

// ─── Main FormRenderer ─────────────────────────────────────────────────────────

export interface FormRendererProps {
    /** The full form definition including questions and theme */
    form: Form
    /** Called with the final answers Record when the form completes */
    onSubmit?: (answers: Record<string, AnswerValue>) => Promise<SubmitOutcome | void>
    /** Called each time the user advances a question (partial response tracking) */
    onProgress?: (questionId: string, value: AnswerValue) => void
    /** Override the initial renderer state (useful for resuming partial responses) */
    initialState?: Partial<RendererState>
    /** Class name added to the root wrapper */
    className?: string
    /** When true, shows an offline-queued notice on the completion screen */
    pendingSync?: boolean
    /** When true (free plan public forms), renders subtle viral attribution badge */
    showBranding?: boolean
}

async function executeFormSubmit(
    onSubmit: ((answers: Record<string, AnswerValue>) => Promise<SubmitOutcome | void>) | undefined,
    latestAnswers: Record<string, AnswerValue>,
): Promise<{ outcome: SubmitOutcome | void; failed: boolean }> {
    if (!onSubmit) return { outcome: undefined, failed: false }
    try {
        const outcome = await onSubmit(latestAnswers)
        return { outcome, failed: false }
    } catch (err: unknown) {
        console.error("[form submit]", err)
        return { outcome: undefined, failed: true }
    }
}

export function FormRenderer({
    form,
    onSubmit,
    onProgress,
    initialState,
    className = "",
    pendingSync = false,
    showBranding = false,
}: FormRendererProps) {
    const questions = [...form.questions].sort((a, b) => a.order - b.order)
    const { settings, theme } = form

    const [state, setState] = useState<RendererState>({
        currentQuestionIndex: 0,
        answers: {},
        startedAt: new Date().toISOString(),
        isSubmitting: false,
        isComplete: false,
        visitedQuestions: new Set(),
        ...initialState,
    })

    // Mirror of state.answers in a ref, so callbacks (goNext) can read the
    // latest answers even when invoked from a stale closure (e.g. setTimeout
    // inside auto-submit fields like yes_no, multiple_choice, rating).
    const answersRef = useRef(state.answers)
    useEffect(() => {
        answersRef.current = state.answers
    }, [state.answers])

    // Direction for the slide animation
    const [direction, setDirection] = useState<"up" | "down">("up")
    const [animating, setAnimating] = useState(false)
    const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const currentQ = questions[state.currentQuestionIndex]
    const isLastQuestion = state.currentQuestionIndex >= questions.length - 1
    const isLayoutQ = currentQ ? LAYOUT_TYPES.has(currentQ.type) : false
    const isEndScreen = currentQ ? END_SCREEN_TYPES.has(currentQ.type) : false

    // What the coupon screen shows; filled in from the submit outcome.
    const [couponState, setCouponState] = useState<CouponScreenState>({ kind: "preview" })

    // ── Answer helpers ──
    const currentAnswer = currentQ ? state.answers[currentQ.id] ?? null : null

    const setAnswer = useCallback(
        (v: AnswerValue) => {
            if (!currentQ) return
            setState((s) => ({
                ...s,
                answers: { ...s.answers, [currentQ.id]: v },
            }))
        },
        [currentQ, setState]
    )

    // ── Validation ──
    const isValid = useCallback(() => {
        if (!currentQ) return true
        const val = answersRef.current[currentQ.id]
        // Block navigation while a file upload is in progress (required or not)
        if (val === "__uploading__") return false
        if (!currentQ.required) return true
        if (val == null || val === "") return false
        if (Array.isArray(val) && val.length === 0) return false
        // Empty matrix object
        if (typeof val === "object" && val !== null && !Array.isArray(val) && !("fileUrl" in val) && Object.keys(val).length === 0) return false
        // "Outro" selecionado mas sem texto especificado
        if (typeof val === "string" && val === "__other__") return false
        if (Array.isArray(val) && val.some((v) => typeof v === "string" && v === "__other__")) return false
        return true
    }, [currentQ])

    // ── Navigate forward ──
    const goNext = useCallback(async () => {
        if (!isValid()) return
        if (state.isComplete) return

        // Read from ref so auto-submit fields (yes_no, multiple_choice, rating)
        // see the answer they just set, even when goNext fires from a stale
        // setTimeout closure.
        const latestAnswers = answersRef.current
        const hidden = computeHiddenQuestions(questions, latestAnswers)
        const nextIdx = resolveNextIndex(state.currentQuestionIndex, questions, latestAnswers, hidden)

        const nextQuestion = questions[nextIdx]
        const isNextEnd = nextQuestion ? END_SCREEN_TYPES.has(nextQuestion.type) : false

        if (nextIdx >= questions.length || isLastQuestion || isNextEnd) {
            setState((s) => ({ ...s, isSubmitting: true }))
            const { outcome, failed } = await executeFormSubmit(onSubmit, latestAnswers)
            if (onSubmit) setCouponState(toCouponScreenState(outcome, failed))
            setState((s) => ({
                ...s,
                isSubmitting: false,
                isComplete: true,
                ...(isNextEnd ? { currentQuestionIndex: nextIdx } : {}),
            }))
            return
        }

        if (currentQ && onProgress) {
            onProgress(currentQ.id, latestAnswers[currentQ.id] ?? null)
        }

        setDirection("up")
        setAnimating(true)
        if (animTimerRef.current) clearTimeout(animTimerRef.current)
        animTimerRef.current = setTimeout(() => {
            setState((s) => ({
                ...s,
                currentQuestionIndex: nextIdx,
                visitedQuestions: new Set([...(s.visitedQuestions as Set<string>), currentQ?.id ?? ""]),
            }))
            setAnimating(false)
        }, 220)
    }, [currentQ, isLastQuestion, isValid, onProgress, onSubmit, questions,
        state.isComplete, state.currentQuestionIndex, setState, setDirection, setAnimating, setCouponState])

    // ── Navigate back ──
    const goBack = useCallback(() => {
        if (state.currentQuestionIndex === 0) return
        const hidden = computeHiddenQuestions(questions, state.answers)
        let prevIdx = state.currentQuestionIndex - 1
        while (prevIdx > 0 && hidden.has(questions[prevIdx].id)) prevIdx--
        setDirection("down")
        setAnimating(true)
        if (animTimerRef.current) clearTimeout(animTimerRef.current)
        animTimerRef.current = setTimeout(() => {
            setState((s) => ({ ...s, currentQuestionIndex: prevIdx }))
            setAnimating(false)
        }, 220)
    }, [questions, state.currentQuestionIndex, state.answers, setState, setDirection, setAnimating])

    // ── Keyboard shortcut: Enter to advance ──
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key === "Enter" && !e.shiftKey && !isLayoutQ) {
                const tag = (e.target as HTMLElement).tagName
                if (tag === "TEXTAREA" || tag === "SELECT") return
                e.preventDefault()
                goNext()
            }
        }
        window.addEventListener("keydown", handler)
        return () => window.removeEventListener("keydown", handler)
    }, [goNext, isLayoutQ])

    // ── Cleanup animation timer on unmount ──
    useEffect(() => {
        return () => {
            if (animTimerRef.current) clearTimeout(animTimerRef.current)
        }
    }, [])

    // ── CSS variables from theme ──
    const cssVars = getThemeCSSVariables(theme)

    const brandingHref = `https://formularios.ia.br/?utm_source=powered_by&utm_medium=form_badge&utm_campaign=${encodeURIComponent(form.slug)}`
    const brandingBadge = showBranding ? (
        <a
            href={brandingHref}
            target="_blank"
            rel="noopener noreferrer"
            className="ff-branding-badge"
            aria-label="Criado com formularios.ia"
        >
            ✦ Criado com <strong>formularios.ia</strong>
        </a>
    ) : null

    // ── Completed screen ──
    // Completed without landing on an end screen (no thank-you/coupon screen,
    // or logic ended the form before reaching it).
    if (state.isComplete && !isEndScreen) {
        return (
            <div className={`ff-root ${className}`} style={cssVars as React.CSSProperties}>
                <FormStyles headingFont={theme.font.heading} bodyFont={theme.font.body} />
                <div className="ff-screen ff-screen--enter">
                    <div className="ff-card">
                        <div className="ff-thankyou">
                            <div className="ff-thankyou-icon">{pendingSync ? "📡" : "🎉"}</div>
                            <h2 className="ff-question-title">{pendingSync ? "Salvo!" : "Obrigado!"}</h2>
                            <p className="ff-thankyou-text">
                                {pendingSync
                                    ? "Você está offline. Sua resposta foi salva e será enviada automaticamente quando você tiver conexão."
                                    : settings.closeMessage || "Sua resposta foi registrada com sucesso."}
                            </p>
                            {isSafeUrl(settings.downloadUrl) && (
                                <a
                                    href={settings.downloadUrl!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="ff-download-btn"
                                >
                                    ⬇ {settings.downloadLabel || "Baixar material"}
                                </a>
                            )}
                        </div>
                    </div>
                </div>
                {brandingBadge}
            </div>
        )
    }

    if (!currentQ) return null

    const Renderer = FIELD_COMPONENTS[currentQ.type]
    const questionNumber =
        settings.showQuestionNumbers && !isLayoutQ
            ? questions
                .slice(0, state.currentQuestionIndex + 1)
                .filter((q) => !LAYOUT_TYPES.has(q.type))
                .length
            : null

    const slideClass = animating
        ? direction === "up"
            ? "ff-screen--exit-up"
            : "ff-screen--exit-down"
        : "ff-screen--enter"

    return (
        <div className={`ff-root ${className}`} style={cssVars as React.CSSProperties}>
            <FormStyles headingFont={theme.font.heading} bodyFont={theme.font.body} />

            {settings.showProgressBar && !state.isComplete && (() => {
                const inputTotal = questions.filter((q) => !LAYOUT_TYPES.has(q.type)).length
                const inputAnswered = questions
                    .slice(0, state.currentQuestionIndex + 1)
                    .filter((q) => !LAYOUT_TYPES.has(q.type)).length
                return inputTotal > 0
                    ? <ProgressBar current={inputAnswered} total={inputTotal} />
                    : null
            })()}

            {/* Logotipo da Marca */}
            {theme.logo?.url && (
                <div 
                    className={`ff-logo-container ${
                        theme.logo.position === "left" ? "ff-logo-left" : 
                        theme.logo.position === "right" ? "ff-logo-right" : "ff-logo-center"
                    }`}
                >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={theme.logo.url} alt="Logo" className="ff-logo-img" />
                </div>
            )}

            <div className={`ff-screen ${slideClass}`}>
                <div className="ff-card" style={currentQ.properties.contentAlign ? { textAlign: currentQ.properties.contentAlign } : undefined}>
                    {questionNumber != null && (
                        <div className="ff-question-number">
                            {questionNumber} <span className="ff-question-arrow">→</span>
                        </div>
                    )}

                    <h2 className="ff-question-title">
                        <RichText text={currentQ.title} />
                        {currentQ.required && (
                            <span className="ff-required" aria-label="Obrigatório">
                                *
                            </span>
                        )}
                    </h2>

                    {currentQ.description && (
                        <p className="ff-question-desc"><RichText text={currentQ.description} /></p>
                    )}

                    {currentQ.properties.videoUrl ? (
                        <video
                            src={currentQ.properties.videoUrl}
                            autoPlay
                            loop
                            muted
                            playsInline
                            className="ff-question-image"
                            style={{
                                display: "block",
                                maxWidth: "100%",
                                borderRadius: "8px",
                                marginTop: "0",
                                marginBottom: "24px",
                                marginLeft: currentQ.properties.contentAlign === "center" || currentQ.properties.contentAlign === "right" ? "auto" : "0",
                                marginRight: currentQ.properties.contentAlign === "center" || currentQ.properties.contentAlign === "left" || !currentQ.properties.contentAlign ? "auto" : "0",
                            }}
                        />
                    ) : currentQ.properties.imageUrl ? (
                        <img
                            src={currentQ.properties.imageUrl}
                            alt=""
                            className="ff-question-image"
                            style={{
                                display: "block",
                                maxWidth: "100%",
                                borderRadius: "8px",
                                marginTop: "0",
                                marginBottom: "24px",
                                marginLeft: currentQ.properties.contentAlign === "center" || currentQ.properties.contentAlign === "right" ? "auto" : "0",
                                marginRight: currentQ.properties.contentAlign === "center" || currentQ.properties.contentAlign === "left" || !currentQ.properties.contentAlign ? "auto" : "0",
                            }}
                        />
                    ) : null}

                    <div className="ff-answer-area">
                        <Renderer
                            question={currentQ}
                            value={currentAnswer}
                            onChange={setAnswer}
                            onSubmit={goNext}
                            couponState={couponState}
                        />
                    </div>

                    {state.isComplete && isSafeUrl(settings.downloadUrl) && (
                        <a
                            href={settings.downloadUrl!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ff-download-btn"
                        >
                            ⬇ {settings.downloadLabel || "Baixar material"}
                        </a>
                    )}

                    <Nav
                        canGoBack={state.currentQuestionIndex > 0}
                        onBack={goBack}
                        onNext={goNext}
                        isLayoutType={isLayoutQ && currentQ.type !== "statement"}
                        isSubmitting={state.isSubmitting}
                    />

                    {!isLayoutQ && currentQ.type !== "multiple_choice" && currentQ.type !== "yes_no" && (
                        <p className="ff-hint">
                            Pressione <kbd>Enter</kbd> ↵ para confirmar
                        </p>
                    )}
                </div>
            </div>
            {brandingBadge}
        </div>
    )
}
