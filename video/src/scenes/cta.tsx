import { AbsoluteFill, useCurrentFrame } from "remotion"
import { ArrowRight, CreditCard, Globe, ShieldCheck } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Background, LogoMark, rise, useEnter } from "../components"
import { COLORS, FONT_BODY, FONT_HEADLINE, useLayout } from "../theme"

const CHIPS: readonly { label: string; icon: LucideIcon }[] = [
  { label: "Dados no Brasil", icon: Globe },
  { label: "LGPD por padrão", icon: ShieldCheck },
  { label: "Sem cartão de crédito", icon: CreditCard },
]

/** Scene 8: closing call to action. */
export function Cta() {
  const frame = useCurrentFrame()
  const { u, portrait } = useLayout()
  const logo = useEnter(0, 12)
  const title = useEnter(8)
  const url = useEnter(22, 11)
  const glow = 0.5 + 0.5 * Math.sin(frame / 8)

  return (
    <Background dark>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 56 * u, padding: `0 ${70 * u}px` }}>
        <div style={{ ...rise(logo, 30 * u), display: "flex", alignItems: "center", gap: 22 * u }}>
          <LogoMark size={84 * u} inverted />
          <span style={{ fontFamily: FONT_BODY, fontWeight: 700, fontSize: 60 * u, letterSpacing: -1.8 * u }}>formularios.ia</span>
        </div>

        <div
          style={{
            ...rise(title, 50 * u),
            fontFamily: FONT_HEADLINE,
            fontWeight: 800,
            fontSize: (portrait ? 130 : 140) * u,
            lineHeight: 1,
            letterSpacing: -4 * u,
            textAlign: "center",
          }}
        >
          Grátis pra
          <br />
          <span style={{ color: "#a78bfa" }}>começar.</span>
        </div>

        <div
          style={{
            ...rise(url, 30 * u),
            display: "flex",
            alignItems: "center",
            gap: 20 * u,
            backgroundColor: COLORS.white,
            color: COLORS.ink,
            fontWeight: 800,
            fontSize: 48 * u,
            padding: `${26 * u}px ${48 * u}px`,
            borderRadius: 999,
            boxShadow: `0 0 ${60 + glow * 60}px rgba(167,139,250,${0.35 + glow * 0.3})`,
          }}
        >
          formularios.ia.br
          <ArrowRight size={44 * u} strokeWidth={2.6} />
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 18 * u, maxWidth: (portrait ? 1000 : 1700) * u }}>
          {CHIPS.map((c, i) => (
            <Chip key={c.label} label={c.label} icon={c.icon} delay={36 + i * 6} />
          ))}
        </div>
      </AbsoluteFill>
    </Background>
  )
}

function Chip({ label, icon: Icon, delay }: { label: string; icon: LucideIcon; delay: number }) {
  const { u } = useLayout()
  const p = useEnter(delay, 12)
  return (
    <div
      style={{
        ...rise(p, 20 * u),
        display: "flex",
        alignItems: "center",
        gap: 12 * u,
        border: `${2 * u}px solid rgba(255,255,255,0.18)`,
        borderRadius: 999,
        padding: `${14 * u}px ${24 * u}px`,
        fontSize: 28 * u,
        fontWeight: 600,
        color: "rgba(255,255,255,0.85)",
      }}
    >
      <Icon size={30 * u} color="#a78bfa" />
      {label}
    </div>
  )
}
