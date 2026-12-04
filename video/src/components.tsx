import type { CSSProperties, ReactNode } from "react"
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion"
import { Sparkles } from "lucide-react"
import { COLORS, FONT_BODY, FONT_HEADLINE, useLayout } from "./theme"

/** Spring 0→1 starting at `delay` frames. */
export function useEnter(delay = 0, damping = 14): number {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  return spring({ frame: frame - delay, fps, config: { damping, mass: 0.7 } })
}

export function rise(progress: number, distance: number): CSSProperties {
  return {
    opacity: interpolate(progress, [0, 1], [0, 1], { extrapolateRight: "clamp" }),
    transform: `translateY(${(1 - progress) * distance}px)`,
  }
}

interface BackgroundProps {
  dark?: boolean
  children: ReactNode
}

export function Background({ dark = false, children }: BackgroundProps) {
  const frame = useCurrentFrame()
  const { u } = useLayout()
  const line = dark ? "rgba(255,255,255,0.05)" : "rgba(9,9,11,0.045)"
  const size = 64 * u
  const drift = (frame * 0.4 * u) % size
  return (
    <AbsoluteFill
      style={{
        backgroundColor: dark ? COLORS.ink : COLORS.paper,
        backgroundImage: `linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px)`,
        backgroundSize: `${size}px ${size}px`,
        backgroundPosition: `${drift}px ${drift}px`,
        fontFamily: FONT_BODY,
        color: dark ? COLORS.white : COLORS.ink,
      }}
    >
      <AbsoluteFill
        style={{
          background: dark
            ? "radial-gradient(ellipse at 50% 40%, rgba(124,58,237,0.35), transparent 60%)"
            : "radial-gradient(ellipse at 70% 20%, rgba(124,58,237,0.10), transparent 55%)",
        }}
      />
      {children}
    </AbsoluteFill>
  )
}

interface LogoMarkProps {
  size: number
  inverted?: boolean
  style?: CSSProperties
}

export function LogoMark({ size, inverted = false, style }: LogoMarkProps) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.22,
        backgroundColor: inverted ? COLORS.white : COLORS.ink,
        color: inverted ? COLORS.ink : COLORS.white,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      <Sparkles size={size * 0.6} strokeWidth={2.4} />
    </div>
  )
}

interface CaptionProps {
  kicker: string
  title: ReactNode
  delay?: number
}

/** Step label + headline. Positioned by SceneLayout. */
export function Caption({ kicker, title, delay = 0 }: CaptionProps) {
  const { u, portrait } = useLayout()
  const k = useEnter(delay)
  const t = useEnter(delay + 5)
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 * u, textAlign: portrait ? "center" : "left" }}>
      <div
        style={{
          ...rise(k, 20 * u),
          alignSelf: portrait ? "center" : "flex-start",
          fontFamily: FONT_BODY,
          fontWeight: 700,
          fontSize: 26 * u,
          letterSpacing: 4 * u,
          textTransform: "uppercase",
          color: COLORS.violet,
          backgroundColor: COLORS.violetSoft,
          padding: `${10 * u}px ${22 * u}px`,
          borderRadius: 999,
        }}
      >
        {kicker}
      </div>
      <div
        style={{
          ...rise(t, 40 * u),
          fontFamily: FONT_HEADLINE,
          fontWeight: 800,
          fontSize: (portrait ? 78 : 76) * u,
          lineHeight: 1.05,
          letterSpacing: -2 * u,
        }}
      >
        {title}
      </div>
    </div>
  )
}

interface SceneLayoutProps {
  caption: ReactNode
  children: ReactNode
}

/** Portrait: caption on top, mock below. Landscape: caption left, mock right. */
export function SceneLayout({ caption, children }: SceneLayoutProps) {
  const { u, portrait } = useLayout()
  if (portrait) {
    return (
      <AbsoluteFill
        style={{
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 90 * u,
          padding: `${0}px ${70 * u}px`,
        }}
      >
        <div style={{ width: "100%" }}>{caption}</div>
        <div style={{ width: "100%", display: "flex", justifyContent: "center" }}>{children}</div>
      </AbsoluteFill>
    )
  }
  return (
    <AbsoluteFill
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 110 * u,
        padding: `0 ${130 * u}px`,
      }}
    >
      <div style={{ flex: "0 0 42%" }}>{caption}</div>
      <div style={{ flex: "1 1 0", display: "flex", justifyContent: "center" }}>{children}</div>
    </AbsoluteFill>
  )
}

interface CardProps {
  width: number
  children: ReactNode
  style?: CSSProperties
}

export function Card({ width, children, style }: CardProps) {
  const { u } = useLayout()
  return (
    <div
      style={{
        width,
        backgroundColor: COLORS.white,
        borderRadius: 32 * u,
        border: `${2 * u}px solid ${COLORS.border}`,
        boxShadow: `0 ${40 * u}px ${90 * u}px rgba(9,9,11,0.12), 0 ${6 * u}px ${16 * u}px rgba(9,9,11,0.06)`,
        overflow: "hidden",
        ...style,
      }}
    >
      {children}
    </div>
  )
}

/** Width for the main mock card in each orientation. */
export function useCardWidth(): number {
  const { u, portrait } = useLayout()
  return (portrait ? 900 : 860) * u
}
