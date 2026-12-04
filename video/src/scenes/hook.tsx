import { AbsoluteFill, interpolate, useCurrentFrame, Easing } from "remotion"
import { Background, rise, useEnter } from "../components"
import { COLORS, FONT_BODY, FONT_HEADLINE, useLayout } from "../theme"

const WORDS = ["Seu", "formulário", "ainda", "tem", "cara", "de", "improviso?"]

/** Scene 1: a dull, generic form that falls apart. */
export function Hook() {
  const frame = useCurrentFrame()
  const { u, portrait } = useLayout()
  const cardIn = useEnter(18, 16)

  // Form tilts and drops out at the end
  const fall = interpolate(frame, [92, 118], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.in(Easing.cubic),
  })
  const shake = frame > 70 && frame < 92 ? Math.sin(frame * 2.2) * 6 * u : 0

  const fieldStyle = {
    borderBottom: `${2 * u}px solid #d4d4d8`,
    padding: `${14 * u}px 0`,
    fontSize: 30 * u,
    color: "#a1a1aa",
    fontFamily: "Arial, sans-serif",
  }

  return (
    <Background>
      <AbsoluteFill
        style={{
          flexDirection: portrait ? "column" : "row",
          alignItems: "center",
          justifyContent: "center",
          gap: (portrait ? 100 : 140) * u,
          padding: `0 ${90 * u}px`,
        }}
      >
        <div
          style={{
            fontFamily: FONT_HEADLINE,
            fontWeight: 800,
            fontSize: (portrait ? 96 : 92) * u,
            lineHeight: 1.04,
            letterSpacing: -3 * u,
            maxWidth: (portrait ? 900 : 760) * u,
            textAlign: portrait ? "center" : "left",
          }}
        >
          {WORDS.map((w, i) => (
            <WordIn key={w} word={w} delay={i * 4} highlight={w === "improviso?"} />
          ))}
        </div>

        <div
          style={{
            ...rise(cardIn, 80 * u),
            width: 640 * u,
            backgroundColor: "#ffffff",
            border: `${2 * u}px solid #e4e4e7`,
            borderRadius: 8 * u,
            padding: 44 * u,
            fontFamily: "Arial, sans-serif",
            transform: `translate(${shake}px, ${fall * 900 * u + (1 - cardIn) * 80 * u}px) rotate(${fall * 18 + (frame > 70 ? -2 : 0)}deg)`,
            opacity: (1 - fall) * cardIn,
            filter: `grayscale(1)`,
            boxShadow: `0 ${10 * u}px ${30 * u}px rgba(0,0,0,0.06)`,
          }}
        >
          <div style={{ height: 14 * u, backgroundColor: "#a1a1aa", margin: `${-44 * u}px ${-44 * u}px ${36 * u}px` }} />
          <div style={{ fontSize: 40 * u, color: "#52525b", marginBottom: 30 * u }}>Formulário sem título</div>
          <div style={fieldStyle}>Nome</div>
          <div style={{ ...fieldStyle, display: "flex", justifyContent: "space-between" }}>
            <span>CPF</span>
            <span style={{ color: COLORS.red, fontFamily: FONT_BODY, fontWeight: 600 }}>
              {frame > 54 ? "123abc ✗" : ""}
            </span>
          </div>
          <div style={fieldStyle}>Telefone</div>
          <div
            style={{
              marginTop: 30 * u,
              display: "inline-block",
              backgroundColor: "#a1a1aa",
              color: "#fff",
              padding: `${12 * u}px ${28 * u}px`,
              borderRadius: 4 * u,
              fontSize: 26 * u,
            }}
          >
            Enviar
          </div>
        </div>
      </AbsoluteFill>
    </Background>
  )
}

interface WordInProps {
  word: string
  delay: number
  highlight: boolean
}

function WordIn({ word, delay, highlight }: WordInProps) {
  const { u } = useLayout()
  const p = useEnter(delay, 12)
  return (
    <span
      style={{
        display: "inline-block",
        marginRight: 22 * u,
        ...rise(p, 50 * u),
        color: highlight ? COLORS.violet : COLORS.ink,
      }}
    >
      {word}
    </span>
  )
}
