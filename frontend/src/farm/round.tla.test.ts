import { expect, test } from 'vitest'
import type { Quest } from '../api/types'
import { conform, loadGraph } from '../test/tla'
import { type Round, type RoundAction, roundReducer } from './round'

// specs/round/Round.tla, replayed against the reducer. The garden is the config's: SmallPotOf and SmallReward.
const POT_OF = [1, 1, 2]
const REWARD = [5, 10, 20]

type State = {
  phase: 'off' | 'walking' | 'asking' | 'finished'
  quests: number[]
  done: number[]
  skipped: number[]
  pot: number
  toward: number[]
  next: number
  tally: { looked: number; of: number; coins: number }
}

type Action =
  | { type: 'start'; quests: number[] }
  | { type: 'heading' | 'arrived'; pot: number }
  | { type: 'sync'; done: number[]; gone: number[] }
  | { type: 'skip' | 'leave' | 'closed' }

const quest = (id: number, status: Quest['status'] = 'open'): Quest => ({
  id,
  kind: 'water',
  pot_id: POT_OF[id - 1],
  plant_id: id,
  title: `Water ${id}`,
  reason: 'Dry soil',
  reward_coins: REWARD[id - 1],
  status,
  paid: false,
  check_back: false,
  cause: null,
  forecast: null,
})

const ALL = POT_OF.map((_, index) => index + 1)
const sorted = (ids: number[]) => [...ids].sort((a, b) => a - b)

// A quest the day took away comes back expired, or not at all.
const day = (done: number[], gone: number[]) =>
  ALL.filter((id) => !gone.includes(id) || id % 2 === 0).map((id) =>
    quest(id, done.includes(id) ? 'done' : gone.includes(id) ? 'expired' : 'open'),
  )

function action(spec: Action): RoundAction {
  switch (spec.type) {
    case 'start':
      return { type: 'start', quests: ALL.map((id) => quest(id, spec.quests.includes(id) ? 'open' : 'done')) }
    case 'heading':
    case 'arrived':
      return { type: spec.type, potId: spec.pot }
    case 'sync':
      return { type: 'sync', quests: day(spec.done, spec.gone) }
    default:
      return spec
  }
}

function view(round: Round): State {
  const blank = { quests: [], done: [], skipped: [], pot: 0, toward: [], next: 0, tally: { looked: 0, of: 0, coins: 0 } }
  if (round.phase === 'off') return { ...blank, phase: 'off' }
  if (round.phase === 'finished')
    return { ...blank, phase: 'finished', tally: { looked: round.looked, of: round.of, coins: round.coins } }
  return {
    ...blank,
    phase: round.phase,
    quests: sorted(round.quests.map(({ id }) => id)),
    done: sorted(round.done),
    skipped: sorted(round.skipped),
    ...(round.phase === 'asking'
      ? { pot: round.potId }
      : { toward: sorted(round.toward), next: round.next ?? 0 }),
  }
}

test('the round reducer takes every step the spec allows, to the same state, and ignores every step it leaves out', () => {
  const replayed = conform(loadGraph<State, Action>('src/farm/round.tla.json'), {
    start: (): Round => ({ phase: 'off' }),
    step: (round, spec) => roundReducer(round, action(spec)),
    view,
  })

  expect(replayed.states).toBeGreaterThan(200)
  expect(replayed.transitions).toBeGreaterThan(2000)
  expect(replayed.ignored).toBeGreaterThan(1000)
})
