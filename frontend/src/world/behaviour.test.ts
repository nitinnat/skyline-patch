import { expect, test } from 'vitest'
import { type Act, createHabit, createMeetings } from './behaviour'
import { rng } from './plants/kit'

type Name = 'rest' | 'often' | 'seldom' | 'slow'
const ACTS: Act<Name>[] = [
  { name: 'rest', weight: 1, cooldown: 0, seconds: [1, 1] },
  { name: 'often', weight: 6, cooldown: 0, seconds: [1, 1] },
  { name: 'seldom', weight: 2, cooldown: 0, seconds: [1, 1] },
  { name: 'slow', weight: 1, cooldown: 30, seconds: [2, 4] },
]

function tally(habit: ReturnType<typeof createHabit<Name>>, picks: number, allowed?: (name: Name) => boolean) {
  const count: Record<Name, number> = { rest: 0, often: 0, seldom: 0, slow: 0 }
  for (let i = 0; i < picks; i++) {
    count[habit.pick(allowed)]++
    while (!habit.step(0.5));
  }
  return count
}

test('acts are chosen in proportion to their weights', () => {
  const count = tally(createHabit(ACTS, rng(3)), 9000, (name) => name !== 'slow')
  expect(count.often / 9000).toBeCloseTo(6 / 9, 1)
  expect(count.seldom / 9000).toBeCloseTo(2 / 9, 1)
  expect(count.rest / 9000).toBeCloseTo(1 / 9, 1)
  expect(count.slow).toBe(0)
})

test('an act lasts its seconds and does not come round again until its cooldown is over', () => {
  const habit = createHabit(ACTS, rng(8))
  const starts: number[] = []
  let clock = 0
  for (let i = 0; i < 400; i++) {
    if (habit.pick() === 'slow') {
      starts.push(clock)
      expect(habit.left).toBeGreaterThanOrEqual(2)
      expect(habit.left).toBeLessThanOrEqual(4)
    }
    while (!habit.step(0.25)) clock += 0.25
    clock += 0.25
  }
  expect(starts.length).toBeGreaterThan(3)
  for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(32)
})

test('with nothing else ready or allowed it falls back to its first act', () => {
  const habit = createHabit(ACTS, rng(1))
  expect(tally(habit, 50, () => false)).toEqual({ rest: 50, often: 0, seldom: 0, slow: 0 })
  habit.start('slow')
  habit.start('rest')
  expect(tally(habit, 20, (name) => name === 'slow').slow).toBe(0)
})

test('a meeting holds both sides until it ends, and each side reads how it ended', () => {
  const meetings = createMeetings()
  const [cat, bird, other] = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 }]
  const chase = meetings.start('chase', cat, bird)
  expect(chase?.phase).toBe('stalk')
  expect(meetings.of(cat)).toBe(chase)
  expect(meetings.of(bird)).toBe(chase)
  expect(meetings.start('swat', cat, other)).toBeNull()
  expect(meetings.start('bath', other, bird)).toBeNull()

  if (!chase) throw new Error('no chase')
  chase.phase = 'spring'
  meetings.end(chase)
  expect(chase.phase).toBe('over')
  expect(meetings.of(cat)).toBeNull()
  expect(meetings.of(bird)).toBeNull()
  meetings.end(chase, 'gone')
  expect(chase.phase).toBe('over')

  const again = meetings.start('chase', cat, bird)
  if (!again) throw new Error('no second chase')
  meetings.end(again, 'gone')
  expect(again.phase).toBe('gone')
  expect(meetings.open).toEqual([])
})
