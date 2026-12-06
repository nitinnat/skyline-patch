import type { Furniture, FarmOut, Piece } from '../api/types'
import type { Point } from '../farm/grid'
import { footprint, turned } from '../farm/turns'
import {
  entrance,
  extent,
  floorTiles,
  freeFloor,
  type InteriorKey,
  type InteriorPlan,
  key,
  type Opening,
  passages,
  reachable,
  type Room,
  roomOf,
  type Side,
  tilesOf,
} from './plan'

// Where a piece stands: its north-west tile and its quarter turns clockwise from facing south (1 faces west), as
// decorations turn (`farm/turns.ts`). A wall piece's
// tile is the floor in front of the wall it hangs on, and its turns faces it away from that wall.
export interface Spot {
  x: number
  y: number
  turns: number
}

export interface Placed {
  id: number
  piece: Piece
  at: Spot
}

// A stretch of wall a fixture covers, `from` and `to` along it in plan units, where nothing more may hang.
export interface Hung {
  room: string
  side: Side
  from: number
  to: number
}

// The floor furniture and rugs may use, and the free stretches of wall and the windows a picture or curtains may hang
// at. The backend checks every placement against its copy of this grid (`app/farm/interiors.json`).
export interface Grid {
  floor: Set<string>
  walls: Spot[]
  windows: Spot[]
}

// How far a piece hung on each wall is turned, clockwise from facing south: on the east wall it faces west.
export const TURN_OF_WALL: Record<Side, number> = { north: 0, east: 1, south: 2, west: 3 }
const WALL_OF_TURN: Side[] = ['north', 'east', 'south', 'west']
// How far past a window's opening its frame runs.
const FRAME = 0.1

export const isHung = (piece: Piece) => piece.spot === 'wall' || piece.spot === 'window'

const along = (side: Side) => (side === 'north' || side === 'south' ? 'x' : 'y')
const startOf = (room: Room, side: Side) => (along(side) === 'x' ? room.x : room.y)
const lengthOf = (room: Room, side: Side) => (along(side) === 'x' ? room.w : room.h)

// The tile along a room's side `i` tiles from its north or west end.
function tileOn(room: Room, side: Side, i: number): Point {
  if (side === 'north') return { x: room.x + i, y: room.y }
  if (side === 'south') return { x: room.x + i, y: room.y + room.h - 1 }
  if (side === 'west') return { x: room.x, y: room.y + i }
  return { x: room.x + room.w - 1, y: room.y + i }
}

// The front walls are drawn cut low, so nothing hangs on them.
const low = (plan: InteriorPlan, room: Room, side: Side) => side === 'south' && room.y + room.h === extent(plan).depth

const windowSpan = (room: Room, opening: Opening) => {
  const start = startOf(room, opening.side) + opening.at
  return { from: start - FRAME, to: start + opening.width + FRAME }
}

export function wallSlots(plan: InteriorPlan, hung: Hung[]): Spot[] {
  const kept = new Set([...passages(plan).flat(), ...plan.reserved.flatMap(tilesOf)].map(key))
  return plan.rooms.flatMap((room) =>
    (['north', 'west', 'east', 'south'] as const)
      .filter((side) => !low(plan, room, side))
      .flatMap((side) => {
        const covered = [
          ...plan.openings
            .filter((opening) => opening.kind === 'window' && opening.room === room.key && opening.side === side)
            .map((opening) => windowSpan(room, opening)),
          ...hung.filter((span) => span.room === room.key && span.side === side),
        ]
        return Array.from({ length: lengthOf(room, side) }, (_, i) => tileOn(room, side, i))
          .filter((at) => !kept.has(key(at)))
          .filter((at) => {
            const u = along(side) === 'x' ? at.x : at.y
            return !covered.some(({ from, to }) => u < to && u + 1 > from)
          })
          .map((at) => ({ ...at, turns: TURN_OF_WALL[side] }))
      }),
  )
}

export function windowSlots(plan: InteriorPlan): (Spot & { opening: Opening })[] {
  return plan.openings
    .filter((opening) => opening.kind === 'window' && !low(plan, roomOf(plan, opening.room), opening.side))
    .map((opening) => {
      const room = roomOf(plan, opening.room)
      const middle = Math.floor(opening.at + opening.width / 2)
      return { ...tileOn(room, opening.side, middle), turns: TURN_OF_WALL[opening.side], opening }
    })
}

export const gridOf = (plan: InteriorPlan, blocked: Point[], hung: Hung[]): Grid => ({
  floor: new Set(freeFloor(plan, new Set(blocked.map(key))).map(key)),
  walls: wallSlots(plan, hung),
  windows: windowSlots(plan).map(({ x, y, turns }) => ({ x, y, turns })),
})

// The grid as the backend keeps it: a row of floor a line, `.` where furniture may stand.
export function gridFile(plan: InteriorPlan, grid: Grid) {
  const { width, depth } = extent(plan)
  const slot = ({ x, y, turns }: Spot) => [x, y, WALL_OF_TURN[turns]]
  return {
    floor: Array.from({ length: depth }, (_, y) =>
      Array.from({ length: width }, (_, x) => (grid.floor.has(`${x},${y}`) ? '.' : '#')).join(''),
    ),
    walls: grid.walls.map(slot),
    windows: grid.windows.map(slot),
  }
}

export const tilesUnder = (piece: Piece, { x, y, turns }: Spot) => footprint(piece, { x, y }, turns)

const usedBy = (piece: Piece, at: Spot) => (isHung(piece) ? [`${at.x},${at.y},${at.turns}`] : tilesUnder(piece, at).map(key))

const sameSpot = (a: Spot, b: Spot) => a.x === b.x && a.y === b.y && a.turns === b.turns

export function fits(grid: Grid, piece: Piece, at: Spot, others: Placed[]) {
  const used = new Set(others.filter((other) => other.piece.spot === piece.spot).flatMap((other) => usedBy(other.piece, other.at)))
  if (piece.spot === 'wall' || piece.spot === 'window')
    return (piece.spot === 'wall' ? grid.walls : grid.windows).some((slot) => sameSpot(slot, at)) && !used.has(usedBy(piece, at)[0])
  return tilesUnder(piece, at).every((tile) => grid.floor.has(key(tile)) && !used.has(key(tile)))
}

// The floor a piece of furniture leaves walkable: rugs lie flat and pictures hang, so only floor pieces block it.
export const furnitureBlocks = (placed: Placed[]) =>
  placed.filter(({ piece }) => piece.spot === 'floor').flatMap(({ piece, at }) => tilesUnder(piece, at))

// Every spot the piece may go, turned `turns` if it stands on the floor: free, off the gardener's tile, and leaving every
// floor tile still reachable from the front door.
export function spotsFor(plan: InteriorPlan, grid: Grid, piece: Piece, turns: number, others: Placed[], blocked: Set<string>, hero: Point) {
  if (isHung(piece)) return (piece.spot === 'wall' ? grid.walls : grid.windows).filter((slot) => fits(grid, piece, slot, others))
  const start = entrance(plan).inside
  return [...grid.floor]
    .map((tile) => {
      const [x, y] = tile.split(',').map(Number)
      return { x, y, turns }
    })
    .filter((at) => fits(grid, piece, at, others))
    .filter((at) => {
      if (piece.spot === 'rug') return true
      const under = tilesUnder(piece, at).map(key)
      if (under.includes(key(hero))) return false
      const walls = new Set([...blocked, ...under])
      const open = reachable(plan, walls, start)
      return floorTiles(plan).every((tile) => walls.has(key(tile)) || open.has(key(tile)))
    })
}

// Where on the floor a spot sits: the middle of its tiles, or for a wall piece the wall it hangs on.
export function centreOf(piece: Piece, { x, y, turns }: Spot) {
  if (!isHung(piece)) {
    const { w, h } = turned(piece, turns)
    return { x: x + w / 2, y: y + h / 2 }
  }
  const back = [{ x: 0, y: -0.4 }, { x: 0.4, y: 0 }, { x: 0, y: 0.4 }, { x: -0.4, y: 0 }][turns]
  return { x: x + 0.5 + back.x, y: y + 0.5 + back.y }
}

export function nearestSpot(piece: Piece, spots: Spot[], to: { x: number; y: number }) {
  const distance = (spot: Spot) => {
    const centre = centreOf(piece, spot)
    return Math.hypot(centre.x - to.x, centre.y - to.y)
  }
  return spots.reduce<Spot | null>((best, spot) => (best && distance(best) <= distance(spot) ? best : spot), null)
}

export function placedIn(farm: FarmOut, interior: InteriorKey): Placed[] {
  return farm.furniture.flatMap((furniture: Furniture) => {
    const piece = farm.pieces.find(({ key: name }) => name === furniture.item_key)
    if (!piece || furniture.interior !== interior || furniture.x === null || furniture.y === null) return []
    return [{ id: furniture.id, piece, at: { x: furniture.x, y: furniture.y, turns: furniture.turns } }]
  })
}

export const windowOf = (plan: InteriorPlan, at: Spot) => windowSlots(plan).find((slot) => sameSpot(slot, at))?.opening
