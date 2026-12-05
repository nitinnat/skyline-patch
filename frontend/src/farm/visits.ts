import type { QuestKind } from '../api/types'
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
