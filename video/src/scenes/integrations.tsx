import { interpolate, useCurrentFrame } from "remotion"
import { FileUp, Mail, Sheet, Webhook } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Background, Caption, LogoMark, SceneLayout, useEnter } from "../components"
import { COLORS, useLayout } from "../theme"

interface Node {
  label: string
  icon: LucideIcon
  angle: number
}

const NODES: readonly Node[] = [
  { label: "Google Sheets", icon: Sheet, angle: -135 },
  { label: "Webhooks", icon: Webhook, angle: -45 },
  { label: "E-mail", icon: Mail, angle: 45 },
  { label: "Importar Google Forms", icon: FileUp, angle: 135 },
]

/** Scene 7: hub-and-spoke integrations. */
export function Integrations() {
  const frame = useCurrentFrame()
  const { u } = useLayout()
  const hub = useEnter(4, 11)
  const size = 760 * u
  const radius = 285 * u
  const c = size / 2

  return (
    <Background>
      <SceneLayout
        caption={
          <Caption
            kicker="05 · Conecte"
            title={
              <>
                Sheets, webhooks e <span style={{ whiteSpace: "nowrap" }}>e-mail.</span>
                <br />
                <span style={{ color: COLORS.violet }}>Vem do Google Forms? Importe.</span>
              </>
            }
          />
        }
      >
        <div style={{ position: "relative", width: size, height: size }}>
          <svg width={size} height={size} style={{ position: "absolute", inset: 0 }}>
            {NODES.map((n, i) => {
              const rad = (n.angle * Math.PI) / 180
              const x = c + Math.cos(rad) * radius
              const y = c + Math.sin(rad) * radius
              const draw = interpolate(frame, [14 + i * 8, 34 + i * 8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
              const len = radius
              // travelling dot = data flowing to each integration
              const t = ((frame - 40 - i * 6) % 40) / 40
              const showDot = frame > 40 + i * 6
              return (
                <g key={n.label}>
                  <line
                    x1={c}
                    y1={c}
                    x2={x}
                    y2={y}
                    stroke={COLORS.violet}
                    strokeOpacity={0.35}
                    strokeWidth={4 * u}
                    strokeDasharray={len}
                    strokeDashoffset={len * (1 - draw)}
                  />
                  {showDot && <circle cx={c + (x - c) * t} cy={c + (y - c) * t} r={9 * u} fill={COLORS.violet} />}
                </g>
              )
            })}
          </svg>

          <div style={{ position: "absolute", left: c, top: c, transform: `translate(-50%, -50%) scale(${hub})` }}>
            <LogoMark size={150 * u} style={{ boxShadow: `0 0 0 ${18 * u}px rgba(124,58,237,0.12)` }} />
          </div>

          {NODES.map((n, i) => (
            <NodeChip key={n.label} node={n} cx={c} cy={c} radius={radius} delay={26 + i * 8} />
          ))}
        </div>
      </SceneLayout>
    </Background>
  )
}

interface NodeChipProps {
  node: Node
  cx: number
  cy: number
  radius: number
  delay: number
}

function NodeChip({ node, cx, cy, radius, delay }: NodeChipProps) {
  const { u } = useLayout()
  const p = useEnter(delay, 12)
  const rad = (node.angle * Math.PI) / 180
  const Icon = node.icon
  const labelAbove = Math.sin(rad) < 0
  return (
    <div
      style={{
        position: "absolute",
        left: cx + Math.cos(rad) * radius,
        top: cy + Math.sin(rad) * radius,
        transform: `translate(-50%, -50%) scale(${p})`,
        display: "flex",
        flexDirection: labelAbove ? "column-reverse" : "column",
        alignItems: "center",
        gap: 12 * u,
        opacity: p,
      }}
    >
      <div
        style={{
          width: 120 * u,
          height: 120 * u,
          borderRadius: 32 * u,
          backgroundColor: COLORS.white,
          border: `${2 * u}px solid ${COLORS.border}`,
          boxShadow: `0 ${20 * u}px ${40 * u}px rgba(9,9,11,0.10)`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: COLORS.ink,
        }}
      >
        <Icon size={56 * u} strokeWidth={1.8} />
      </div>
      <div style={{ fontSize: 26 * u, fontWeight: 700, whiteSpace: "nowrap" }}>{node.label}</div>
    </div>
  )
}
