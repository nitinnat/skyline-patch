import type { Ground } from './follow'

export interface Placed {
  focus: Ground
  distance: number
}

export interface Tour {
  stops: Placed[]
  seconds: number
}

const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

const spline = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)

// An authored camera move: one smooth path through every stop's focus and distance, starting and ending at rest.
export function tourAt({ stops, seconds }: Tour, elapsed: number): Placed {
  const last = stops.length - 1
  const along = smoother(Math.min(1, Math.max(0, elapsed / seconds))) * last
  const at = Math.min(Math.floor(along), Math.max(last - 1, 0))
  const t = along - at
  const stop = (index: number) => stops[Math.min(last, Math.max(0, index))]
  const [a, b, c, d] = [stop(at - 1), stop(at), stop(at + 1), stop(at + 2)]
  return {
    focus: { x: spline(a.focus.x, b.focus.x, c.focus.x, d.focus.x, t), z: spline(a.focus.z, b.focus.z, c.focus.z, d.focus.z, t) },
    distance: spline(a.distance, b.distance, c.distance, d.distance, t),
  }
}

export const tourEnd = ({ stops }: Tour) => stops[stops.length - 1]
