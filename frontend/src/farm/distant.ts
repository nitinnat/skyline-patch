import { FOV, TILT } from './follow'

// How far, in world units, slimming may move a surface that only distant views draw.
export const DISTANT_ERROR = 0.006

// Whether a view `distance` from its focus, on a canvas `height` pixels tall, is far enough out that DISTANT_ERROR is
// under a quarter of a pixel even on the nearest ground it shows, along its bottom edge: what such a view draws
// slimmed, and the moment it swaps, cannot be seen.
export function distant(distance: number, height: number) {
  const half = (FOV * Math.PI) / 360
  const nearest = (distance * Math.cos(TILT) * Math.cos(half)) / Math.cos(TILT - half)
  return (2 * nearest * Math.tan(half)) / height >= 4 * DISTANT_ERROR
}
