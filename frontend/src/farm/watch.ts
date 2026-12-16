import type { FarmOut } from '../api/types'
import type { Creature } from '../world/flock'
import { MEET } from '../world/flock'
import { actOf, type SketchAct, sketchable } from '../world/sketches'
import { VISITORS } from '../world/visitors'
import { findPath, type Point, reachable } from './grid'

// How long a visitor holds still before he has it down on paper, in seconds.
export const RING_S = 1.6
// He sits outside where it would take fright and no more than this far off, in tiles.
const FARTHEST = 3.5
// How many tiles farther he will walk to sit in front of a visitor rather than behind it.
const BEHIND = 4

export type WatchState =
  | { kind: 'idle' }
  | { kind: 'going'; slot: number; visitor: number }
  | { kind: 'watching'; slot: number; visitor: number; still: number }

export type WatchStep = { kind: 'sketched'; key: string; act: SketchAct } | { kind: 'gone' } | null

export const bookKey = (key: string, act: SketchAct) => `${key}:${act}`

// Gone when it leaves or another visitor takes its place.
const gone = (c: Creature, visitor: number) => c.visitor !== visitor || c.mode === 'leaving' || c.mode === 'away'

// Watching one visitor: he goes to it, sits, and while it holds still for RING_S each act it does that is not yet in
// `book` is sketched, once. Leaving ends the watch; what was sketched stays in the book.
export function createWatch(book: Set<string>) {
  let state: WatchState = { kind: 'idle' }
  return {
    get state() {
      return state
    },
    get ring() {
      return state.kind === 'watching' ? Math.min(1, state.still / RING_S) : 0
    },
    start(slot: number, c: Creature) {
      state = { kind: 'going', slot, visitor: c.visitor }
    },
    sit() {
      if (state.kind === 'going') state = { ...state, kind: 'watching', still: 0 }
    },
    end() {
      state = { kind: 'idle' }
    },
    step(c: Creature, dt: number): WatchStep {
      if (state.kind === 'idle') return null
      if (gone(c, state.visitor)) {
        state = { kind: 'idle' }
        return { kind: 'gone' }
      }
      if (state.kind !== 'watching') return null
      const act = actOf(c)
      state.still = act ? state.still + dt : 0
      const { key } = VISITORS[state.visitor]
      if (!act || state.still < RING_S || !sketchable(key, act) || book.has(bookKey(key, act))) return null
      book.add(bookKey(key, act))
      return { kind: 'sketched', key, act }
    },
  }
}

export type Watch = ReturnType<typeof createWatch>

// The way to the nearest tile he can reach, by the walk, from which he can watch a visitor at `at` without startling
// it; null if there is none.
export function watchRoute(farm: FarmOut, blocked: Set<string>, from: Point, at: { x: number; z: number }) {
  const off = (tile: Point) => Math.hypot(tile.x + 0.5 - at.x, tile.y + 0.5 - at.z)
  if (off(from) >= MEET && off(from) <= FARTHEST) return []
  const near = reachable(farm, blocked, from)
  const spots: Point[] = []
  for (let y = Math.floor(at.z - FARTHEST); y <= at.z + FARTHEST; y++)
    for (let x = Math.floor(at.x - FARTHEST); x <= at.x + FARTHEST; x++)
      if (near.has(`${x},${y}`) && off({ x, y }) >= MEET && off({ x, y }) <= FARTHEST) spots.push({ x, y })
  // The camera looks north, so a tile in front of the visitor keeps him in view rather than behind what stands there.
  const walk = (tile: Point) => Math.hypot(tile.x - from.x, tile.y - from.y) + (tile.y + 0.5 < at.z ? BEHIND : 0)
  const [nearest] = spots.sort((a, b) => walk(a) - walk(b))
  return nearest ? findPath(farm, blocked, from, nearest) : null
}
