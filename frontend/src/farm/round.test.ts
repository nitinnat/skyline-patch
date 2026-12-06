import { expect, test } from 'vitest'
import type { Quest } from '../api/types'
import { type Round, type RoundAction, roundReducer } from './round'

const quest = (id: number, potId: number, coins = 10, status: Quest['status'] = 'open'): Quest => ({
  id,
  kind: 'water',
  pot_id: potId,
  plant_id: id,
  title: `Water ${id}`,
  reason: 'Dry soil',
  reward_coins: coins,
  status,
  check_back: false,
})

const today = [quest(1, 7), quest(2, 8, 15), quest(3, 8, 5), quest(4, 9)]
const answered = (...ids: number[]) => today.map((q) => (ids.includes(q.id) ? { ...q, status: 'done' as const } : q))
const run = (actions: RoundAction[], from: Round = { phase: 'off' }) => actions.reduce(roundReducer, from)
const start: RoundAction = { type: 'start', quests: today }

test('a round starts walking towards every pot with an open quest, and nothing starts without one', () => {
  expect(run([start])).toMatchObject({ phase: 'walking', toward: [7, 8, 9] })
  expect(run([{ type: 'start', quests: [quest(5, 1, 10, 'done')] }])).toEqual({ phase: 'off' })
})

test('arriving at a pot asks its quests, and answering them walks him on to the pots left', () => {
  const asking = run([start, { type: 'arrived', potId: 8 }])
  expect(asking).toMatchObject({ phase: 'asking', potId: 8 })

  const one = run([{ type: 'sync', quests: answered(2) }], asking)
  expect(one).toMatchObject({ phase: 'asking', potId: 8 })

  expect(run([{ type: 'sync', quests: answered(2, 3) }], one)).toMatchObject({ phase: 'walking', toward: [7, 9] })
})

test('every quest answered finishes the round with what it paid', () => {
  const round = run([
    start,
    { type: 'arrived', potId: 7 },
    { type: 'sync', quests: answered(1) },
    { type: 'arrived', potId: 8 },
    { type: 'sync', quests: answered(1, 2, 3) },
    { type: 'arrived', potId: 9 },
    { type: 'sync', quests: answered(1, 2, 3, 4) },
  ])
  expect(round).toEqual({ phase: 'finished', looked: 4, of: 4, coins: 40 })
  expect(run([{ type: 'closed' }], round)).toEqual({ phase: 'off' })
})

test('skipping a pot passes it by without guilt; the finish counts only what was answered', () => {
  const round = run([
    start,
    { type: 'arrived', potId: 8 },
    { type: 'skip' },
    { type: 'arrived', potId: 7 },
    { type: 'sync', quests: answered(1) },
    { type: 'arrived', potId: 9 },
    { type: 'skip' },
  ])
  expect(round).toEqual({ phase: 'finished', looked: 1, of: 4, coins: 10 })
})

test('a round where nothing was answered ends quietly', () => {
  const round = run([start, { type: 'arrived', potId: 7 }, { type: 'skip' }])
  expect(run([{ type: 'arrived', potId: 8 }, { type: 'skip' }, { type: 'arrived', potId: 9 }, { type: 'skip' }], round)).toEqual({
    phase: 'off',
  })
})

test('leaving is free at any point and never finishes', () => {
  expect(run([start, { type: 'leave' }])).toEqual({ phase: 'off' })
  expect(run([start, { type: 'arrived', potId: 7 }, { type: 'sync', quests: answered(1) }, { type: 'leave' }])).toEqual({
    phase: 'off',
  })
})

test('answers given elsewhere count, and arriving at a pot with nothing left walks him on', () => {
  const walking = run([start, { type: 'sync', quests: answered(1) }])
  expect(walking).toMatchObject({ phase: 'walking', toward: [7, 8, 9], done: [1] })
  expect(run([{ type: 'arrived', potId: 7 }], walking)).toMatchObject({ phase: 'walking', toward: [8, 9] })
})

test('a quest that leaves Today is passed by, and the walk keeps its target while it does', () => {
  const walking = run([start])
  const gone = run([{ type: 'sync', quests: today.filter(({ id }) => id !== 4) }], walking)
  expect(gone).toMatchObject({ phase: 'walking', toward: [7, 8, 9], skipped: [4] })
  expect(run([{ type: 'sync', quests: today }], walking)).toBe(walking)
})

test('a round in progress ignores a second start, and a finish waits to be closed', () => {
  const walking = run([start])
  expect(run([start], walking)).toBe(walking)
  const finished: Round = { phase: 'finished', looked: 1, of: 1, coins: 10 }
  expect(run([{ type: 'leave' }, { type: 'sync', quests: today }], finished)).toBe(finished)
})
