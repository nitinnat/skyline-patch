import { expect, test } from 'vitest'
import type { Quest } from '../api/types'
import { asked, progress, type Round, type RoundAction, roundName, roundReducer } from './round'

const quest = (id: number, potId: number, coins = 10, status: Quest['status'] = 'open'): Quest => ({
  id,
  kind: 'water',
  pot_id: potId,
  plant_id: id,
  title: `Water ${id}`,
  reason: 'Dry soil',
  reward_coins: coins,
  status,
  paid: false,
  check_back: false,
  cause: null,
  forecast: null,
})

const today = [quest(1, 7), quest(2, 8, 15), quest(3, 8, 5), quest(4, 9)]
const answered = (...ids: number[]) => today.map((q) => (ids.includes(q.id) ? { ...q, status: 'done' as const } : q))
const run = (actions: RoundAction[], from: Round = { phase: 'off' }) => actions.reduce(roundReducer, from)
const start: RoundAction = { type: 'start', quests: today }

test('a round starts walking towards every pot with an open quest, and nothing starts without one', () => {
  expect(run([start])).toMatchObject({ phase: 'walking', toward: [7, 8, 9], next: null })
  expect(run([{ type: 'start', quests: [quest(5, 1, 10, 'done')] }])).toEqual({ phase: 'off' })
})

test('arriving at a pot asks its quests, and answering them walks him on to the pots left', () => {
  const asking = run([start, { type: 'arrived', potId: 8 }])
  expect(asking).toMatchObject({ phase: 'asking', potId: 8 })

  const one = run([{ type: 'sync', quests: answered(2) }], asking)
  expect(one).toMatchObject({ phase: 'asking', potId: 8 })

  expect(run([{ type: 'sync', quests: answered(2, 3) }], one)).toMatchObject({ phase: 'walking', toward: [7, 9] })
})

test('an answer undone during the round puts its quest back ahead, and its pot back among the pots to walk to', () => {
  const asking = run([start, { type: 'arrived', potId: 7 }])
  const walking = run([{ type: 'sync', quests: answered(1) }], asking)
  expect(walking).toMatchObject({ phase: 'walking', toward: [8, 9] })

  const undone = run([{ type: 'sync', quests: today }], walking)
  expect(undone).toMatchObject({ phase: 'walking', toward: [8, 9, 7], done: [] })
  expect(run([{ type: 'arrived', potId: 7 }], undone)).toMatchObject({ phase: 'asking', potId: 7 })

  const elsewhere = run([{ type: 'arrived', potId: 8 }, { type: 'sync', quests: answered(2) }], walking)
  expect(elsewhere).toMatchObject({ phase: 'asking', potId: 8, done: [2] })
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
  expect(round).toEqual({ phase: 'finished', looked: 3, of: 3, coins: 40 })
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
  expect(round).toEqual({ phase: 'finished', looked: 1, of: 3, coins: 10 })
})

test('a round where nothing was answered still finishes, with nothing owed', () => {
  const round = run([start, { type: 'arrived', potId: 7 }, { type: 'skip' }])
  expect(run([{ type: 'arrived', potId: 8 }, { type: 'skip' }, { type: 'arrived', potId: 9 }, { type: 'skip' }], round)).toEqual({
    phase: 'finished',
    looked: 0,
    of: 3,
    coins: 0,
  })
})

test('leaving is free at any point and finishes with what was answered so far', () => {
  expect(run([start, { type: 'leave' }])).toEqual({ phase: 'finished', looked: 0, of: 3, coins: 0 })
  expect(run([start, { type: 'arrived', potId: 7 }, { type: 'sync', quests: answered(1) }, { type: 'leave' }])).toEqual({
    phase: 'finished',
    looked: 1,
    of: 3,
    coins: 10,
  })
  expect(run([{ type: 'leave' }])).toEqual({ phase: 'off' })
})

test('a stop asks every quest at its pot at once, so passing it by never drops one unseen', () => {
  const asking = run([start, { type: 'arrived', potId: 8 }])
  expect(asking.phase === 'asking' && asked(asking).map(({ id }) => id)).toEqual([2, 3])
  const one = run([{ type: 'sync', quests: answered(2) }], asking)
  expect(one.phase === 'asking' && asked(one).map(({ id }) => id)).toEqual([3])
})

test('the round counts a stop for each pot with a quest open, and each skip moves it on by one', () => {
  const nine = [...today, quest(5, 10), quest(6, 11), quest(7, 12), quest(8, 13), quest(9, 7)]
  let round = run([{ type: 'start', quests: nine }])
  const seen: string[] = []
  for (const potId of [7, 8, 9, 10, 11, 12, 13]) {
    if (round.phase !== 'walking') break
    seen.push(`${progress(round).at} of ${progress(round).of}`)
    round = run([{ type: 'arrived', potId }], round)
    if (round.phase === 'asking') round = run([{ type: 'skip' }], round)
  }
  expect(seen).toEqual(['1 of 7', '2 of 7', '3 of 7', '4 of 7', '5 of 7', '6 of 7', '7 of 7'])
  expect(round).toEqual({ phase: 'finished', looked: 0, of: 7, coins: 0 })
})

test('the walk names the pot the scene heads for, until it moves on', () => {
  const heading = run([start, { type: 'heading', potId: 8 }])
  expect(heading).toMatchObject({ phase: 'walking', next: 8 })
  expect(run([{ type: 'arrived', potId: 8 }, { type: 'skip' }], heading)).toMatchObject({ phase: 'walking', next: null })
  expect(run([{ type: 'heading', potId: 8 }])).toEqual({ phase: 'off' })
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
  expect(run([{ type: 'heading', potId: 7 }], finished)).toBe(finished)
  expect(run([{ type: 'leave' }, { type: 'sync', quests: today }], finished)).toBe(finished)
})

test('the round is named for the part of the garden day it is walked in, on the garden clock', () => {
  const at = (iso: string) => new Date(iso)
  expect(roundName('America/Chicago', at('2026-01-15T14:00:00Z'))).toBe('Morning round')
  expect(roundName('America/Chicago', at('2026-01-15T20:00:00Z'))).toBe('Afternoon round')
  expect(roundName('America/Chicago', at('2026-01-16T03:00:00Z'))).toBe('Evening round')
  expect(roundName('America/Chicago', at('2026-01-16T09:00:00Z'))).toBe('Evening round')
})
