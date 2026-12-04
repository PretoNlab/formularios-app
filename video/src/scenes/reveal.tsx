import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion"
import { Background, LogoMark, rise, useEnter } from "../components"
import { COLORS, FONT_BODY, FONT_HEADLINE, useLayout } from "../theme"

const WORDMARK = "formularios.ia"

/** Scene 2: brand reveal on dark. */
export function Reveal() {
  const frame = useCurrentFrame()
  const { u, portrait } = useLayout()
  const logo = useEnter(0, 10)
  const line1 = useEnter(34)
  const line2 = useEnter(42)

  const typed = Math.floor(interpolate(frame, [10, 34], [0, WORDMARK.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }))
  const caretOn = frame < 40 && Math.floor(frame / 8) % 2 === 0

  return (
    <Background dark>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 56 * u, padding: `0 ${70 * u}px` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28 * u }}>
          <LogoMark
            size={110 * u}
            inverted
            style={{ transform: `scale(${logo}) rotate(${(1 - logo) * -120}deg)` }}
          />
          <div style={{ fontFamily: FONT_BODY, fontWeight: 700, fontSize: 88 * u, letterSpacing: -2.5 * u, minWidth: 600 * u }}>
            {WORDMARK.slice(0, typed)}
            <span style={{ opacity: caretOn ? 1 : 0, color: COLORS.violet }}>|</span>
          </div>
        </div>
        <div
          style={{
            fontFamily: FONT_HEADLINE,
            fontWeight: 800,
            fontSize: (portrait ? 92 : 104) * u,
            lineHeight: 1.05,
            letterSpacing: -3 * u,
            textAlign: "center",
          }}
        >
          <div style={rise(line1, 40 * u)}>Formulários profissionais,</div>
          <div style={{ ...rise(line2, 40 * u), color: "#a78bfa" }}>do jeito brasileiro.</div>
        </div>
      </AbsoluteFill>
    </Background>
  )
}
