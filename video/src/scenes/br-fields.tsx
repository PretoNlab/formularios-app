import { interpolate, useCurrentFrame } from "remotion"
import { CheckCircle2 } from "lucide-react"
import { Background, Caption, Card, SceneLayout, rise, useCardWidth, useEnter } from "../components"
import { COLORS, FONT_BODY, useLayout } from "../theme"

interface MaskedField {
  label: string
  digits: string
  mask: string
  ok: string
  start: number
}

// Valid check digits on purpose — these are well-known test numbers.
const FIELDS: readonly MaskedField[] = [
  { label: "CPF", digits: "52998224725", mask: "###.###.###-##", ok: "CPF válido", start: 14 },
  { label: "CNPJ", digits: "11222333000181", mask: "##.###.###/####-##", ok: "CNPJ válido", start: 58 },
  { label: "WhatsApp", digits: "11987654321", mask: "(##) #####-####", ok: "Número formatado", start: 104 },
]

const TYPE_FRAMES = 30

function applyMask(digits: string, mask: string): string {
  let out = ""
  let d = 0
  for (const ch of mask) {
    if (d >= digits.length) break
    if (ch === "#") {
      out += digits[d]
      d += 1
    } else {
      out += ch
    }
  }
  return out
}

/** Scene 4: Brazilian fields typed with masks and validated. */
export function BrFields() {
  const { u } = useLayout()
  const width = useCardWidth()
  const card = useEnter(4)

  return (
    <Background>
      <SceneLayout
        caption={
          <Caption
            kicker="02 · Valide"
            title={
              <>
                CPF, CNPJ e WhatsApp
                <br />
                <span style={{ color: COLORS.violet }}>de verdade.</span>
              </>
            }
          />
        }
      >
        <div style={rise(card, 80 * u)}>
          <Card width={width} style={{ padding: 48 * u, display: "flex", flexDirection: "column", gap: 34 * u }}>
            {FIELDS.map((f) => (
              <FieldRow key={f.label} field={f} />
            ))}
          </Card>
        </div>
      </SceneLayout>
    </Background>
  )
}

function FieldRow({ field }: { field: MaskedField }) {
  const frame = useCurrentFrame()
  const { u } = useLayout()
  const count = Math.floor(
    interpolate(frame, [field.start, field.start + TYPE_FRAMES], [0, field.digits.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }),
  )
  const done = count === field.digits.length
  const active = frame >= field.start && !done
  const check = useEnter(field.start + TYPE_FRAMES + 2, 10)
  const caret = active && Math.floor(frame / 6) % 2 === 0

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 * u }}>
      <div style={{ fontSize: 26 * u, fontWeight: 700, color: COLORS.muted, letterSpacing: 2 * u, textTransform: "uppercase" }}>
        {field.label}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          border: `${3 * u}px solid ${done ? COLORS.green : active ? COLORS.violet : COLORS.border}`,
          backgroundColor: done ? "#f0fdf4" : COLORS.white,
          borderRadius: 20 * u,
          padding: `${22 * u}px ${28 * u}px`,
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          fontSize: 40 * u,
          fontWeight: 600,
          minHeight: 64 * u,
        }}
      >
        <span>
          {count === 0 ? <span style={{ color: "#d4d4d8" }}>{field.mask.replace(/#/g, "_")}</span> : applyMask(field.digits.slice(0, count), field.mask)}
          <span style={{ opacity: caret ? 1 : 0, color: COLORS.violet }}>|</span>
        </span>
        <span
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10 * u,
            fontFamily: "inherit",
            fontSize: 24 * u,
            fontWeight: 700,
            color: COLORS.green,
            opacity: check,
            transform: `scale(${0.6 + check * 0.4})`,
          }}
        >
          <CheckCircle2 size={34 * u} />
          <span style={{ fontFamily: FONT_BODY }}>{field.ok}</span>
        </span>
      </div>
    </div>
  )
}
