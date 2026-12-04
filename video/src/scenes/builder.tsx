import { interpolate, interpolateColors, useCurrentFrame } from "remotion"
import { AlignLeft, AtSign, ChevronDown, GripVertical, Phone } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Background, Caption, Card, SceneLayout, rise, useCardWidth, useEnter } from "../components"
import { COLORS, FONT_HEADLINE, useLayout } from "../theme"

interface Question {
  label: string
  icon: LucideIcon
}

const QUESTIONS: readonly Question[] = [
  { label: "Nome completo", icon: AlignLeft },
  { label: "E-mail", icon: AtSign },
  { label: "WhatsApp", icon: Phone },
  { label: "Como você conheceu?", icon: ChevronDown },
]

const SWATCHES = ["#7c3aed", "#059669", "#ea580c"] as const
const SWATCHES_SOFT = ["rgba(124,58,237,0.12)", "rgba(5,150,105,0.12)", "rgba(234,88,12,0.12)"] as const
const COLOR_STOPS = [0, 110, 125, 145, 160]

/** Scene 3: questions drop in, brand color switches. */
export function Builder() {
  const frame = useCurrentFrame()
  const { u } = useLayout()
  const width = useCardWidth()
  const card = useEnter(6)

  // Theme color cycles violet → green → orange
  const accent = interpolateColors(frame, COLOR_STOPS, [SWATCHES[0], SWATCHES[0], SWATCHES[1], SWATCHES[1], SWATCHES[2]])
  const accentSoft = interpolateColors(frame, COLOR_STOPS, [SWATCHES_SOFT[0], SWATCHES_SOFT[0], SWATCHES_SOFT[1], SWATCHES_SOFT[1], SWATCHES_SOFT[2]])
  const kit = useEnter(90)
  const activeSwatch = frame < 118 ? 0 : frame < 152 ? 1 : 2

  return (
    <Background>
      <SceneLayout
        caption={
          <Caption
            kicker="01 · Crie"
            title={
              <>
                Com a sua marca.
                <br />
                Em minutos.
              </>
            }
          />
        }
      >
        <div style={{ ...rise(card, 80 * u), display: "flex", flexDirection: "column", gap: 24 * u, alignItems: "center" }}>
          <Card width={width}>
            <div style={{ height: 18 * u, backgroundColor: accent }} />
            <div style={{ padding: `${40 * u}px ${44 * u}px ${44 * u}px` }}>
              <div style={{ fontFamily: FONT_HEADLINE, fontWeight: 800, fontSize: 44 * u, letterSpacing: -1 * u }}>
                Inscrição · Workshop 2027
              </div>
              <div style={{ color: COLORS.muted, fontSize: 26 * u, marginTop: 8 * u, marginBottom: 30 * u }}>
                Leva menos de 1 minuto.
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 16 * u }}>
                {QUESTIONS.map((q, i) => (
                  <QuestionRow key={q.label} question={q} delay={22 + i * 12} accent={accent} accentSoft={accentSoft} />
                ))}
              </div>
              <div
                style={{
                  marginTop: 30 * u,
                  display: "inline-block",
                  backgroundColor: accent,
                  color: COLORS.white,
                  fontWeight: 700,
                  fontSize: 28 * u,
                  padding: `${18 * u}px ${40 * u}px`,
                  borderRadius: 999,
                  opacity: interpolate(frame, [70, 82], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
                }}
              >
                Quero participar →
              </div>
            </div>
          </Card>

          <div
            style={{
              ...rise(kit, 30 * u),
              display: "flex",
              alignItems: "center",
              gap: 18 * u,
              backgroundColor: COLORS.white,
              border: `${2 * u}px solid ${COLORS.border}`,
              borderRadius: 999,
              padding: `${14 * u}px ${26 * u}px`,
              fontSize: 24 * u,
              fontWeight: 600,
              color: COLORS.muted,
            }}
          >
            Brand Kit
            {SWATCHES.map((c, i) => (
              <div
                key={c}
                style={{
                  width: 40 * u,
                  height: 40 * u,
                  borderRadius: 999,
                  backgroundColor: c,
                  outline: activeSwatch === i ? `${4 * u}px solid ${COLORS.ink}` : "none",
                  outlineOffset: 4 * u,
                }}
              />
            ))}
          </div>
        </div>
      </SceneLayout>
    </Background>
  )
}

interface QuestionRowProps {
  question: Question
  delay: number
  accent: string
  accentSoft: string
}

function QuestionRow({ question, delay, accent, accentSoft }: QuestionRowProps) {
  const { u } = useLayout()
  const p = useEnter(delay, 13)
  const Icon = question.icon
  return (
    <div
      style={{
        opacity: p,
        transform: `translateX(${(1 - p) * 120 * u}px)`,
        display: "flex",
        alignItems: "center",
        gap: 18 * u,
        border: `${2 * u}px solid ${COLORS.border}`,
        borderRadius: 18 * u,
        padding: `${20 * u}px ${22 * u}px`,
        fontSize: 28 * u,
        fontWeight: 600,
      }}
    >
      <GripVertical size={28 * u} color="#d4d4d8" />
      <div
        style={{
          width: 48 * u,
          height: 48 * u,
          borderRadius: 12 * u,
          backgroundColor: accentSoft,
          color: accent,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon size={26 * u} />
      </div>
      {question.label}
    </div>
  )
}
