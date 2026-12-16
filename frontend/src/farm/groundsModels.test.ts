import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { beforeEach, expect, test, vi } from 'vitest'
import { bedFrame, builtFrame, FRAME_H } from '../beds/bedModel'
import { serveGrounds } from '../test/grounds'
import { demoFarm, demoLandFarm } from '../test/handlers'
import { worldLook } from '../world/palette'
import { only } from '../world/season'
import { Glow, TINT } from './farmModels'
import { planFarm } from './farmPlan'
import { GROUNDS, groundsKit, loadGroundsModels, stretched } from './groundsModels'
import { buildHomestead, doorOf } from './homestead'
import { buildScenery, frontOf, saleMarker } from './wildLand'

beforeEach(serveGrounds)

const triangles = (geometry: THREE.BufferGeometry) => (geometry.index?.count ?? geometry.attributes.position.count) / 3
const sign = () => new THREE.Mesh(new THREE.PlaneGeometry(1, 1))
const kitOf = (file: (typeof GROUNDS)[number]) => {
  const kit = groundsKit(file)
  if (!kit) throw new Error(`${file} has not loaded`)
  return kit
}

test.each(GROUNDS)('the grounds file %s is compressed like every other model', (file) => {
  expect(new TextDecoder().decode(new Uint8Array(readFileSync(`public/models/grounds/${file}.glb`)))).toContain('meshopt_compression')
})

test('a tile-long piece stretched keeps its sawn ends and draws out only its middle', async () => {
  await loadGroundsModels()
  const board = kitOf('beds')('BoardLow0')
  const ends = (geometry: THREE.BufferGeometry, half: number) => {
    const position = geometry.getAttribute('position')
    const found = new Set<string>()
    for (let i = 0; i < position.count; i++) if (half - Math.abs(position.getX(i)) < 0.039) found.add((half - Math.abs(position.getX(i))).toFixed(4))
    return [...found].sort()
  }
  const long = stretched(board, 3)
  long.computeBoundingBox()

  expect(long.boundingBox?.min.x).toBeCloseTo(-1.5, 3)
  expect(long.boundingBox?.max.x).toBeCloseTo(1.5, 3)
  expect(ends(long, 1.5)).toEqual(ends(board, 0.5))
  expect(ends(board, 0.5).length).toBeGreaterThan(1)
})

test.each([
  [4, 4],
  [8, 4],
  [16, 16],
])('a %i by %i bed frame is laid from the authored pieces at its size, and costs no more than the one built in code', async (w, h) => {
  await loadGroundsModels()
  const [built, authored] = [builtFrame(w, h), bedFrame(w, h)]
  const size = (geometry: THREE.BufferGeometry) => {
    geometry.computeBoundingBox()
    return geometry.boundingBox ?? new THREE.Box3()
  }

  console.info(`[budget] bed ${w}x${h}: ${triangles(built)} triangles built in code; ${triangles(authored)} authored`)
  expect(authored).not.toBe(built)
  expect(bedFrame(w, h), 'every bed of a size shares the one frame').toBe(authored)
  expect(triangles(authored)).toBeLessThanOrEqual(triangles(built))
  const [was, is] = [size(built), size(authored)]
  for (const axis of ['x', 'z'] as const) {
    expect(is.min[axis]).toBeCloseTo(was.min[axis], 3)
    expect(is.max[axis]).toBeCloseTo(was.max[axis], 3)
  }
  expect(is.min.y).toBeCloseTo(0, 2)
  expect(is.max.y).toBeCloseTo(FRAME_H + 0.05, 2)
})

test("the cottage door's wreath, mat and planter and the fences' fairy lights are drawn from the authored file", async () => {
  await loadGroundsModels()
  const plan = planFarm(demoFarm)
  const door = doorOf(plan)
  if (!door) throw new Error('no door')
  const glow = new Glow()
  const kit = kitOf('door')
  const { group, dispose } = buildHomestead(plan, demoFarm, glow, 'winter')
  const meshes: THREE.Mesh[] = []
  group.traverse((part) => part instanceof THREE.Mesh && meshes.push(part))
  const drawing = (geometry: THREE.BufferGeometry) => meshes.find((mesh) => mesh.geometry === geometry)

  for (const name of ['WreathWinter', 'Mat', 'Planter', 'GreenWinter']) expect(drawing(kit(name)), name).toBeDefined()
  const wreath = new THREE.Box3().setFromObject(drawing(kit('WreathWinter')) ?? group)
  expect(wreath.getCenter(new THREE.Vector3()).x).toBeCloseTo(door.x, 1)
  expect(wreath.min.y).toBeGreaterThan(0.8)
  const mat = new THREE.Box3().setFromObject(drawing(kit('Mat')) ?? group)
  expect(mat.min.y).toBeCloseTo(0, 2)
  expect(mat.min.z).toBeGreaterThan(door.front)
  const lit = meshes.filter((mesh) => mesh.material === glow.bulb)
  expect(lit).toHaveLength(1)
  expect(lit[0]).not.toBeInstanceOf(THREE.InstancedMesh)
  const freed = vi.fn()
  kit('Mat').addEventListener('dispose', freed)
  dispose()
  expect(freed, 'the authored pieces are kept for the next build').not.toHaveBeenCalled()
})

test("with this season's wreath made at the workshop, the cottage door wears it in place of the season's", async () => {
  await loadGroundsModels()
  const plan = planFarm(demoFarm)
  const kit = kitOf('door')
  const { group, dispose } = buildHomestead(plan, { ...demoFarm, door_wreath: true }, new Glow(), 'winter')
  const meshes: THREE.Mesh[] = []
  group.traverse((part) => part instanceof THREE.Mesh && meshes.push(part))
  const made = meshes.find((mesh) => mesh.geometry === kit('WreathDried'))

  expect(made).toBeDefined()
  expect(meshes.some((mesh) => mesh.geometry === kit('WreathWinter'))).toBe(false)
  const box = new THREE.Box3().setFromObject(made ?? group)
  expect(box.getCenter(new THREE.Vector3()).x).toBeCloseTo(doorOf(plan)?.x ?? 0, 1)
  expect(box.min.y).toBeGreaterThan(0.8)
  dispose()
})

test('the plot\'s sale rope, posts, pennants and stake are one authored mesh standing on its gap and stake tiles', async () => {
  await loadGroundsModels()
  const [wild] = planFarm(demoFarm).wilds
  if (!wild) throw new Error('no land for sale')
  const { group, stake } = saleMarker(wild, sign)
  const [mesh] = group.children
  const { from, along, out } = frontOf(wild)

  expect(mesh).toBeInstanceOf(THREE.Mesh)
  expect(mesh).toHaveProperty('material', TINT)
  const box = new THREE.Box3().setFromObject(mesh)
  const reach = from.clone().add(along).addScaledVector(out, 1.2)
  expect(box.min.y).toBeGreaterThan(-0.01)
  expect(box.min.x).toBeGreaterThan(Math.min(from.x, reach.x) - 0.6)
  expect(box.max.x).toBeLessThan(Math.max(from.x, reach.x) + 0.6)
  expect(box.min.z).toBeGreaterThan(Math.min(from.z, reach.z) - 0.6)
  expect(box.max.z).toBeLessThan(Math.max(from.z, reach.z) + 0.6)
  expect(stake.userData.tile).toEqual({ x: wild.land.stake[0], y: wild.land.stake[1] })
})

test("the brook's footbridge is the authored one, standing on its own tile", async () => {
  await loadGroundsModels()
  const plan = planFarm(demoLandFarm)
  const [at] = plan.scenery.k
  if (!at) throw new Error('no bridge')
  const scenery = buildScenery(plan, worldLook(only('summer')))
  scenery.updateMatrixWorld(true)
  const bridge = scenery.getObjectByName('footbridge')
  const [mesh] = bridge?.children ?? []

  expect(mesh).toHaveProperty('geometry', kitOf('land')('Footbridge'))
  expect(mesh).toHaveProperty('material', TINT)
  const box = new THREE.Box3().setFromObject(mesh)
  expect(box.min.y).toBeGreaterThan(-0.01)
  expect(Math.min(box.max.x - box.min.x, box.max.z - box.min.z)).toBeLessThan(1)
  expect(box.getCenter(new THREE.Vector3()).x).toBeCloseTo(at.x + 0.5, 1)
  expect(box.getCenter(new THREE.Vector3()).z).toBeCloseTo(at.y + 0.5, 1)
})

test('the grounds stay built in code when their files cannot be had, and are asked for again', async () => {
  vi.resetModules()
  const { modelFiles } = await import('../world/modelFiles')
  const asked = vi.spyOn(modelFiles, 'fetch').mockRejectedValue(new TypeError('offline'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const grounds = await import('./groundsModels')
  await grounds.loadGroundsModels()

  expect(grounds.groundsKit('beds')).toBeUndefined()
  const { group } = (await import('./homestead')).buildHomestead(planFarm(demoFarm), demoFarm, new Glow(), 'summer')
  const instanced: THREE.InstancedMesh[] = []
  group.traverse((part) => part instanceof THREE.InstancedMesh && instanced.push(part))
  expect(instanced.map(({ material }) => material)).toEqual([expect.anything(), expect.anything()])
  expect(asked.mock.calls.filter(([path]) => path.startsWith('models/grounds/')).length).toBeGreaterThan(GROUNDS.length)
})
