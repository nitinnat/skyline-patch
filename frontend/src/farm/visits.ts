import type { FarmPot, QuestKind } from '../api/types'
import type { Point } from './grid'
import { ACTION_SECONDS, type Action } from '../world/heroAnim'

export type Visit = { potId: number; kind: QuestKind }
export type VisitState = { visit: Visit; phase: 'walking' } | { visit: Visit; phase: 'acting'; elapsed: number }

export const actionFor = (kind: QuestKind): Action => (kind === 'water' ? 'water' : 'wave')

// The splash lands while the can is tipped; a cloche goes on or comes off as the hero finishes.
export const effectAt = (kind: QuestKind) => ACTION_SECONDS[actionFor(kind)] * (kind === 'water' ? 0.4 : 1)

// The cloche a pot keeps showing until the hero has acted on it: the state from before the answer.
export const heldShelter = (kind: QuestKind): boolean | null =>
  kind === 'protect' ? false : kind === 'bring_out' ? true : null

export function act(
  state: VisitState & { phase: 'acting' },
  dt: number,
): { state: VisitState | null; land: boolean } {
  const at = effectAt(state.visit.kind)
  const elapsed = state.elapsed + dt
  const land = state.elapsed < at && elapsed >= at
  return { state: elapsed >= ACTION_SECONDS[actionFor(state.visit.kind)] ? null : { ...state, elapsed }, land }
}

// The pot tile next to him, if any: he acts only from beside the pot, not wherever a route lost to a refetch left him.
export function touching(tile: Point, pot: FarmPot): Point | undefined {
  const near = pot.tiles.find(([x, y]) => Math.abs(x - tile.x) + Math.abs(y - tile.y) === 1)
  return near && { x: near[0], y: near[1] }
}
