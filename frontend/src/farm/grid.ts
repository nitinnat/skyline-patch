import type { CatalogueItem, Decoration, FarmOut } from '../api/types'

export type Point = { x: number; y: number }
export type Direction = 'up' | 'left' | 'right' | 'down'
export type Interaction = { kind: 'plant'; potId: number } | { kind: 'shop' } | { kind: 'shed' }
export type Owned = { decoration: Decoration; item: CatalogueItem }

export const TILE = 16
const WALKABLE = 'gpy'
const MIN_ZOOM = 2
const TILES_ACROSS = 12

const STEPS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
}
export const DIRECTIONS: Direction[] = ['up', 'left', 'right', 'down']

const key = ({ x, y }: Point) => `${x},${y}`
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
const tileAt = ({ layout }: FarmOut, { x, y }: Point): string | undefined => layout.rows[y]?.[x]
const open = (farm: FarmOut, blocked: Set<string>, at: Point) =>
  tileAt(farm, at) !== undefined && !blocked.has(key(at))
const moved = ({ x, y }: Point, direction: Direction): Point => ({
  x: x + STEPS[direction].x,
  y: y + STEPS[direction].y,
})
const neighbours = (at: Point) => DIRECTIONS.map((direction) => moved(at, direction))

export const pointOf = ([x, y]: [number, number]): Point => ({ x, y })

export const owned = (farm: FarmOut): Owned[] =>
  farm.decorations.flatMap((decoration) => {
    const item = farm.catalogue.find(({ key }) => key === decoration.item_key)
    return item ? [{ decoration, item }] : []
  })

export function blockedTiles(farm: FarmOut): Set<string> {
  const blocked = new Set(farm.pots.map((pot) => key({ x: pot.tile_x, y: pot.tile_y })))
  farm.layout.rows.forEach((row, y) =>
    [...row].forEach((tile, x) => {
      if (!WALKABLE.includes(tile)) blocked.add(key({ x, y }))
    }),
  )
  for (const { decoration, item } of owned(farm))
    if (!item.walkable && decoration.x !== null && decoration.y !== null)
      blocked.add(key({ x: decoration.x, y: decoration.y }))
  return blocked
}

export function findPath(farm: FarmOut, blocked: Set<string>, from: Point, to: Point): Point[] | null {
  const seen = new Set([key(from)])
  const queue: { at: Point; path: Point[] }[] = [{ at: from, path: [] }]
  for (const { at, path } of queue) {
    if (same(at, to)) return path
    for (const next of neighbours(at)) {
      if (seen.has(key(next)) || !open(farm, blocked, next)) continue
      seen.add(key(next))
      queue.push({ at: next, path: [...path, next] })
    }
  }
  return null
}

export function tapRoute(farm: FarmOut, blocked: Set<string>, from: Point, tap: Point): Point[] | null {
  if (open(farm, blocked, tap)) return findPath(farm, blocked, from, tap)
  return (
    neighbours(tap)
      .flatMap((beside) => {
        const path = open(farm, blocked, beside) && findPath(farm, blocked, from, beside)
        return path ? [path] : []
      })
      .sort((a, b) => a.length - b.length)
      .at(0) ?? null
  )
}

export function stepFrom(farm: FarmOut, blocked: Set<string>, from: Point, direction: Direction): Point | null {
  const next = moved(from, direction)
  return open(farm, blocked, next) ? next : null
}

export const directionTo = (from: Point, to: Point): Direction =>
  to.y < from.y ? 'up' : to.y > from.y ? 'down' : to.x < from.x ? 'left' : 'right'

export const trapped = (farm: FarmOut, blocked: Set<string>, at: Point) =>
  findPath(farm, blocked, at, pointOf(farm.layout.spawn)) === null

export function interactionAt(farm: FarmOut, at: Point): Interaction | null {
  if (same(at, pointOf(farm.layout.shop.door))) return { kind: 'shop' }
  if (same(at, pointOf(farm.layout.shed.door))) return { kind: 'shed' }
  for (const beside of neighbours(at)) {
    const pot = farm.pots.find((candidate) => same(beside, { x: candidate.tile_x, y: candidate.tile_y }))
    if (pot) return { kind: 'plant', potId: pot.id }
  }
  return null
}

export const freeForDecoration = (farm: FarmOut, at: Point) =>
  tileAt(farm, at) === 'g' && !farm.decorations.some(({ x, y }) => x === at.x && y === at.y)

export const placeable = (farm: FarmOut, hero: Point, at: Point) => freeForDecoration(farm, at) && !same(at, hero)

export const zoomFor = (width: number, height: number) =>
  Math.max(MIN_ZOOM, Math.floor(Math.min(width, height) / (TILES_ACROSS * TILE)))

// One axis of the camera scroll. Phaser zooms about the middle of the view, so the scroll is not the view's left edge:
// this centres the hero, keeps the view inside the map (a smaller map is centred) and puts every tile on a whole
// screen pixel, which the unpadded sprite sheet needs.
export function scrollFor(centre: number, view: number, map: number, zoom: number) {
  const shown = view / zoom
  const edge = map < shown ? (map - shown) / 2 : Math.min(Math.max(centre - shown / 2, 0), map - shown)
  return Math.round(edge * zoom) / zoom - (view / 2) * (1 - 1 / zoom)
}
