import type { Direction, Interaction, Point } from '../farm/grid'
import type { Ground } from '../farm/heroWalker'

export type InteriorKey = 'cottage' | 'shed' | 'shop' | 'greenhouse'
export type Side = 'north' | 'south' | 'east' | 'west'

// A rectangle of floor tiles with its own walls. Tiles are the farm's: one unit square, the gardener's step. A glass
// room's walls stop at a knee wall, the glass above them being its building's own.
export interface Room {
  key: string
  name: string
  x: number
  y: number
  w: number
  h: number
  floor: 'boards' | 'tiles' | 'bricks'
  lining?: 'boards' | 'glass'
  plaster: number
  panel: number
}

// A hole in one wall of a room, `at` tiles along it from its north or west end. A door leads outside, an arch into
// the room beside, and a window only lets the light in.
export interface Opening {
  kind: 'door' | 'arch' | 'window'
  room: string
  side: Side
  at: number
  width: number
}

// Floor kept clear for something still to come, such as the stairs up to the loft.
export interface Reserved {
  for: 'stairs'
  x: number
  y: number
  w: number
  h: number
}

// A building's inside: north is up the screen as on the farm, and the front door is in a south wall. A `whole` one is
// framed whole on every screen, never panned across, for a room whose every wall holds something to tap.
export interface InteriorPlan {
  key: InteriorKey
  name: string
  wall: number
  rooms: Room[]
  openings: Opening[]
  reserved: Reserved[]
  whole?: boolean
}

// A panel the gardener opens by walking up to something inside: the shed's workbench, the shop's counter or one of
// its displays, a greenhouse bench and the tray on it, the cottage's larder, almanac, sketchbook or seed tin, or the
// shed's flower press.
export type Opens = Extract<
  Interaction,
  { kind: 'shed' | 'shop' | 'greenhouse' | 'larder' | 'almanac' | 'sketchbook' | 'seedTin' | 'press' }
>
export type InteriorInteraction = { kind: 'leave' } | Opens

// Where to stand to use something, the floor tiles that thing stands on (a tap on them walks to the station), and the
// panel it opens. `stand` is where on the floor he stands at `at`, when not its middle.
export interface Station {
  at: Point
  by: Point[]
  opens: Opens
  stand?: { x: number; z: number }
}

export const key = ({ x, y }: Point) => `${x},${y}`
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
const STEPS: Record<Direction, Point> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }
const moved = (at: Point, direction: Direction) => ({ x: at.x + STEPS[direction].x, y: at.y + STEPS[direction].y })
const inside = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }, at: Point) =>
  at.x >= x && at.x < x + w && at.y >= y && at.y < y + h

export const roomAt = (plan: InteriorPlan, at: Point) => plan.rooms.find((room) => inside(room, at))

export const roomOf = (plan: InteriorPlan, name: string) => {
  const room = plan.rooms.find(({ key }) => key === name)
  if (!room) throw new Error(`The plan ${plan.key} has no room ${name}.`)
  return room
}

export function extent(plan: InteriorPlan) {
  return {
    width: Math.max(...plan.rooms.map(({ x, w }) => x + w)),
    depth: Math.max(...plan.rooms.map(({ y, h }) => y + h)),
  }
}

export const tilesOf = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }): Point[] =>
  Array.from({ length: w * h }, (_, i) => ({ x: x + (i % w), y: y + Math.floor(i / w) }))

export const floorTiles = (plan: InteriorPlan) => plan.rooms.flatMap(tilesOf)

// The pairs of tiles an opening joins: each tile along it inside its room, and the tile through the wall.
export function gaps(plan: InteriorPlan, { room: name, side, at, width }: Opening): [Point, Point][] {
  const room = roomOf(plan, name)
  return Array.from({ length: width }, (_, i) => {
    if (side === 'north') return [{ x: room.x + at + i, y: room.y }, { x: room.x + at + i, y: room.y - 1 }]
    if (side === 'south') return [{ x: room.x + at + i, y: room.y + room.h - 1 }, { x: room.x + at + i, y: room.y + room.h }]
    if (side === 'west') return [{ x: room.x, y: room.y + at + i }, { x: room.x - 1, y: room.y + at + i }]
    return [{ x: room.x + room.w - 1, y: room.y + at + i }, { x: room.x + room.w, y: room.y + at + i }]
  })
}

// Where the gardener comes in: the tile inside the front door, facing in, and the doorstep outside it, which takes
// him back out.
export function entrance(plan: InteriorPlan) {
  const door = plan.openings.find(({ kind }) => kind === 'door')
  if (!door) throw new Error(`The plan ${plan.key} has no front door.`)
  const [[within, out]] = gaps(plan, door)
  return { inside: within, outside: out, facing: 'up' as Direction }
}

export const passages = (plan: InteriorPlan) =>
  plan.openings.filter(({ kind }) => kind !== 'window').flatMap((opening) => gaps(plan, opening))

const joined = (plan: InteriorPlan, a: Point, b: Point) => {
  const room = roomAt(plan, a)
  return (room !== undefined && room === roomAt(plan, b)) || passages(plan).some(([p, q]) => (same(p, a) && same(q, b)) || (same(p, b) && same(q, a)))
}

// Floor tiles that furniture and indoor pots may stand on: in a room, out of every doorway and arch and their first
// step in, off the reserved floor and not already `taken`.
export function freeFloor(plan: InteriorPlan, taken: Set<string> = new Set()) {
  const kept = new Set([...passages(plan).flat(), ...plan.reserved.flatMap(tilesOf)].map(key))
  return floorTiles(plan).filter((at) => !kept.has(key(at)) && !taken.has(key(at)))
}

const step = (plan: InteriorPlan, blocked: Set<string>, from: Point, to: Point) =>
  (roomAt(plan, to) !== undefined || same(to, entrance(plan).outside)) && !blocked.has(key(to)) && joined(plan, from, to)

// Every floor tile the gardener can walk to from `from`.
export function reachable(plan: InteriorPlan, blocked: Set<string>, from: Point) {
  const seen = new Set([key(from)])
  const queue = [from]
  for (const at of queue)
    for (const direction of ['up', 'left', 'right', 'down'] as const) {
      const next = moved(at, direction)
      if (seen.has(key(next)) || roomAt(plan, next) === undefined || !step(plan, blocked, at, next)) continue
      seen.add(key(next))
      queue.push(next)
    }
  return seen
}

export function interiorPath(plan: InteriorPlan, blocked: Set<string>, from: Point, to: Point): Point[] | null {
  const cameFrom = new Map<string, Point>()
  const queue = [from]
  for (const at of queue) {
    if (same(at, to)) {
      const path: Point[] = []
      for (let back = at; !same(back, from); back = cameFrom.get(key(back)) ?? from) path.push(back)
      return path.reverse()
    }
    for (const direction of ['up', 'left', 'right', 'down'] as const) {
      const next = moved(at, direction)
      if (same(next, from) || cameFrom.has(key(next)) || !step(plan, blocked, at, next)) continue
      cameFrom.set(key(next), at)
      queue.push(next)
    }
  }
  return null
}

// A tap's destination: the station for a tap on what it is for, the floor tile tapped, or the open floor nearest it,
// or the doorstep for a tap on the doorway.
export function tapTarget(plan: InteriorPlan, blocked: Set<string>, tap: Point, stations: Station[] = []): Point | null {
  const { outside } = entrance(plan)
  if (same(tap, outside)) return outside
  const station = stations.find(({ by }) => by.some((at) => same(at, tap)))
  if (station) return station.at
  const open = floorTiles(plan).filter((at) => !blocked.has(key(at)))
  const distance = (at: Point) => Math.hypot(at.x - tap.x, at.y - tap.y)
  const nearest = open.reduce<Point | null>((best, at) => (best && distance(best) <= distance(at) ? best : at), null)
  return nearest && distance(nearest) <= 1.5 ? nearest : null
}

// How far he keeps from a wall beside his tile, so his head clears the plaster.
export const WALL_CLEAR = 0.3

// Where he stands on a floor tile: its centre, moved off every wall beside it.
export function standOn(plan: InteriorPlan, at: Point) {
  const off = (direction: Direction) => (roomAt(plan, at) && !joined(plan, at, moved(at, direction)) ? WALL_CLEAR : 0)
  return { x: at.x + 0.5 + off('left') - off('right'), z: at.y + 0.5 + off('up') - off('down') }
}

export function interiorGround(plan: InteriorPlan, blocked: Set<string>, stations: Station[] = []): Ground<InteriorInteraction> {
  const { outside } = entrance(plan)
  const opens = (at: Point): InteriorInteraction | null =>
    same(at, outside) ? { kind: 'leave' } : (stations.find((station) => same(station.at, at))?.opens ?? null)
  return {
    path: (from, to) => interiorPath(plan, blocked, from, to),
    arrival(at, held, route) {
      const ahead = held && moved(at, held)
      const next = ahead ? (step(plan, blocked, at, ahead) ? ahead : null) : (route.at(0) ?? null)
      return { next, interaction: next ? null : opens(at) }
    },
    surface: () => 'path',
    spot: (at) => stations.find((station) => same(station.at, at))?.stand ?? standOn(plan, at),
    door: (at) => (same(at, outside) ? { bell: false } : null),
  }
}
