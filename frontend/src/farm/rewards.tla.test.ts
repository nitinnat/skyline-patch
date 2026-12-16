import { expect, test } from 'vitest'
import { demoLand, demoWrapUp } from '../test/handlers'
import { conform, loadGraph, restrict } from '../test/tla'
import { type Moment, rewardsReducer } from './rewards'

// specs/rewards/Rewards.tla, replayed against the reducer. A moment's id is the order it arrived in, and the model
// stops adding after MaxAdds arrivals, so the replay does too.
const MAX_ADDS = 4

// The exported graph has the six kinds that behave differently: the toast, the visit, two of equal rank (grow and
// milestone), and two ordinary ranks above them (level, then wrap).
const ROLES = ['toast', 'visit', 'grow', 'milestone', 'level', 'wrap'] as const
type Role = (typeof ROLES)[number]
type Kind = Moment['kind']
type State = { queue: { kind: Role; id: number }[]; added: number }
type Action = { type: 'add'; kind: Role } | { type: 'next' | 'visited' }
type Rewards = { queue: Moment[]; added: number }

const MOMENTS: { [K in Kind]: (id: number) => Moment & { kind: K } } = {
  toast: (id) => ({ kind: 'toast', id, message: 'Nice work. +10 coins.', coins: 10 }),
  visit: () => ({ kind: 'visit' }),
  season: () => ({ kind: 'season', season: 'autumn' }),
  home: (id) => ({ kind: 'home', level: id, name: 'A porch' }),
  grow: (id) => ({ kind: 'grow', potId: 1, plantId: id, name: 'Basil', stage: 'blooming' }),
  milestone: (id) => ({ kind: 'milestone', potId: 1, plantId: id, name: 'Tomato', milestone: 'first_fruit' }),
  first: (id) => ({ kind: 'first', first: { kind: 'harvest', year: 2026, on: '2026-01-14', name: `Basil ${id}` } }),
  visitor: (id) => ({ kind: 'visitor', slot: id, name: 'A robin' }),
  level: (id) => ({ kind: 'level', level: id, unlocked: [] }),
  land: () => ({ kind: 'land', land: demoLand[0] }),
  round: (id) => ({ kind: 'round', looked: id, done: id, of: 6, coins: 10 }),
  wrap: () => ({ kind: 'wrap', wrap: demoWrapUp }),
}

// The reducer orders moments by rank alone, so any kinds that stand in the same order as the spec's play its parts.
// Between them the casts put every kind of moment through the replay. Nothing ranks level with season or home, so
// those two play in the graph without the milestone.
const CASTS: Partial<Record<Role, Kind>>[] = [
  { toast: 'toast', visit: 'visit', grow: 'grow', milestone: 'milestone', level: 'level', wrap: 'wrap' },
  { toast: 'toast', visit: 'visit', grow: 'level', milestone: 'land', level: 'round', wrap: 'wrap' },
  { toast: 'toast', visit: 'visit', grow: 'grow', milestone: 'milestone', level: 'visitor', wrap: 'land' },
  { toast: 'toast', visit: 'visit', grow: 'first', milestone: 'grow', level: 'level', wrap: 'wrap' },
  { toast: 'toast', visit: 'visit', grow: 'season', level: 'home', wrap: 'visitor' },
]

const graph = loadGraph<State, Action>('src/farm/rewards.tla.json')

test('between them the casts play every kind of moment', () => {
  expect(new Set(CASTS.flatMap((cast) => Object.values(cast)))).toEqual(new Set(Object.keys(MOMENTS)))
})

test.each(CASTS)('the rewards reducer takes every step the spec allows, to the same queue, and ignores the rest: %o', (cast) => {
  const roles = new Map(ROLES.map((role) => [cast[role], role]))
  const arrival = new Map<Moment, number>()
  const cut = restrict(graph, (action) => action.type !== 'add' || action.kind in cast)
  const replayed = conform(cut, {
    start: (): Rewards => ({ queue: [], added: 0 }),
    step: (rewards, action) => {
      if (action.type !== 'add') return { ...rewards, queue: rewardsReducer(rewards.queue, action) }
      const kind = cast[action.kind]
      if (rewards.added === MAX_ADDS || !kind) return rewards
      const added = rewards.added + 1
      const moment = MOMENTS[kind](added)
      arrival.set(moment, added)
      return { queue: rewardsReducer(rewards.queue, { type: 'add', moment }), added }
    },
    view: ({ queue, added }) => ({
      queue: queue.flatMap((moment) => {
        const kind = roles.get(moment.kind)
        return kind ? [{ kind, id: arrival.get(moment) ?? 0 }] : []
      }),
      added,
    }),
  })

  const whole = Object.keys(cast).length === 6
  expect(replayed.states).toBeGreaterThan(whole ? 2000 : 800)
  expect(replayed.transitions).toBeGreaterThan(whole ? 5000 : 1500)
  expect(replayed.ignored).toBeGreaterThan(whole ? 2000 : 800)
})
