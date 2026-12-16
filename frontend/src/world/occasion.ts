import * as THREE from 'three'
import { ofDate, showersSeen, sunLongitude } from '../calendar/sky'

// What the sky holds on a day: how golden its evening is, whole on a solstice and gone a day either side, and the
// zenithal hourly rate of the meteor shower peaking that night, or 0.
export interface Occasion {
  golden: number
  meteors: number
}

export const NO_OCCASION: Occasion = { golden: 0, meteors: 0 }

// The sun runs about a degree along the ecliptic a day, so a shower peaks on the nights within this many degrees of
// its peak, 18 hours either side.
const PEAK_NIGHT = 0.75
const SOLSTICES = [90, 270]

const apart = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180)

export function occasionAt(latitude: number, at: Date): Occasion {
  const longitude = sunLongitude(at.getTime())
  const solstice = Math.min(...SOLSTICES.map((turn) => apart(longitude, turn)))
  const shower = showersSeen(latitude).find(({ peak }) => apart(longitude, ofDate(peak, at)) <= PEAK_NIGHT)
  return { golden: 1 - THREE.MathUtils.smoothstep(solstice, 0.6, 1.2), meteors: shower?.zhr ?? 0 }
}
