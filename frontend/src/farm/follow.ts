// The farm camera: north up, no turn, looking down at a fixed angle. Pure maths only; FarmScene3D owns the state.

export const TILT = 0.66
export const FOV = 35
export const NEAREST = 7
export const FARTHEST = 140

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

// Where a point of the ground shows on screen (ndc), for a camera looking at `focus` from `distance` away.
export function screenOf(point: Ground, focus: Ground, distance: number, aspect: number, fov = FOV, tilt = TILT) {
  const tanV = Math.tan(halfAngle(fov))
  const eye = eyeFor(focus, distance, tilt)
  const rel = [point.x - eye.x, -eye.y, point.z - eye.z]
  const depth = rel[1] * -Math.cos(tilt) + rel[2] * -Math.sin(tilt)
  const up = rel[1] * Math.sin(tilt) + rel[2] * -Math.cos(tilt)
  return [rel[0] / (depth * tanV * aspect), up / (depth * tanV)]
}

// The camera that shows a rectangle of ground whole, with perspective counted: near rows look wider than far ones,
// so the rectangle is centred on screen and the distance grown until every corner is inside `margin`.
export function frameGround(
  box: { left: number; right: number; top: number; bottom: number },
  aspect: number,
  margin = 0.94,
  fov = FOV,
) {
  const corners = [
    { x: box.left, z: box.top },
    { x: box.right, z: box.top },
    { x: box.left, z: box.bottom },
    { x: box.right, z: box.bottom },
  ]
  let focus = { x: (box.left + box.right) / 2, z: (box.top + box.bottom) / 2 }
  let distance = fitDistance(box.right - box.left, box.bottom - box.top, fov, aspect)
  for (let pass = 0; pass < 40; pass++) {
    const shown = corners.map((corner) => screenOf(corner, focus, distance, aspect, fov))
    const worst = Math.max(...shown.flat().map(Math.abs))
    const ys = shown.map(([, y]) => y)
    const middle = (Math.max(...ys) + Math.min(...ys)) / 2
    const tanV = Math.tan(halfAngle(fov))
    focus = { x: focus.x, z: focus.z - (middle * distance * tanV) / Math.cos(TILT) / 2 }
    distance *= Math.max(0.97, Math.min(1.5, worst / margin))
    if (Math.abs(worst - margin) < 0.002 && Math.abs(middle) < 0.002) break
  }
  return { focus, distance }
}

export const MEDIUM = 15

// The closest the camera may come: a whole 2 by 2 pot and a margin still fit across the narrower side of the view.
export const nearestFor = (aspect: number, fov = FOV) => Math.max(NEAREST, fitDistance(3.2, 3.2, fov, aspect))

export const clampDistance = (distance: number, aspect = 1) =>
  Math.min(FARTHEST, Math.max(nearestFor(aspect), distance))

// The point of the ground under a spot on screen (ndc, -1 to 1 each way) for a camera looking at `focus` from
// `distance` away. Moving the focus moves every such point by the same amount, which is what makes a pan 1:1.
export function groundAt(focus: Ground, distance: number, aspect: number, ndc: [number, number], fov = FOV, tilt = TILT) {
  const tanV = Math.tan(halfAngle(fov))
  const eye = eyeFor(focus, distance, tilt)
  const forward = [0, -Math.cos(tilt), -Math.sin(tilt)]
  const up = [0, Math.sin(tilt), -Math.cos(tilt)]
  const direction = [0, 1, 2].map(
    (axis) => forward[axis] + ndc[1] * tanV * up[axis] + (axis === 0 ? ndc[0] * tanV * aspect : 0),
  )
  if (direction[1] >= 0) return null
  const t = -eye.y / direction[1]
  return { x: eye.x + t * direction[0], z: eye.z + t * direction[2] }
}

// Where the view's centre may go so the screen never shows the void past the map: the top edge of the screen stays
// within the border trees (their crowns cover `SLACK` tiles past the map's far edge), and the bottom edge above the
// map's near end. A view wider than the map may sit anywhere that keeps the map across its middle; a view deeper
// than the map keeps its top edge on the trees first.
export const SLACK = 1.5

export function viewLimits(distance: number, aspect: number, width: number, depth: number, fov = FOV) {
  const origin = { x: 0, z: 0 }
  const top = groundAt(origin, distance, aspect, [0, 1], fov)
  const corner = groundAt(origin, distance, aspect, [1, 1], fov)
  const bottom = groundAt(origin, distance, aspect, [0, -1], fov)
  if (!top || !corner || !bottom) return { x: [width / 2, width / 2], z: [depth / 2, depth / 2] }
  const half = corner.x
  const x: [number, number] = half * 2 >= width ? [width - half, half] : [half, width - half]
  const low = -top.z - SLACK
  const high = depth - bottom.z + SLACK
  const z: [number, number] = low > high ? [low, low] : [low, high]
  return { x, z }
}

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
