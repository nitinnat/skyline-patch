import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { assert, expect, test, vi } from 'vitest'
import type { PotSize } from '../api/types'
import { demoFarm } from '../test/handlers'
import { snowedOn, snowOn } from '../test/snow'
import { only, type SeasonNow } from '../world/season'
import { planFarm } from './farmPlan'

const summer: SeasonNow = { season: 'summer', progress: 0.5, mix: only('summer') }
const winter: SeasonNow = { season: 'winter', progress: 0.5, mix: only('winter') }

// The farm's pot models fresh, with the pots' file answering while `files.open`.
async function fresh() {
  vi.resetModules()
  const { modelFiles } = await import('../world/modelFiles')
  const files = { open: true }
  const asked = vi
    .spyOn(modelFiles, 'fetch')
    .mockImplementation(async (path) =>
      files.open && path.startsWith('models/pots/') ? new Response(new Uint8Array(readFileSync(`public/${path}`))) : new Response(null, { status: 404 }),
    )
  const [{ potModel }, pots, { disposeOwned }, { soilHeight }] = await Promise.all([
    import('./farmLand'),
    import('./potModels'),
    import('./farmModels'),
    import('../world/pots'),
  ])
  const [planned] = planFarm(demoFarm).pots
  const pot = (size: PotSize, w = 1, h = 1, sheltered = false, season = summer) =>
    potModel({ ...planned, mark: null, pot: { ...planned.pot, size, w, h, sheltered, plants: [] } }, season)
  return { files, asked, pot, pots, disposeOwned, soilHeight }
}

const vesselOf = (model: THREE.Object3D) => {
  model.updateMatrixWorld(true)
  const vessel = model.getObjectByName('vessel')
  assert(vessel, 'a vessel')
  return vessel
}

const meshes = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part))
  return found
}

// The points of `mesh` in the farm's frame.
function pointsOf(mesh: THREE.Mesh) {
  mesh.updateWorldMatrix(true, false)
  const position = mesh.geometry.getAttribute('position')
  return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld))
}

test('the pots ship packed with meshopt', () => {
  expect(new TextDecoder().decode(new Uint8Array(readFileSync('public/models/pots/pots.glb')))).toContain('meshopt_compression')
})

test.each(['S', 'M', 'L'] as const)('a square %s pot is the authored round pot in vertex-coloured finishes, its soil where the plants stand', async (size) => {
  const { pot, pots, soilHeight } = await fresh()
  await pots.loadPotModels()
  const model = pot(size)
  const vessel = vesselOf(model)
  const [body, soil] = meshes(vessel)

  expect(meshes(vessel)).toHaveLength(2)
  expect(body.material).toHaveProperty('vertexColors', true)
  expect(soil.name).toBe('soil')
  expect(vessel.scale.x).toBe(vessel.scale.z)
  const top = new THREE.Box3().setFromObject(soil).max.y
  expect(top).toBeGreaterThan(soilHeight(size) * vessel.scale.y - 0.03)
  expect(top).toBeLessThan(soilHeight(size) * vessel.scale.y + 0.03)
  const across = new THREE.Box3().setFromObject(vessel).getSize(new THREE.Vector3())
  expect(Math.max(across.x, across.z)).toBeLessThanOrEqual(0.95)
})

test('a 4 x 1 pot is a trough four times as long as it is deep, unstretched, its rim as thick on its long sides as its ends', async () => {
  const { pot, pots } = await fresh()
  await pots.loadPotModels()
  const vessel = vesselOf(pot('M', 4, 1))
  const [body] = meshes(vessel)
  const points = pointsOf(body)
  const rim = Math.max(...points.map(({ y }) => y)) * 0.93
  const wall = (side: THREE.Vector3[], across: (p: THREE.Vector3) => number) => Math.max(...side.map(across)) - Math.min(...side.map(across))
  const high = points.filter(({ y }) => y > rim)
  const long = wall(high.filter(({ x, z }) => Math.abs(x) < 0.05 && z > 0), ({ z }) => z)
  const short = wall(high.filter(({ x, z }) => Math.abs(z) < 0.05 && x > 0), ({ x }) => x)
  const size = new THREE.Box3().setFromObject(vessel).getSize(new THREE.Vector3())

  expect(vessel.scale.x).toBe(vessel.scale.y)
  expect(vessel.scale.z).toBe(vessel.scale.y)
  expect(long).toBeGreaterThan(0.03)
  expect(short).toBeCloseTo(long, 4)
  expect(size.x / size.z).toBeCloseTo(4, 1)
  expect(size.x).toBeLessThanOrEqual(4 * 0.95)
})

test('a 1 x 3 pot is the 3 x 1 trough turned a quarter turn', async () => {
  const { pot, pots } = await fresh()
  await pots.loadPotModels()
  const along = meshes(vesselOf(pot('M', 3, 1))).flatMap(pointsOf)
  const across = meshes(vesselOf(pot('M', 1, 3))).flatMap(pointsOf)

  expect(across).toHaveLength(along.length)
  across.forEach((p, i) => {
    expect(Math.abs(p.x)).toBeCloseTo(Math.abs(along[i].z), 5)
    expect(p.y).toBeCloseTo(along[i].y, 5)
    expect(Math.abs(p.z)).toBeCloseTo(Math.abs(along[i].x), 5)
  })
})

const tileOf = (w: number, h: number) => new THREE.Box3(new THREE.Vector3(-w / 2, -Infinity, -h / 2), new THREE.Vector3(w / 2, Infinity, h / 2))

test.each(['S', 'M', 'L'] as const)('the cloche over a sheltered empty %s pot holds all of it inside its glass, within its tile', async (size) => {
  const { pot, pots } = await fresh()
  await pots.loadPotModels()
  const model = pot(size, 1, 1, true)
  const vessel = vesselOf(model)
  const cloche = model.getObjectByName('cloche')
  assert(cloche, 'a cloche')
  const glass = new THREE.Box3().setFromObject(cloche)
  const wall = new THREE.Box3().setFromObject(meshes(cloche).find(({ geometry }) => geometry instanceof THREE.CylinderGeometry) ?? cloche)
  const outside = meshes(vessel)
    .flatMap(pointsOf)
    .filter(({ x, z }) => (x / wall.max.x) ** 2 + (z / wall.max.z) ** 2 > 1)

  expect(glass.containsBox(new THREE.Box3().setFromObject(vessel))).toBe(true)
  expect(tileOf(1, 1).containsBox(glass)).toBe(true)
  expect(outside.length).toBe(0)
})

test.each([[2, 1], [3, 1], [4, 2], [1, 3]] as const)('a sheltered %s x %s trough, too long for a bell, is under fleece tied round its rim, within its tiles', async (w, h) => {
  const { pot, pots } = await fresh()
  await pots.loadPotModels()
  const model = pot('M', w, h, true)
  const vessel = new THREE.Box3().setFromObject(vesselOf(model))
  const cover = model.getObjectByName('cloche')
  assert(cover, 'a cover')
  const fleece = new THREE.Box3().setFromObject(cover)

  expect(meshes(cover).map(({ name }) => name)).toEqual(['fleece'])
  expect(tileOf(w, h).containsBox(fleece)).toBe(true)
  expect(fleece.min.y).toBeLessThan(vessel.max.y)
  expect(fleece.min.y).toBeGreaterThan(vessel.min.y)
})

test("a trough laid to one pot leaves the file's trough as it was for the next", async () => {
  const { pot, pots, disposeOwned } = await fresh()
  await pots.loadPotModels()
  const first = pot('L', 2, 1)
  const before = new THREE.Box3().setFromObject(vesselOf(first)).getSize(new THREE.Vector3())
  disposeOwned(first)
  const second = pot('L', 2, 1)

  expect(new THREE.Box3().setFromObject(vesselOf(second)).getSize(new THREE.Vector3())).toEqual(before)
  const longer = new THREE.Box3().setFromObject(vesselOf(pot('L', 3, 1))).getSize(new THREE.Vector3())
  expect(longer.x).toBeGreaterThan(before.x)
  expect(longer.z).toBeCloseTo(before.z, 5)
})

test('without the file a pot is built in code, and the file is asked for again by the next pot', async () => {
  const { files, asked, pot, pots } = await fresh()
  files.open = false
  await pots.loadPotModels()
  const [built] = meshes(vesselOf(pot('M')))

  expect(built.material).toHaveProperty('vertexColors', false)
  await pots.loadPotModels()
  const tries = asked.mock.calls.length
  files.open = true
  pot('M')
  await pots.loadPotModels()
  const [authored] = meshes(vesselOf(pot('M')))

  expect(asked.mock.calls.slice(tries).map(([path]) => path)).toEqual(['models/pots/pots.glb'])
  expect(authored.material).toHaveProperty('vertexColors', true)
})

test('in snow an open authored pot is dusted and a sheltered one stays clear in finishes of its own', async () => {
  const { pot, pots } = await fresh()
  await pots.loadPotModels()
  const open = [pot('S', 1, 1, false, winter), pot('M', 3, 1, false, winter)]
  const covered = [pot('S', 1, 1, true, winter), pot('M', 3, 1, true, winter)]
  const { scene, weather } = snowedOn(...open, ...covered)

  for (const model of open) expect(meshes(vesselOf(model)).map((mesh) => snowOn(mesh, scene))).not.toContain(0)
  for (const model of covered) expect(meshes(vesselOf(model)).map((mesh) => snowOn(mesh, scene))).toEqual([0, 0])
  weather.dispose()
})
