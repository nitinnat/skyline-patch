// The farm camera: north up, no turn, looking down at a fixed angle. Pure maths only; FarmScene3D owns the state.

export const TILT = 0.66
export const FOV = 35
export const NEAREST = 7
export const FARTHEST = 70

export interface Ground {
  x: number
  z: number
}

const halfAngle = (fov: number) => (fov * Math.PI) / 360

// Where the camera stands to look at `focus`: due south of it, `distance` away, TILT from straight down.
export const eyeFor = (focus: Ground, distance: number, tilt = TILT) => ({
  x: focus.x,
  y: distance * Math.cos(tilt),
  z: focus.z + distance * Math.sin(tilt),
})

// How far the view reaches from its centre across the ground (x) and into it (z), near enough for keeping it on the map.
export function reach(distance: number, fov: number, aspect: number, tilt = TILT) {
  const up = distance * Math.tan(halfAngle(fov))
  return { x: up * aspect, z: up / Math.cos(tilt) }
}

// The distance at which a box of the ground `width` by `depth` fits the view.
export function fitDistance(width: number, depth: number, fov: number, aspect: number, tilt = TILT) {
  const tan = Math.tan(halfAngle(fov))
  return Math.max(width / 2 / (tan * aspect), (depth / 2) * Math.cos(tilt) / tan)
}

export const clampDistance = (distance: number) => Math.min(FARTHEST, Math.max(NEAREST, distance))

// The view's centre moved in from the edge so the view stays on the map, or a map smaller than the view centred.
export const keepInside = (at: number, size: number, half: number) =>
  size <= half * 2 ? size / 2 : Math.min(Math.max(at, half), size - half)

// Past an edge the view follows the finger less and less, like a rubber band: never a hard stop.
export function rubberBand(at: number, low: number, high: number, give: number) {
  if (low > high) return (low + high) / 2
  const over = at < low ? at - low : at > high ? at - high : 0
  if (!over) return at
  const eased = (give * over) / (give + Math.abs(over))
  return (over < 0 ? low : high) + eased
}

// Zooming keeps the ground point under the cursor where it is: the view's centre moves towards it by the zoom ratio.
export const zoomToward = (focus: Ground, point: Ground, ratio: number): Ground => ({
  x: point.x + (focus.x - point.x) * ratio,
  z: point.z + (focus.z - point.z) * ratio,
})

// After a fling the view glides on and slows down, as a scroll does.
export function coast(focus: Ground, velocity: Ground, dt: number, friction = 4) {
  const keep = Math.exp(-friction * dt)
  const travel = (1 - keep) / friction
  return {
    focus: { x: focus.x + velocity.x * travel, z: focus.z + velocity.z * travel },
    velocity: { x: velocity.x * keep, z: velocity.z * keep },
  }
}

export const approach = (from: number, to: number, dt: number, rate: number) => to + (from - to) * Math.exp(-rate * dt)

export const shortestTurn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
