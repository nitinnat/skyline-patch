import type { FarmOut, FarmPot, Yard } from '../api/types'
import { freeForDecoration, placeable, type Point } from './grid'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export const TAP_SLOP = 6
export const TAP_MS = 350
export const HOLD_MS = 300

export const isTap = (dx: number, dy: number, ms: number) => Math.hypot(dx, dy) < TAP_SLOP && ms < TAP_MS

const within = ({ x, y, w, h }: Rect, at: Point) => at.x >= x && at.x < x + w && at.y >= y && at.y < y + h

export const yardAt = ({ layout }: Pick<FarmOut, 'layout'>, tile: Point) => layout.yards.find((yard) => within(yard, tile))

export const cellIn = (yard: Yard, tile: Point): Point => ({
  x: Math.max(0, Math.min(yard.w - 1, tile.x - yard.x)),
  y: Math.max(0, Math.min(yard.h - 1, tile.y - yard.y)),
})

export const potRect = (yard: Yard, pot: FarmPot): Rect => ({
  x: pot.tile_x - yard.x,
  y: pot.tile_y - yard.y,
  w: pot.w,
  h: pot.h,
})

export const yardPots = (farm: FarmOut, yard: Yard) =>
  farm.pots.filter((pot) => within(yard, { x: pot.tile_x, y: pot.tile_y }))

export function rectFrom(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 }
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

// The open ground as one yard over the whole map, so a pot there moves like any other: it stands at its own farm tile.
export const groundYard = ({ layout }: Pick<FarmOut, 'layout'>): Yard => ({
  area_id: 0,
  name: 'Garden',
  kind: 'ground',
  x: 0,
  y: 0,
  w: layout.width,
  h: layout.height,
})

// Pots fit in the cells of the yard that no other pot takes and, given the `ground` he can reach, that lie on it. On
// the open ground the cells are free grass, as for a decoration.
export function fitsYard(
  farm: FarmOut,
  yard: Yard,
  rect: Rect,
  ignore: number | null = null,
  ground: Set<string> | null = null,
) {
  const inside = rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= yard.w && rect.y + rect.h <= yard.h
  const cells = Array.from({ length: rect.w * rect.h }, (_, i) => ({
    x: yard.x + rect.x + (i % rect.w),
    y: yard.y + rect.y + Math.floor(i / rect.w),
  }))
  const others = { ...farm, pots: farm.pots.filter(({ id }) => id !== ignore) }
  return (
    inside &&
    (!ground || cells.every(({ x, y }) => ground.has(`${x},${y}`))) &&
    (yard.kind === 'ground'
      ? cells.every((cell) => freeForDecoration(others, cell))
      : yardPots(others, yard).every((pot) => !overlaps(rect, potRect(yard, pot))))
  )
}

// Where a plant can go at once: a free square of a yard, or free grass he is not standing on, on ground he can reach.
export function plantable(farm: FarmOut, hero: Point, at: Point, ground: Set<string> | null) {
  const yard = yardAt(farm, at)
  return yard ? fitsYard(farm, yard, { ...cellIn(yard, at), w: 1, h: 1 }, null, ground) : placeable(farm, hero, at, null, 0, ground)
}

export const snapMove = (start: Rect, dx: number, dz: number): Rect => ({
  ...start,
  x: start.x + Math.round(dx),
  y: start.y + Math.round(dz),
})

export interface Spring {
  value: number
  velocity: number
}

export function springStep({ value, velocity }: Spring, target: number, dt: number, response = 0.32, damping = 0.86) {
  const stiffness = ((2 * Math.PI) / response) ** 2
  const friction = (4 * Math.PI * damping) / response
  const next = velocity + (-stiffness * (value - target) - friction * velocity) * dt
  return { value: value + next * dt, velocity: next }
}

// The spring stepped in small slices, so a long frame or a hard throw can never make it blow up.
export function springFor(spring: Spring, target: number, dt: number) {
  let next = spring
  for (let left = dt; left > 1e-6; left -= 1 / 120) next = springStep(next, target, Math.min(left, 1 / 120))
  return next
}

export const MAX_THROW = 12

export const throwOf = (distance: number, seconds: number) =>
  Math.max(-MAX_THROW, Math.min(MAX_THROW, distance / Math.max(seconds, 1 / 60)))

// Where the farm says a pot stands: the middle of its footprint, in farm units.
export const homeOf = (pot: FarmPot): [number, number] => [pot.tile_x + pot.w / 2, pot.tile_y + pot.h / 2]

// A view inset that arrives while a pot or a selection is held waits until release, so the camera never moves under
// the pointer. Returns what to apply now (if anything) and what stays waiting.
export function gateInset<T>(holding: boolean, waiting: T | null, incoming: T | null) {
  const latest = incoming ?? waiting
  return holding ? { apply: null, waiting: latest } : { apply: latest, waiting: null }
}

// Why a dropped pot cannot stay: part of it is off the yard, or it lands on another pot.
export function refusal(farm: FarmOut, yard: Yard, rect: Rect, potId: number): 'outside' | 'occupied' | null {
  const inside = rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= yard.w && rect.y + rect.h <= yard.h
  if (!inside) return 'outside'
  return fitsYard(farm, yard, rect, potId) ? null : 'occupied'
}

// The paved ring round a yard: yard-floor tiles that are not inside any yard's own cells.
export function ringTiles(farm: FarmOut): Point[] {
  const tiles: Point[] = []
  farm.layout.rows.forEach((row, y) =>
    [...row].forEach((kind, x) => {
      if (kind === 'y' && !yardAt(farm, { x, y })) tiles.push({ x, y })
    }),
  )
  return tiles
}

// The cells of every yard that a new plant could take.
const taken = (farm: FarmOut, tile: Point) =>
  farm.pots.some(({ tiles }) => tiles.some(([x, y]) => x === tile.x && y === tile.y))

export const freeCells = (farm: FarmOut): Point[] =>
  farm.layout.yards.flatMap((yard) =>
    Array.from({ length: yard.w * yard.h }, (_, i) => ({ x: yard.x + (i % yard.w), y: yard.y + Math.floor(i / yard.w) })),
  ).filter((tile) => !taken(farm, tile))

