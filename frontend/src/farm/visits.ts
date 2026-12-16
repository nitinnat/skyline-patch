import type { CareAction, FarmPot, QuestKind } from '../api/types'
import type { Answered } from './bridge'
import type { Point } from './grid'
import { ACTION_SECONDS, type Action } from '../world/heroAnim'

// A morning round's stop walks him to a pot and stands him beside it, facing it, to be asked its quests there. A
// gather walks him to a pot in flower to crouch and cut a bunch.
export type QuestVisit = { potId: number; kind: QuestKind; care: CareAction }
export type Visit = QuestVisit | { potId: number; kind: 'stop' } | { potId: number; kind: 'gather' }
export type VisitState<V extends Visit = Visit> = { visit: V; phase: 'walking' } | { visit: V; phase: 'acting'; elapsed: number }

const STOP_SECONDS = 0.3

export const actionFor = (kind: Visit['kind']): Action | null =>
  kind === 'stop' ? null : kind === 'water' ? 'water' : kind === 'gather' ? 'pet' : 'wave'

const lasts = (kind: Visit['kind']) => {
  const action = actionFor(kind)
  return action ? ACTION_SECONDS[action] : STOP_SECONDS
}

// The splash lands while the can is tipped; a cloche goes on or comes off, or a stop arrives, as the hero finishes.
export const effectAt = (kind: Visit['kind']) => lasts(kind) * (kind === 'water' ? 0.4 : 1)

export const heldShelter = (kind: Visit['kind']): boolean | null =>
  kind === 'protect' ? false : kind === 'bring_out' ? true : null

export function act<V extends Visit>(
  state: VisitState<V> & { phase: 'acting' },
  dt: number,
): { state: VisitState<V> | null; land: boolean } {
  const at = effectAt(state.visit.kind)
  const elapsed = state.elapsed + dt
  const land = state.elapsed < at && elapsed >= at
  return { state: elapsed >= lasts(state.visit.kind) ? null : { ...state, elapsed }, land }
}

// The visits left once an answer is undone: only its own care at its pots goes; a round's stops and gathers stay.
export const withdrawn = (visits: Visit[], { potIds, care }: Answered) =>
  visits.filter((visit) => !('care' in visit) || visit.care !== care || !potIds.includes(visit.potId))

// The pot tile next to him, if any: he acts only from beside the pot, not wherever a route lost to a refetch left him.
export function touching(tile: Point, pot: Pick<FarmPot, 'tiles'>): Point | undefined {
  const near = pot.tiles.find(([x, y]) => Math.abs(x - tile.x) + Math.abs(y - tile.y) === 1)
  return near && { x: near[0], y: near[1] }
}

// A round of visits in walking order: the pot with the shortest route first, then the nearest to where it left him,
// the lower pot id winning a tie so a round always walks the same way.
export function nearestFirst(
  potIds: number[],
  from: Point,
  routeTo: (from: Point, potId: number) => Point[] | null,
): number[] {
  const order: number[] = []
  let left = [...potIds].sort((a, b) => a - b)
  let at = from
  while (left.length) {
    const next = left
      .flatMap((potId) => {
        const route = routeTo(at, potId)
        return route ? [{ potId, route }] : []
      })
      .reduce<{ potId: number; route: Point[] } | null>(
        (best, option) => (best && best.route.length <= option.route.length ? best : option),
        null,
      )
    if (!next) return [...order, ...left]
    order.push(next.potId)
    left = left.filter((potId) => potId !== next.potId)
    at = next.route.at(-1) ?? at
  }
  return order
}

// Where he stands to tend a pot from his tile, and which way he faces. The camera looks north, so in front of the pot
// he steps up beside its nearer edge, clear of it and level with its front, when the next tile is free (a little
// aside when it is not), and beside it he steps a little towards the camera: the pot shows next to him, never behind
// him. Straight in front he takes the `prefer` side (1 east, -1 west) when it is free, so a sheet open on one side of
// the screen leaves him in sight. Facing is the walker's turn: 0 looks south.
export function stance(
  tile: Point,
  pot: Pick<FarmPot, 'tile_x' | 'tile_y' | 'w' | 'h'>,
  free: (at: Point) => boolean,
  prefer: 1 | -1 = 1,
) {
  const centre = { x: pot.tile_x + pot.w / 2, z: pot.tile_y + pot.h / 2 }
  const at = { x: tile.x + 0.5, z: tile.y + 0.5 }
  if (tile.y >= pot.tile_y + pot.h) {
    const open = (side: number) => free({ x: tile.x + side, y: tile.y })
    const side = Math.sign(at.x - centre.x) || (open(prefer) ? prefer : -prefer)
    const edge = side > 0 ? pot.tile_x + pot.w : pot.tile_x
    if (open(side)) {
      at.x = edge + side * 0.45
      at.z = pot.tile_y + pot.h + 0.15
    } else at.x += side * Math.min(0.25, Math.abs(edge + side * 0.2 - at.x))
  } else if (tile.y >= pot.tile_y) at.z += free({ x: tile.x, y: tile.y + 1 }) ? 0.35 : 0.15
  return { at, face: Math.atan2(centre.x - at.x, centre.z - at.z) }
}
