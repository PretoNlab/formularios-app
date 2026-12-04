import { Composition } from "remotion"
import { Launch, TOTAL_FRAMES } from "./Launch"
import { FPS } from "./theme"

export function RemotionRoot() {
  return (
    <>
      <Composition id="LaunchVertical" component={Launch} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1080} height={1920} />
      <Composition id="LaunchHorizontal" component={Launch} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1920} height={1080} />
    </>
  )
}
