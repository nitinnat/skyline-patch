import { expect, test } from 'vitest'
import { demoLand, demoWrapUp } from '../test/handlers'
import { cutShort, type Moment, type RewardAction, rewardsReducer, showing } from './rewards'

const toast = (id: number): Moment => ({ kind: 'toast', id, message: 'Nice work. +10 coins.', coins: 10 })
const visit: Moment = { kind: 'visit' }
const level: Moment = { kind: 'level', level: 3, unlocked: ['Lantern'] }
const wrap: Moment = { kind: 'wrap', wrap: { ...demoWrapUp, show: true } }
const grow = (plantId: number): Moment => ({ kind: 'grow', potId: 1, plantId, name: 'Basil', stage: 'blooming' })

const add = (moment: Moment): RewardAction => ({ type: 'add', moment })
const next: RewardAction = { type: 'next' }
const visited: RewardAction = { type: 'visited' }
const run = (actions: RewardAction[], from: Moment[] = []) => actions.reduce(rewardsReducer, from)

test('an answer that reaches a level plays its toast, then the visit, then the level-up, then the wrap-up', () => {
  const queue = run([add(visit), add(toast(1)), add(level), add(wrap)])
  const seen = [next, visited, next, next].reduce(
    ({ state, shown }, action) => {
      const after = rewardsReducer(state, action)
      return { state: after, shown: [...shown, showing(after)] }
    },
    { state: queue, shown: [showing(queue)] },
  )

  expect(seen.shown).toEqual([toast(1), undefined, level, wrap, undefined])
  expect(seen.state).toEqual([])
})

test('the toast shows while the visit plays, and the level waits for both', () => {
  const both = run([add(toast(1)), add(visit), add(level)])

  expect(showing(both)).toEqual(toast(1))
  expect(showing(run([visited], both))).toEqual(toast(1))
  expect(showing(run([next], both))).toBeUndefined()
  expect(showing(run([visited, next], both))).toEqual(level)
  expect(showing(run([next, visited], both))).toEqual(level)
})

test("a round's finish comes after the last answer's toast and visit, and waits for its coins to land", () => {
  const round: Moment = { kind: 'round', looked: 9, done: 9, of: 9, coins: 100 }
  const queue = run([add(visit), add(toast(1)), add(round), add(wrap)])
  expect(showing(queue)).toEqual(toast(1))
  expect(showing(run([next, visited], queue), true)).toBeUndefined()
  expect(showing(run([next, visited], queue))).toEqual(round)
  expect(showing(run([next, visited, next], queue))).toEqual(wrap)
})

test("the last answer's toast gives way to the round's finish once the coins have landed", () => {
  const round: Moment = { kind: 'round', looked: 9, done: 9, of: 9, coins: 100 }
  const landed = run([add(toast(1)), add(round)])
  expect(cutShort(landed, true)).toBe(false)
  expect(cutShort(landed, false)).toBe(true)
  expect(cutShort(run([add(toast(1)), add(visit), add(round)]), false)).toBe(false)
  expect(cutShort(run([add(toast(1)), add(level)]), false)).toBe(false)
})

test('a level-up waits off screen while the answer beat is busy, and comes once it is done', () => {
  expect(showing(run([add(level)]), true)).toBeUndefined()
  expect(showing(run([add(level)]), false)).toEqual(level)
  expect(showing(run([add(toast(1)), add(level)]), true)).toEqual(toast(1))
})

test('a moment on screen is never cut off by one ranked before it', () => {
  const queue = run([add(level), add(toast(1)), add(visit)])

  expect(showing(queue)).toEqual(level)
  expect(queue).toEqual([level, toast(1), visit])
})

test('a growth moment waits for the visit, comes before the level-up, and each plant gets its own', () => {
  expect(run([add(level), add(visit), add(grow(1)), add(grow(2))])).toEqual([level, visit, grow(1), grow(2)])
  expect(run([add(visit), add(level), add(grow(1))])).toEqual([visit, grow(1), level])
  expect(showing(run([add(grow(1)), add(toast(1))]))).toEqual(grow(1))
})

test('a newer toast replaces the one waiting or showing, so toasts never pile up', () => {
  expect(run([add(toast(1)), add(visit), add(toast(2))])).toEqual([toast(2), visit])
  expect(run([add(level), add(toast(1)), add(toast(2))])).toEqual([level, toast(2)])
})

test('a visit is one moment however many quests queue up behind the hero', () => {
  expect(run([add(visit), add(visit), add(level)])).toEqual([visit, level])
  expect(run([add(visit), add(level), visited])).toEqual([level])
})

test('nothing on screen to end, or no visit to finish, changes nothing', () => {
  const walking = run([add(visit), add(level)])
  const shown = run([add(toast(1))])

  expect(rewardsReducer(walking, next)).toBe(walking)
  expect(rewardsReducer(shown, visited)).toBe(shown)
})

test('a new land card takes its turn with the level-up, before the wrap-up', () => {
  const land: Moment = { kind: 'land', land: demoLand[0] }

  expect(run([add(wrap), add(land)])).toEqual([wrap, land])
  expect(run([add(visit), add(wrap), add(land)])).toEqual([visit, land, wrap])
  expect(run([add(level), add(land), add(toast(1))])).toEqual([level, toast(1), land])
})

test('a new visitor waits for a growth moment, and plays before a level-up', () => {
  const visitor: Moment = { kind: 'visitor', slot: 2, name: 'Blue jay' }
  const queue = run([add(toast(1)), add(level), add(visitor), add(grow(1))])

  expect(queue).toEqual([toast(1), grow(1), visitor, level])
  expect(showing(run([next, next], queue))).toEqual(visitor)
})

test('a built upgrade plays right after any visit, ahead of growth, visitors and a level-up', () => {
  const home: Moment = { kind: 'home', level: 2, name: 'Covered porch' }
  const queue = run([add(visit), add(level), add(grow(1)), add(home)])

  expect(queue).toEqual([visit, home, grow(1), level])
  expect(showing(run([visited], queue))).toEqual(home)
})

test('the season turning plays first on arrival and is never cut short by what comes after it', () => {
  const season: Moment = { kind: 'season', season: 'autumn' }
  expect(run([add(wrap), add(level), add(grow(1)), add(season)])).toEqual([wrap, season, grow(1), level])
  const playing = run([add(season), add(level), add(toast(1))])
  expect(showing(playing)).toEqual(season)
  expect(run([next], playing)).toEqual([toast(1), level])
})

test("a milestone takes a growth moment's turn, ahead of visitors and a level-up", () => {
  const milestone: Moment = { kind: 'milestone', potId: 2, plantId: 2, name: 'Tomato', milestone: 'first_fruit' }
  const visitor: Moment = { kind: 'visitor', slot: 2, name: 'Blue jay' }
  const queue = run([add(toast(1)), add(level), add(visitor), add(milestone)])

  expect(queue).toEqual([toast(1), milestone, visitor, level])
})
