import { loadFont as loadJakarta } from "@remotion/google-fonts/PlusJakartaSans"
import { loadFont as loadInter } from "@remotion/google-fonts/Inter"
import { useVideoConfig } from "remotion"

const jakarta = loadJakarta("normal", { weights: ["600", "700", "800"], subsets: ["latin"] })
const inter = loadInter("normal", { weights: ["400", "500", "600", "700"], subsets: ["latin"] })

export const FONT_HEADLINE = jakarta.fontFamily
export const FONT_BODY = inter.fontFamily

export const COLORS = {
  ink: "#09090b",
  paper: "#fafafa",
  white: "#ffffff",
  muted: "#71717a",
  border: "#e4e4e7",
  soft: "#f4f4f5",
  violet: "#7c3aed",
  violetSoft: "#ede9fe",
  green: "#16a34a",
  greenSoft: "#dcfce7",
  red: "#dc2626",
} as const

export const FPS = 30

/** Layout helpers that adapt the same scene to 9:16 and 16:9. */
export function useLayout() {
  const { width, height } = useVideoConfig()
  const portrait = height > width
  // 1 unit == 1px at 1080 on the short side
  const u = Math.min(width, height) / 1080
  return { width, height, portrait, u }
}
