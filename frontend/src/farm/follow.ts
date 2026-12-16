// The farm camera: north up, no turn, looking down at a fixed angle. Pure maths only; FarmCamera owns the state.

export const TILT = 0.66
export const FOV = 35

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

// Where a point `y` above the ground shows on screen (ndc), for a camera looking at `focus` from `distance` away.
export function screenOf(
  { x, y = 0, z }: Ground & { y?: number },
  focus: Ground,
  distance: number,
  aspect: number,
  fov = FOV,
  tilt = TILT,
) {
  const tanV = Math.tan(halfAngle(fov))
  const eye = eyeFor(focus, distance, tilt)
  const rel = [x - eye.x, y - eye.y, z - eye.z]
  const depth = rel[1] * -Math.cos(tilt) + rel[2] * -Math.sin(tilt)
  const up = rel[1] * Math.sin(tilt) + rel[2] * -Math.cos(tilt)
  return [rel[0] / (depth * tanV * aspect), up / (depth * tanV)]
}

// The camera that shows a rectangle of ground whole, and anything standing on it up to `tall`, with perspective
// counted: near rows look wider than far ones, so it is centred on screen and the distance grown until every corner is
// inside `margin`.
export function frameGround(
  box: { left: number; right: number; top: number; bottom: number },
  aspect: number,
  tall = 0,
  margin = 0.94,
  fov = FOV,
  tilt = TILT,
) {
  const corners = [
    { x: box.left, z: box.top },
    { x: box.right, z: box.top },
    { x: box.left, z: box.bottom },
    { x: box.right, z: box.bottom },
  ].flatMap((corner) => [corner, { ...corner, y: tall }])
  return framePoints(corners, aspect, margin, fov, tilt)
}

// The same for any points, each at its own height.
export function framePoints(points: (Ground & { y?: number })[], aspect: number, margin = 0.94, fov = FOV, tilt = TILT) {
  const xs = points.map(({ x }) => x)
  const zs = points.map(({ z }) => z)
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  let focus = { x: (left + right) / 2, z: (top + bottom) / 2 }
  let distance = fitDistance(right - left, bottom - top, fov, aspect, tilt)
  for (let pass = 0; pass < 40; pass++) {
    const shown = points.map((point) => screenOf(point, focus, distance, aspect, fov, tilt))
    const worst = Math.max(...shown.flat().map(Math.abs))
    const ys = shown.map(([, y]) => y)
    const middle = (Math.max(...ys) + Math.min(...ys)) / 2
    const tanV = Math.tan(halfAngle(fov))
    focus = { x: focus.x, z: focus.z - (middle * distance * tanV) / Math.cos(tilt) / 2 }
    distance *= Math.max(0.97, Math.min(1.5, worst / margin))
    if (Math.abs(worst - margin) < 0.002 && Math.abs(middle) < 0.002) break
  }
  return { focus, distance }
}

// The gardener, head to toe, in tiles.
export const HERO_TALL = 2.2

// The closest the camera may come: a whole 2 by 2 pot and a margin still fit across the narrower side of the view,
// and the gardener stands no taller than a third of it, so his whole body shows.
export function nearestFor(aspect: number, fov = FOV, tilt = TILT) {
  const pot = fitDistance(3.2, 3.2, fov, aspect)
  const hero = HERO_TALL * (Math.sin(tilt) / ((2 / 3) * Math.tan(halfAngle(fov))) + Math.cos(tilt))
  return Math.max(pot, hero)
}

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

// The ground the screen shows from its row `top` (ndc) down, as offsets from the view's centre: the half width of that
// far (widest) row, and how far it and the near edge lie into the ground.
export function footprint(distance: number, aspect: number, top = 1, fov = FOV, tilt = TILT) {
  const tan = Math.tan(halfAngle(fov))
  const edge = (y: number) => {
    const along = (distance * Math.cos(tilt)) / (Math.cos(tilt) - y * tan * Math.sin(tilt))
    return { x: along * tan * aspect, z: distance * Math.sin(tilt) - along * (Math.sin(tilt) + y * tan * Math.cos(tilt)) }
  }
  const [far, near] = [edge(top), edge(-1)]
  return { half: far.x, far: far.z, near: near.z }
}

// The world the screen may show: the map, the woods `RIM` tiles deep all round it, and past their far edge the trees'
// crowns, which cover `SLACK` tiles beyond. A pan rests `GIVE` inside that, so its rubber band never reaches past the
// world into empty space.
export const RIM = 13
export const SLACK = 1.5
export const GIVE = 1
// Where the ground ends to the north, behind the far woods, and how many tiles before that it lies under a haze that
// thickens to the colour of the horizon.
export const HORIZON = { edge: -RIM, haze: 7 }
// How many tiles of the far woods stand in the haze under a full cloud.
const HAZED = 8

// Where the fog begins and where it is whole, as depths from the eye: well past what the view looks at in clear air,
// and under cloud near enough that the far woods fade into the haze the horizon is drawn in.
export function fogFor(fog: { near: number; far: number }, focus: Ground, distance: number, cloud: number) {
  const rim = distance + (focus.z - HORIZON.edge - HAZED) * Math.sin(TILT)
  const near = distance * 1.5
  const far = distance * 4
  fog.near = near + (Math.min(near, rim) - near) * cloud
  fog.far = far + (Math.min(far, rim + 2 * HAZED * Math.sin(TILT)) - far) * cloud
}

// The top of the tallest tree's crown: the tallest authored variant at the largest scale and stretch (treeShade.ts).
export const CANOPY = 6.2

// Where the view's centre may rest at this distance over the column `x`, so the whole screen shows the world. What lies
// past the far woods shows under the haze, so the HUD across the top of the screen, down to the row `top` (ndc), may
// cover it: every part of the world can be brought out from under the HUD. A screen deeper than the world keeps its
// near edge on it.
// Close in, the camera stands among the woods' crowns south of the view, so the view's centre stays north of the south
// edge of the ground the gardener can walk, `walked` column by column, across the middle row of the screen. For every
// tile the camera stands above the crowns it may go a tile further south and take the edge of a column a tile further
// off, and a column's edge counts a tile less for every tile beyond that, so the limit never jumps as the view pans.
export function viewLimits(
  distance: number,
  aspect: number,
  width: number,
  depth: number,
  top = 1,
  x = 0,
  walked: number[] = [],
) {
  const { half, near } = footprint(distance, aspect)
  const { far } = footprint(distance, aspect, top)
  const above = Math.max(0, distance * Math.cos(TILT) - CANOPY)
  const across = footprint(distance, aspect, 0).half + above
  const edge = walked.length
    ? Math.max(...walked.map((south, column) => south - Math.max(0, Math.abs(x - column - 0.5) - across)))
    : Infinity
  const south = Math.min(depth + RIM - GIVE - near, edge + above)
  return {
    x: [GIVE - RIM + half, width + RIM - GIVE - half] as [number, number],
    z: [Math.min(GIVE - RIM - SLACK - far, south), south] as [number, number],
  }
}

// The farthest the camera may go: the whole screen still shows the world, however the screen is shaped.
export function farthestFor(aspect: number, width: number, depth: number) {
  const { half, far, near } = footprint(1, aspect)
  return Math.min((width + 2 * (RIM - GIVE)) / (2 * half), (depth + SLACK + 2 * (RIM - GIVE)) / (near - far))
}

export const clampDistance = (distance: number, aspect: number, width: number, depth: number) =>
  Math.min(farthestFor(aspect, width, depth), Math.max(nearestFor(aspect), distance))

// A point held inside a range, or the middle of a range too small to hold anything.
export const hold = (at: number, [low, high]: [number, number]) =>
  low > high ? (low + high) / 2 : Math.min(high, Math.max(low, at))

// The view's centre moved in from the edge so the view stays on the map, or a map smaller than the view centred.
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

// After a fling the view glides on and slows down, as a scroll does. Past the edge of where it may rest, a critically
// damped spring pulls it back: one stiff enough for the speed carries it out by under `GIVE`, and it never overshoots
// on the way back.
export function settle(at: number, velocity: number, range: [number, number], dt: number, friction = 4) {
  const keep = Math.exp(-friction * dt)
  const coasted = at + (velocity * (1 - keep)) / friction
  const edge = hold(coasted, range)
  if (coasted === edge) return { at: coasted, velocity: velocity * keep }
  const over = at - hold(at, range)
  const stiffness = Math.max(15, Math.abs(velocity) / (Math.E * GIVE * 0.8))
  const decay = Math.exp(-stiffness * dt)
  const pull = velocity + stiffness * over
  return { at: edge + (over + pull * dt) * decay, velocity: (velocity - stiffness * pull * dt) * decay }
}

export const approach = (from: number, to: number, dt: number, rate: number) => to + (from - to) * Math.exp(-rate * dt)

export const shortestTurn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
