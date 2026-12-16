import { expect, test } from 'vitest'
import { demoFarm, demoLandFarm } from '../test/handlers'
import { planFarm } from './farmPlan'
import { blockedTiles, findPath, houses, pointOf, stepFrom, tapRoute } from './grid'
import { shadedTiles, walkBlocked, walkSouth } from './treeShade'

const spawn = pointOf(demoFarm.layout.spawn)

test('a tap at the foot of the south tree belt walks him no further than the last row the trees leave in sight', () => {
  const blocked = walkBlocked(demoFarm, planFarm(demoFarm))
  const foot = { x: 8, y: demoFarm.layout.height - 3 }
  expect(findPath(demoFarm, blockedTiles(demoFarm), spawn, foot)).not.toBeNull()

  expect(findPath(demoFarm, blocked, spawn, foot)).toBeNull()
  const route = tapRoute(demoFarm, blocked, spawn, { x: 8, y: 22 }) ?? []
  expect(route.at(-1)).toEqual({ x: 8, y: 22 })
  expect(stepFrom(demoFarm, blocked, { x: 8, y: 23 }, 'down')).toBeNull()
  expect(walkSouth(demoFarm, blocked)[8]).toBe(24)
  expect(walkSouth(demoFarm, blocked)[demoFarm.land[1].stake?.[0] ?? 0]).toBe(demoFarm.layout.height - 2)
})

test('the trees shade the edge of the clearing on every side, under their crowns and close north of them', () => {
  const shaded = shadedTiles(planFarm(demoFarm))
  const { width, height } = demoFarm.layout
  expect(shaded.has(`2,${height - 3}`)).toBe(true)
  expect(shaded.has(`${width - 3},15`)).toBe(true)
  expect(shaded.has(`2,15`)).toBe(true)
  expect(shaded.has('20,15')).toBe(false)
})

test.each([
  ['before any land is bought', demoFarm],
  ['with land bought', demoLandFarm],
])('%s, every door and every stake of land for sale can still be reached', (_, farm) => {
  const blocked = walkBlocked(farm, planFarm(farm))
  const goals = [...houses(farm).map(({ door }) => door), ...farm.land.flatMap(({ stake }) => (stake ? [stake] : []))]
  expect(goals.length).toBeGreaterThan(2)
  for (const goal of goals) expect(findPath(farm, blocked, pointOf(farm.layout.spawn), pointOf(goal)), `${goal}`).not.toBeNull()
})
