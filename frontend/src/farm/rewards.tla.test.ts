import { expect, test } from 'vitest'
import { demoWrapUp } from '../test/handlers'
import { conform, loadGraph } from '../test/tla'
import { type Moment, rewardsReducer } from './rewards'

// specs/rewards/Rewards.tla, replayed against the reducer. A moment's id is the order it arrived in, and the model
// stops adding after MaxAdds arrivals, so the replay does too.
const MAX_ADDS = 4

type Kind = 'toast' | 'visit' | 'grow' | 'milestone' | 'level' | 'wrap'
type State = { queue: { kind: Moment['kind']; id: number }[]; added: number }
type Action = { type: 'add'; kind: Kind } | { type: 'next' | 'visited' }
type Rewards = { queue: Moment[]; added: number }

const MOMENTS: Record<Kind, (id: number) => Moment> = {
  toast: (id) => ({ kind: 'toast', id, message: 'Nice work. +10 coins.', coins: 10 }),
  visit: () => ({ kind: 'visit' }),
  grow: (id) => ({ kind: 'grow', potId: 1, plantId: id, name: 'Basil', stage: 'blooming' }),
  milestone: (id) => ({ kind: 'milestone', potId: 1, plantId: id, name: 'Tomato', milestone: 'first_fruit' }),
  level: (id) => ({ kind: 'level', level: id, unlocked: [] }),
  wrap: () => ({ kind: 'wrap', wrap: demoWrapUp }),
}

test('the rewards reducer takes every step the spec allows, to the same queue, and ignores every step it leaves out', () => {
  const arrival = new Map<Moment, number>()
  const replayed = conform(loadGraph<State, Action>('src/farm/rewards.tla.json'), {
    start: (): Rewards => ({ queue: [], added: 0 }),
    step: (rewards, action) => {
      if (action.type !== 'add') return { ...rewards, queue: rewardsReducer(rewards.queue, action) }
      if (rewards.added === MAX_ADDS) return rewards
      const added = rewards.added + 1
      const moment = MOMENTS[action.kind](added)
      arrival.set(moment, added)
      return { queue: rewardsReducer(rewards.queue, { type: 'add', moment }), added }
    },
    view: ({ queue, added }) => ({
      queue: queue.map((moment) => ({ kind: moment.kind, id: arrival.get(moment) ?? 0 })),
      added,
    }),
  })

  expect(replayed.states).toBeGreaterThan(2000)
  expect(replayed.transitions).toBeGreaterThan(5000)
  expect(replayed.ignored).toBeGreaterThan(2000)
})
