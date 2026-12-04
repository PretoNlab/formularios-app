import { TransitionSeries, linearTiming, springTiming } from "@remotion/transitions"
import { fade } from "@remotion/transitions/fade"
import { slide } from "@remotion/transitions/slide"
import { Hook } from "./scenes/hook"
import { Reveal } from "./scenes/reveal"
import { Builder } from "./scenes/builder"
import { BrFields } from "./scenes/br-fields"
import { Funnel } from "./scenes/funnel"
import { AiInsights } from "./scenes/ai-insights"
import { Integrations } from "./scenes/integrations"
import { Cta } from "./scenes/cta"

const T = 15 // transition length in frames

export const SCENES = [
  { id: "hook", frames: 120, Component: Hook },
  { id: "reveal", frames: 105, Component: Reveal },
  { id: "builder", frames: 180, Component: Builder },
  { id: "br-fields", frames: 175, Component: BrFields },
  { id: "funnel", frames: 150, Component: Funnel },
  { id: "ai", frames: 150, Component: AiInsights },
  { id: "integrations", frames: 130, Component: Integrations },
  { id: "cta", frames: 150, Component: Cta },
] as const

export const TOTAL_FRAMES = SCENES.reduce((sum, s) => sum + s.frames, 0) - (SCENES.length - 1) * T

export function Launch() {
  return (
    <TransitionSeries>
      {SCENES.flatMap((scene, i) => {
        const items = [
          <TransitionSeries.Sequence key={scene.id} durationInFrames={scene.frames}>
            <scene.Component />
          </TransitionSeries.Sequence>,
        ]
        if (i < SCENES.length - 1) {
          // Light ↔ dark changes fade; light → light slides up
          const next = SCENES[i + 1].id
          const useFade = i <= 1 || next === "cta"
          items.push(
            <TransitionSeries.Transition
              key={`${scene.id}-t`}
              presentation={useFade ? fade() : slide({ direction: "from-bottom" })}
              timing={useFade ? linearTiming({ durationInFrames: T }) : springTiming({ durationInFrames: T, config: { damping: 200 } })}
            />,
          )
        }
        return items
      })}
    </TransitionSeries>
  )
}
