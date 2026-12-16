import * as THREE from 'three'
import { expect, test } from 'vitest'
import { demoFarm, demoLandFarm } from '../test/handlers'
import { planFarm } from './farmPlan'
import type { FarmOut, FarmPot } from '../api/types'
import { blockedTiles, findPath, houses, placeable, type Point, pointOf, reachable, stepFrom, tapRoute, visitRoute } from './grid'
import { serveTrees } from '../test/trees'
import { loadTreeModels, TREE_KINDS, treeKeys } from './treeModels'
import { CROWNS, shadedTiles, walkMap, walkSouth } from './treeShade'

const spawn = pointOf(demoFarm.layout.spawn)

test('a tap at the foot of the south tree belt walks him no further than the last row the trees leave in sight', () => {
  const { blocked, ground } = walkMap(demoFarm, planFarm(demoFarm))
  const foot = { x: 8, y: demoFarm.layout.height - 3 }
  expect(findPath(demoFarm, blockedTiles(demoFarm), spawn, foot)).not.toBeNull()

  expect(findPath(demoFarm, blocked, spawn, foot)).toBeNull()
  const route = tapRoute(demoFarm, blocked, spawn, { x: 8, y: 22 }) ?? []
  expect(route.at(-1)).toEqual({ x: 8, y: 22 })
  expect(stepFrom(demoFarm, blocked, { x: 8, y: 23 }, 'down')).toBeNull()
  expect(walkSouth(demoFarm, ground)[8]).toBe(24)
  expect(walkSouth(demoFarm, ground)[demoFarm.land[1].stake?.[0] ?? 0]).toBe(demoFarm.layout.height - 2)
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
  const { blocked } = walkMap(farm, planFarm(farm))
  const goals = [...houses(farm).map(({ door }) => door), ...farm.land.flatMap(({ stake }) => (stake ? [stake] : []))]
  expect(goals.length).toBeGreaterThan(2)
  for (const goal of goals) expect(findPath(farm, blocked, pointOf(farm.layout.spawn), pointOf(goal)), `${goal}`).not.toBeNull()
})

const potAt = (farm: FarmOut, { x, y }: Point): FarmPot => ({
  ...farm.pots[0],
  id: 0,
  tile_x: x,
  tile_y: y,
  w: 1,
  h: 1,
  tiles: [[x, y]],
})
const grass = (farm: FarmOut) =>
  farm.layout.rows.flatMap((row, y) => [...row].flatMap((tile, x) => (tile === 'g' ? [{ x, y }] : [])))

test.each([
  ['before any land is bought', demoFarm],
  ['with land bought', demoLandFarm],
])('%s, a pot can be placed only where he can walk beside it, and only off the ground the trees hide', (_, farm) => {
  const { blocked, ground } = walkMap(farm, planFarm(farm))
  const spawn = pointOf(farm.layout.spawn)
  const free = grass(farm).filter((at) => placeable(farm, spawn, at, null, 0, ground))
  const hidden = grass(farm).filter((at) => placeable(farm, spawn, at) && !ground.has(`${at.x},${at.y}`))

  expect(free.length).toBeGreaterThan(400)
  expect(hidden.length).toBeGreaterThan(100)
  const walked = reachable(farm, blocked, spawn)
  free.forEach((at, index) => {
    expect(walked.has(`${at.x},${at.y}`), `${at.x},${at.y}`).toBe(true)
    const taken = new Set([...blocked, `${at.x},${at.y}`])
    if (index % 10 === 0) expect(visitRoute(farm, taken, spawn, potAt(farm, at)), `${at.x},${at.y}`).not.toBeNull()
  })
})

test.each([
  ['before any land is bought', demoFarm],
  ['with land bought', demoLandFarm],
])('%s, a pot already standing on ground the trees hide is still walked to, as near as he can get', (_, farm) => {
  const { blocked, ground } = walkMap(farm, planFarm(farm))
  const spawn = pointOf(farm.layout.spawn)
  for (const pot of farm.pots) expect(visitRoute(farm, blocked, spawn, pot, ground), `${pot.id}`).not.toBeNull()
  for (const at of grass(farm).filter((tile) => !ground.has(`${tile.x},${tile.y}`))) {
    const route = visitRoute(farm, blocked, spawn, potAt(farm, at), ground)
    expect(route, `${at.x},${at.y}`).not.toBeNull()
    expect(route?.length, `${at.x},${at.y}`).toBeGreaterThan(0)
  }
})

test('a pot or a tap deep in the south tree belt walks him to the nearest ground he can reach, at the foot of the belt', () => {
  const { blocked, ground } = walkMap(demoFarm, planFarm(demoFarm))
  const deep = { x: 8, y: 26 }
  const pot = potAt(demoFarm, deep)

  expect(visitRoute(demoFarm, blocked, spawn, pot)).toBeNull()
  expect(visitRoute(demoFarm, blocked, spawn, pot, ground)?.at(-1)).toEqual({ x: 8, y: 23 })
  expect(tapRoute(demoFarm, blocked, spawn, deep)).toBeNull()
  expect(tapRoute(demoFarm, blocked, spawn, deep, ground)?.at(-1)).toEqual({ x: 8, y: 23 })
})

test('each variant\'s crown in the table holds every look of the authored tree, full and light, and no more than a tenth over', async () => {
  serveTrees()
  const models = await loadTreeModels()
  const point = new THREE.Vector3()
  for (const [kind, crowns] of Object.entries(CROWNS)) {
    expect(crowns, kind).toHaveLength(TREE_KINDS[kind as keyof typeof TREE_KINDS].variants)
    crowns.forEach(({ reach, top }, variant) => {
      const measured = { reach: 0, top: 0 }
      for (const key of treeKeys().filter((key) => key.startsWith(`${kind}/${variant + 1}-`))) {
        const position = models?.get(key)?.getAttribute('position')
        for (let i = 0; i < (position?.count ?? 0); i++) {
          if (position) point.fromBufferAttribute(position, i)
          measured.reach = Math.max(measured.reach, Math.hypot(point.x, point.z))
          measured.top = Math.max(measured.top, point.y)
        }
      }
      expect(measured.reach, `${kind} ${variant + 1}`).toBeLessThanOrEqual(reach)
      expect(measured.top, `${kind} ${variant + 1}`).toBeLessThanOrEqual(top)
      expect(reach - measured.reach, `${kind} ${variant + 1}`).toBeLessThan(0.1)
      expect(top - measured.top, `${kind} ${variant + 1}`).toBeLessThan(0.1)
    })
  }
})
