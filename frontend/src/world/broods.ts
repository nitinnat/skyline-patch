import type { Brood } from '../api/types'
import type { Spot } from './visitors'

// The butterflies whose eggs, caterpillars and chrysalises the farm shows: those with an authored model and sourced
// development times (backend/app/farm/broods.py).
export const BROODS = ['monarch', 'cabbage_white', 'painted_lady', 'red_admiral', 'clouded_sulphur', 'eastern_tiger_swallowtail']

export type Stage = 'caterpillar' | 'chrysalis'

export interface Placed {
  key: string
  stage: Stage
  at: Spot
  // Which way it faces, in radians about the vertical.
  turn: number
}

// How far out from the middle of a plant its broods sit, and how far down from its top a chrysalis hangs.
const REACH = 0.17
const HANG = 0.35

// A caterpillar on the top leaves of its plant and a chrysalis hanging lower down; several on one plant spread around
// it. Eggs are too small to see.
export function placeBroods(broods: Brood[], tops: Map<number, Spot>): Placed[] {
  const placed: Placed[] = []
  const count = new Map<number, number>()
  for (const { kind, pot_id, phase } of broods) {
    const top = pot_id === null ? undefined : tops.get(pot_id)
    if (!top || pot_id === null || (phase !== 'caterpillar' && phase !== 'chrysalis')) continue
    const nth = count.get(pot_id) ?? 0
    count.set(pot_id, nth + 1)
    const a = 0.7 + nth * 2.4
    const drop = phase === 'chrysalis' ? Math.min(HANG, top.y * 0.4) : 0.08
    placed.push({
      key: kind,
      stage: phase,
      at: { x: top.x + Math.cos(a) * REACH, y: top.y - drop, z: top.z + Math.sin(a) * REACH },
      turn: -a,
    })
  }
  return placed
}

const DAY_MS = 86_400_000

// The broods whose butterflies came out today or yesterday and have not yet been let out on the farm this visit.
export function hatching(broods: Brood[], today: Date, released: Set<number>) {
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return broods.filter(
    ({ id, phase, emerged_on, pot_id }) =>
      phase === 'emerged' && pot_id !== null && emerged_on && !released.has(id) && start - Date.parse(emerged_on) <= DAY_MS,
  )
}

// The day each raised butterfly first came out on the farm, by kind.
export function firstRaised(broods: Brood[]) {
  const raised = new Map<string, string>()
  for (const { kind, emerged_on } of broods) {
    const first = raised.get(kind)
    if (emerged_on && (!first || emerged_on < first)) raised.set(kind, emerged_on)
  }
  return raised
}
