import type { Sowing, SowingPhase } from '../api/types'

export const EMPTY_TINT = 'bg-[#4a3426]'
export const PHASE_TINTS: Record<SowingPhase, string> = {
  sown: 'bg-[#8a6a45]',
  sprouted: 'bg-[#9cc66a]',
  ready: 'bg-leaf',
}

// The longest run of empty cells in a tray, the most one sowing can take.
export function freeRun(sowings: Pick<Sowing, 'first_cell' | 'cells'>[], cells: number) {
  const used = new Set(sowings.flatMap(({ first_cell, cells: taken }) => Array.from({ length: taken }, (_, k) => first_cell + k)))
  let best = 0
  let run = 0
  for (let at = 0; at < cells; at++) {
    run = used.has(at) ? 0 : run + 1
    best = Math.max(best, run)
  }
  return best
}

// When it was sown, and how it is coming on: the catalogue's estimate where it has one, never a guess where it has none.
// `move` is how the seedlings move on: up into a pot, or out into a vegetable bed.
export function sowingLines(sowing: Sowing, today: string, day: (on: string) => string, move = 'pot up') {
  const since = sowing.sown_on === today ? 'Sown today' : `Sown ${day(sowing.sown_on)}`
  if (sowing.phase === 'ready') return { since, status: `Ready to ${move}` }
  if (sowing.phase === 'sprouted')
    return { since, status: sowing.ready_on ? `Up, and ready to ${move} around ${day(sowing.ready_on)}` : 'Up and growing' }
  if (sowing.sprouts_on && sowing.sprouts_on > today) return { since, status: `Sprouts expected around ${day(sowing.sprouts_on)}` }
  return { since, status: 'Waiting for sprouts' }
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

// A crop named in a sentence, its variety first: "cherry tomato" for a Tomato sown as Cherry.
const named = ({ name, variety }: Pick<Sowing, 'name' | 'variety'>) => lower(variety ? `${variety} ${lower(name)}` : name)

export const seedlings = (n: number, sowing: Pick<Sowing, 'name' | 'variety'>) => `${n} ${named(sowing)} seedling${n === 1 ? '' : 's'}`

export const whereTo = (sowing: Pick<Sowing, 'name' | 'variety' | 'cells'>) =>
  `Where should the ${sowing.cells === 1 ? `${named(sowing)} seedling` : seedlings(sowing.cells, sowing)} go?`

export const plantedOutLine = (sowing: Pick<Sowing, 'name' | 'variety'>, planted: number, left: number, bed: string) =>
  `${seedlings(planted, sowing)} planted out in the ${bed}${left ? `, ${left} still in the tray` : ''}.`
