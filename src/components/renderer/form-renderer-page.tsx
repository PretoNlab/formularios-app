"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { FormRenderer } from "@/components/renderer/form-renderer"
import type { Form } from "@/lib/types/form"
import type { AnswerValue } from "@/lib/db/schema"
import type { RewardResult, SubmitOutcome } from "@/lib/rewards/coupon"

function isRewardResult(value: unknown): value is RewardResult {
  if (typeof value !== "object" || value === null || !("status" in value)) return false
  const { status } = value
  if (status === "already_claimed" || status === "sold_out") return true
  return status === "issued" && "code" in value && typeof value.code === "string"
}

interface FormRendererPageProps {
  form: Form
  isPreview?: boolean
  showBranding?: boolean
}

type ClientMeta = {
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  referrer?: string
  deviceType?: "desktop" | "mobile" | "tablet"
}

function getDeviceType(): "desktop" | "mobile" | "tablet" {
  const w = window.screen.width
  if (w < 768) return "mobile"
  if (w < 1024) return "tablet"
  return "desktop"
}

export function FormRendererPage({ form, isPreview, showBranding }: FormRendererPageProps) {
  const searchParams = useSearchParams()
  const clientMetaRef = useRef<ClientMeta>({})
  const responseIdRef = useRef<string | null>(null)
  const [offlineQueued, setOfflineQueued] = useState(false)
  const [honeypot, setHoneypot] = useState("")

  // Capture UTM params and device type once on mount
  useEffect(() => {
    clientMetaRef.current = {
      utmSource: searchParams.get("utm_source") ?? undefined,
      utmMedium: searchParams.get("utm_medium") ?? undefined,
      utmCampaign: searchParams.get("utm_campaign") ?? undefined,
      referrer: document.referrer || undefined,
      deviceType: getDeviceType(),
    }
  }, [searchParams])

  // Start a partial response session when the form loads (if enabled)
  useEffect(() => {
    if (isPreview || !form.settings.allowPartialResponses) return
    fetch("/api/responses/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ formId: form.id, clientMeta: clientMetaRef.current }),
    })
      .then((r) => r.json())
      .then((data: { responseId?: string }) => {
        if (data.responseId) responseIdRef.current = data.responseId
      })
      .catch(() => { })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Register Service Worker and cache this page on the very first visit.
  // The SW can't intercept the initial navigation (it wasn't active yet), so after
  // it takes control we re-fetch the current URL — the SW intercepts it and caches
  // the HTML. This makes the form available offline even on first load.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return

    navigator.serviceWorker
      .register("/sw.js", { scope: "/f/" })
      .catch(() => { })

    function cacheSelf() {
      fetch(window.location.href).catch(() => { })
    }

    if (navigator.serviceWorker.controller) {
      // SW already in control (e.g. page refresh) — cache immediately
      cacheSelf()
    } else {
      // First install — wait for SW to claim this page, then cache
      navigator.serviceWorker.addEventListener("controllerchange", cacheSelf, { once: true })
    }
  }, [])

  // Fallback for browsers without Background Sync (Safari, Firefox)
  // When the device comes back online, tell the SW to flush its queue
  useEffect(() => {
    function handleOnline() {
      if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage("flush-queue")
      }
    }
    window.addEventListener("online", handleOnline)
    return () => window.removeEventListener("online", handleOnline)
  }, [])

  const handleProgress = useCallback((questionId: string, value: AnswerValue) => {
    if (isPreview || !responseIdRef.current) return
    fetch("/api/responses/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ responseId: responseIdRef.current, questionId, value }),
    }).catch(() => { })
  }, [isPreview])

  async function handleSubmit(answers: Record<string, AnswerValue>): Promise<SubmitOutcome> {
    if (isPreview) return { preview: true }

    const response = await fetch("/api/responses/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        formId: form.id,
        answers,
        clientMeta: clientMetaRef.current,
        responseId: responseIdRef.current ?? undefined,
        honeypot: honeypot || undefined,
      }),
    })

    if (response.status === 202) {
      // Offline — SW queued the response
      setOfflineQueued(true)
      return { offline: true }
    }

    const data: unknown = await response.json().catch(() => null)

    if (!response.ok) {
      const message =
        typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
          ? data.error
          : "Erro ao enviar resposta."
      throw new Error(message)
    }

    const reward = typeof data === "object" && data !== null && "reward" in data ? data.reward : undefined
    return isRewardResult(reward) ? { reward } : {}
  }

  // Helper to parse prefilled initial state from URL parameters (e.g. from Brevo emails)
  const initialState = useMemo(() => {
    const initialAnswers: Record<string, AnswerValue> = {}
    const questions = [...form.questions].sort((a, b) => a.order - b.order)
    let firstPrefilledIndex = -1

    questions.forEach((q, idx) => {
      const paramVal =
        searchParams.get(`q_${q.id}`) ??
        searchParams.get(`prefill_${q.id}`) ??
        searchParams.get(q.id)

      if (paramVal !== null && paramVal !== undefined && paramVal !== "") {
        if (firstPrefilledIndex === -1) {
          firstPrefilledIndex = idx
        }
        if (
          q.type === "nps" ||
          q.type === "rating" ||
          q.type === "scale" ||
          q.type === "number" ||
          q.type === "opinion_scale"
        ) {
          const num = Number(paramVal)
          initialAnswers[q.id] = isNaN(num) ? paramVal : num
        } else {
          initialAnswers[q.id] = paramVal
        }
      }
    })

    if (Object.keys(initialAnswers).length === 0) {
      return undefined
    }

    let startIndex = 0
    if (firstPrefilledIndex !== -1) {
      const welcomeIdx = questions.findIndex((q) => q.type === "welcome")
      if (firstPrefilledIndex === 0 || (welcomeIdx === 0 && firstPrefilledIndex === 1)) {
        startIndex = firstPrefilledIndex + 1
        if (startIndex >= questions.length) {
          startIndex = questions.length - 1
        }
      }
    }

    return {
      answers: initialAnswers,
      currentQuestionIndex: startIndex,
    }
  }, [form.questions, searchParams])

  return (
    <>
      {/* Invisible honeypot for bot detection */}
      <div
        style={{
          position: "absolute",
          left: "-9999px",
          top: "-9999px",
          width: "1px",
          height: "1px",
          overflow: "hidden",
          opacity: 0,
          pointerEvents: "none",
        }}
        aria-hidden="true"
      >
        <label htmlFor="_form_hp_lead">Não preencha este campo</label>
        <input
          id="_form_hp_lead"
          type="text"
          name="_form_hp_lead"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />
      </div>

      <FormRenderer
        form={form}
        onSubmit={handleSubmit}
        onProgress={handleProgress}
        initialState={initialState}
        pendingSync={offlineQueued}
        showBranding={showBranding}
      />
    </>
  )
}

