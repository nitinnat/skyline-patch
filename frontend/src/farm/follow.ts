import type { Direction } from './grid'

export const ZOOMS = [7, 10, 14, 20, 28]
export const START_ZOOM = 1

const TURNS: Direction[] = ['up', 'left', 'down', 'right']

// How many tiles fit across the narrower side of the view: fewer on a small screen, so the hero stays a good size.
export const tilesAcross = (zoom: number, narrowPixels: number) =>
  ZOOMS[zoom] * Math.min(1, Math.max(0.7, narrowPixels / 800))

// The distance at which `across` tiles fill the narrower side of the view.
export function distanceFor(across: number, fov: number, aspect: number) {
  const vertical = (fov * Math.PI) / 360
  const horizontal = Math.atan(Math.tan(vertical) * aspect)
  return across / 2 / Math.tan(Math.min(vertical, horizontal))
}

// The camera's angle from straight down: lower over the hero's shoulder close up, steeper when zoomed out.
export const tiltFor = (zoom: number) => 0.95 - (0.25 * zoom) / (ZOOMS.length - 1)

// Where the camera stands to look at `target` from above and behind, `turn` radians round from the south.
export function eyeFor(target: { x: number; y: number; z: number }, turn: number, distance: number, tilt: number) {
  return {
    x: target.x + distance * Math.sin(tilt) * Math.sin(turn),
    y: target.y + distance * Math.cos(tilt),
    z: target.z + distance * Math.sin(tilt) * Math.cos(turn),
  }
}

// How far the view reaches from its centre along the map's x and z, at the distance of what it looks at.
export function reach(distance: number, fov: number, aspect: number, turn: number) {
  const up = distance * Math.tan((fov * Math.PI) / 360)
  const side = up * aspect
  const along = Math.abs(Math.cos(turn))
  const across = Math.abs(Math.sin(turn))
  return { x: along * side + across * up, z: across * side + along * up }
}

// Moves the view's centre in from the edge so the view stays on the map, or centres a map smaller than the view.
export const keepInside = (at: number, size: number, half: number) =>
  size <= half * 2 ? size / 2 : Math.min(Math.max(at, half), size - half)

// An arrow key means a direction on screen; this is the map direction it points to once the view has been turned.
export function mapDirection(key: Direction, turn: number): Direction {
  const quarters = Math.round(turn / (Math.PI / 2))
  return TURNS[(((TURNS.indexOf(key) + quarters) % 4) + 4) % 4]
}

export const approach = (from: number, to: number, dt: number, rate: number) => to + (from - to) * Math.exp(-rate * dt)

export const shortestTurn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
