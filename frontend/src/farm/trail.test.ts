import * as THREE from 'three'
import { expect, test } from 'vitest'
import type { FarmOut } from '../api/types'
import { demoLandFarm, demoRestoration, server } from '../test/handlers'
import { meadowFiles, trailFiles } from '../test/meadow'
import { serveModels } from '../test/models'
import { worldLook } from '../world/palette'
import { only } from '../world/season'
import { benches } from './grid'
import { FACING } from './heroWalker'
import { trailOf } from './landscape'
import { authoredTrail, loadMeadowModels } from './meadowModels'
import { buildFarmMeadow } from './meadowPlot'
import { seatOf } from './trail'

const [east, ...rest] = demoLandFarm.land
const { x, y } = east.rect
const TRAIL: [number, number][] = [
  [x + 1, y + 10],
  [x + 2, y + 10],
  [x + 3, y + 10],
  [x + 3, y + 11],
]
const farm: FarmOut = { ...demoLandFarm, land: [{ ...east, trail: TRAIL }, ...rest] }
const meadows = (today: string) => ({
  region: null,
  plots: [{ plot_key: east.key, future: 'meadow' as const, sown_on: '2026-04-20' }],
  natives: demoRestoration.natives.slice(0, 2),
  pondEdge: [],
  shrubs: [],
  today,
})

test('a sown meadow keeps its edge against its mown trail, with the authored bench at the end', async () => {
  serveModels('models/meadow/', 'models/landscaping/')
  server.use(meadowFiles(), trailFiles())
  await loadMeadowModels()
  const meadow = buildFarmMeadow(farm, meadows('2027-07-15'), worldLook(only('summer')), [])

  const mown = new Set(TRAIL.map(([tx, ty]) => `${tx},${ty}`))
  expect(meadow.details.some((detail) => mown.has(`${Math.floor(detail.x)},${Math.floor(detail.z)}`))).toBe(false)
  expect(meadow.group.getObjectByName('mown-trail')).toBeInstanceOf(THREE.Mesh)
  // Four tiles in an L: ten sides meet standing meadow, the two ends' far sides among them.
  expect(meadow.group.getObjectByName('mown-edge')).toMatchObject({ isInstancedMesh: true, count: 10 })
  const bench = meadow.group.getObjectByName('lookout-bench')
  expect(bench).toMatchObject({ geometry: authoredTrail('lookout_bench') })
  expect([bench?.position.x, bench?.position.z]).toEqual([x + 3.5, y + 11.5])
  expect(bench?.rotation.y).toBeCloseTo(FACING.down)
  meadow.dispose()
})

test('fresh sown ground has its trail mown but no meadow standing against it yet', async () => {
  serveModels('models/meadow/', 'models/landscaping/')
  server.use(meadowFiles(), trailFiles())
  await loadMeadowModels()
  const meadow = buildFarmMeadow(farm, meadows('2026-04-25'), worldLook(only('spring')), [])

  expect(meadow.group.getObjectByName('mown-trail')).toBeDefined()
  expect(meadow.group.getObjectByName('mown-edge')).toBeUndefined()
  expect(meadow.group.getObjectByName('lookout-bench')).toBeDefined()
  meadow.dispose()
})

test('he sits on the bench over its seat, facing out along the way the trail came', () => {
  const [bench] = benches(farm)
  expect(bench).toMatchObject({ key: east.key, tile: { x: x + 3, y: y + 11 }, approach: { x: x + 3, y: y + 10 }, facing: 'down' })
  const { at, face } = seatOf(bench)
  expect(face).toBe(FACING.down)
  expect(at.x).toBeCloseTo(x + 3.5)
  expect(at.z).toBeLessThan(y + 11.5)
})

test('a drag becomes a trail of steps, each from the one before', () => {
  expect(
    trailOf([
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 2 },
    ]),
  ).toEqual([
    [1, 1],
    [2, 1],
    [2, 2],
    [3, 2],
  ])
})
