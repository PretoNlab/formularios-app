import { interpolate, useCurrentFrame } from "remotion"
import { Sparkles } from "lucide-react"
import { Background, Caption, Card, SceneLayout, rise, useCardWidth, useEnter } from "../components"
import { COLORS, FONT_HEADLINE, useLayout } from "../theme"

const INSIGHT =
  "A maioria chegou pelo Instagram e quer turmas à noite. Quem desiste para no campo “Orçamento” — vale deixá-lo opcional."

const TAGS = ["Instagram 68%", "Turma noturna", "Preço"] as const

/** Scene 6: AI insight card typing out. */
export function AiInsights() {
  const frame = useCurrentFrame()
  const { u } = useLayout()
  const width = useCardWidth()
  const card = useEnter(4)
  const chars = Math.floor(interpolate(frame, [26, 100], [0, INSIGHT.length], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }))
  const thinking = frame < 26
  const pulse = 0.4 + 0.6 * Math.abs(Math.sin(frame / 5))

  return (
    <Background>
      <SceneLayout
        caption={
          <Caption
            kicker="04 · Entenda"
            title={
              <>
                Insights com IA,
                <br />
                <span style={{ color: COLORS.violet }}>em português.</span>
              </>
            }
          />
        }
      >
        <div style={rise(card, 80 * u)}>
          <Card width={width} style={{ padding: 48 * u }}>
            <div style={{ display: "flex", alignItems: "center", gap: 18 * u, marginBottom: 30 * u }}>
              <div
                style={{
                  width: 64 * u,
                  height: 64 * u,
                  borderRadius: 18 * u,
                  background: `linear-gradient(135deg, ${COLORS.violet}, #a855f7)`,
                  color: COLORS.white,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transform: `rotate(${frame * 1.5}deg)`,
                }}
              >
                <Sparkles size={36 * u} />
              </div>
              <div>
                <div style={{ fontFamily: FONT_HEADLINE, fontWeight: 800, fontSize: 36 * u }}>Análise da IA</div>
                <div style={{ fontSize: 22 * u, color: COLORS.muted }}>1.284 respostas lidas</div>
              </div>
            </div>
            <div style={{ fontSize: 38 * u, lineHeight: 1.4, fontWeight: 500, minHeight: 4 * 38 * 1.4 * u }}>
              {thinking ? (
                <span style={{ color: COLORS.muted, opacity: pulse }}>Lendo respostas…</span>
              ) : (
                <>
                  {INSIGHT.slice(0, chars)}
                  {chars < INSIGHT.length && <span style={{ color: COLORS.violet }}>▍</span>}
                </>
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 14 * u, marginTop: 30 * u }}>
              {TAGS.map((t, i) => (
                <Tag key={t} label={t} delay={104 + i * 6} />
              ))}
            </div>
          </Card>
        </div>
      </SceneLayout>
    </Background>
  )
}

function Tag({ label, delay }: { label: string; delay: number }) {
  const { u } = useLayout()
  const p = useEnter(delay, 11)
  return (
    <div
      style={{
        opacity: p,
        transform: `scale(${0.7 + 0.3 * p})`,
        backgroundColor: COLORS.violetSoft,
        color: COLORS.violet,
        fontWeight: 700,
        fontSize: 24 * u,
        padding: `${10 * u}px ${20 * u}px`,
        borderRadius: 999,
      }}
    >
      {label}
    </div>
  )
}
