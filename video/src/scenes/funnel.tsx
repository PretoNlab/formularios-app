import { interpolate, useCurrentFrame, Easing } from "remotion"
import { Background, Caption, Card, SceneLayout, rise, useCardWidth, useEnter } from "../components"
import { COLORS, FONT_HEADLINE, useLayout } from "../theme"

const ROWS = [
  { label: "1. Nome", pct: 100 },
  { label: "2. E-mail", pct: 92 },
  { label: "3. WhatsApp", pct: 87 },
  { label: "4. Orçamento", pct: 61 },
  { label: "5. Detalhes", pct: 58 },
] as const

function useCount(target: number, from: number, to: number): number {
  const frame = useCurrentFrame()
  return Math.round(
    interpolate(frame, [from, to], [0, target], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    }),
  )
}

/** Scene 5: responses counter + drop-off funnel. */
export function Funnel() {
  const { u } = useLayout()
  const width = useCardWidth()
  const card = useEnter(4)
  const total = useCount(1284, 10, 70)
  const partial = useCount(214, 30, 90)
  const chip = useEnter(96, 11)

  return (
    <Background>
      <SceneLayout
        caption={
          <Caption
            kicker="03 · Acompanhe"
            title={
              <>
                Cada resposta conta.
                <br />
                <span style={{ color: COLORS.violet }}>Até as incompletas.</span>
              </>
            }
          />
        }
      >
        <div style={rise(card, 80 * u)}>
          <Card width={width} style={{ padding: 48 * u }}>
            <div style={{ display: "flex", gap: 24 * u, marginBottom: 40 * u }}>
              <Stat label="Respostas" value={total.toLocaleString("pt-BR")} />
              <Stat label="Parciais salvas" value={partial.toLocaleString("pt-BR")} highlight />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 22 * u }}>
              {ROWS.map((r, i) => (
                <Bar key={r.label} label={r.label} pct={r.pct} delay={20 + i * 7} warn={r.label.startsWith("4")} />
              ))}
            </div>
            <div
              style={{
                ...rise(chip, 20 * u),
                marginTop: 34 * u,
                backgroundColor: "#fff7ed",
                color: "#c2410c",
                borderRadius: 16 * u,
                padding: `${16 * u}px ${22 * u}px`,
                fontSize: 26 * u,
                fontWeight: 600,
              }}
            >
              ⚠ 26% desistem em “Orçamento”
            </div>
          </Card>
        </div>
      </SceneLayout>
    </Background>
  )
}

function Stat({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  const { u } = useLayout()
  return (
    <div
      style={{
        flex: 1,
        borderRadius: 20 * u,
        backgroundColor: highlight ? COLORS.violetSoft : COLORS.soft,
        padding: `${22 * u}px ${26 * u}px`,
      }}
    >
      <div style={{ fontSize: 22 * u, fontWeight: 700, color: highlight ? COLORS.violet : COLORS.muted, textTransform: "uppercase", letterSpacing: 2 * u }}>
        {label}
      </div>
      <div style={{ fontFamily: FONT_HEADLINE, fontWeight: 800, fontSize: 64 * u, fontVariantNumeric: "tabular-nums" }}>{value}</div>
    </div>
  )
}

function Bar({ label, pct, delay, warn }: { label: string; pct: number; delay: number; warn: boolean }) {
  const frame = useCurrentFrame()
  const { u } = useLayout()
  const w = interpolate(frame, [delay, delay + 30], [0, pct], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  })
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26 * u, fontWeight: 600, marginBottom: 8 * u }}>
        <span>{label}</span>
        <span style={{ color: COLORS.muted, fontVariantNumeric: "tabular-nums" }}>{Math.round(w)}%</span>
      </div>
      <div style={{ height: 18 * u, borderRadius: 999, backgroundColor: COLORS.soft, overflow: "hidden" }}>
        <div style={{ width: `${w}%`, height: "100%", borderRadius: 999, backgroundColor: warn ? "#f97316" : COLORS.violet }} />
      </div>
    </div>
  )
}
