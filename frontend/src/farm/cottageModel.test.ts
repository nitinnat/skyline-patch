import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { beforeEach, expect, test, vi } from 'vitest'
import { demoFarm, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { freedUnder, resourcesOf } from '../test/resources'
import { modelFiles } from '../world/modelFiles'
import { SEASONS } from '../world/season'
import { buildingAsset, buildingModelReady, PAINTED } from './buildingModels'
import { BOXES, builtCottage, chimneyTop, cottage, porchNook, UPGRADE_NODES, upgradeModel } from './cottage'
import { disposeOwned, Glow } from './farmModels'
import { planFarm } from './farmPlan'

vi.mock('three/addons/utils/BufferGeometryUtils.js', async (actual) => {
  const utils = await actual<typeof import('three/addons/utils/BufferGeometryUtils.js')>()
  return { ...utils, mergeGeometries: vi.fn(utils.mergeGeometries) }
})

const LEVELS = [0, 1, 2, 3, 4]
const bytes = () => new Uint8Array(readFileSync('public/models/buildings/cottage.glb'))
const [building] = planFarm(demoFarm).buildings.filter((planned) => planned.name === 'cottage')

beforeEach(() => {
  serveModels('models/buildings/')
  server.use(http.get('*/models/buildings/cottage.glb', () => HttpResponse.arrayBuffer(bytes().buffer)))
})

// The model file's nodes by name: where each stands and the names of the nodes under it.
function nodes() {
  const file = bytes()
  const length = new DataView(file.buffer).getUint32(12, true)
  const { nodes }: { nodes: { name: string; translation?: number[]; children?: number[] }[] } = JSON.parse(
    new TextDecoder().decode(file.subarray(20, 20 + length)),
  )
  return new Map(nodes.map(({ name, translation, children }) => [name, { at: translation ?? [0, 0, 0], under: (children ?? []).map((k) => nodes[k].name) }]))
}

const meshes = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part))
  return found
}
const triangles = (mesh: THREE.Mesh) => (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3
const painted = (model: THREE.Object3D, material: THREE.Material) => meshes(model).filter((mesh) => mesh.material === material)
const body = (model: THREE.Object3D) => painted(model, PAINTED).filter((mesh) => mesh.layers.isEnabled(0))
const bodyTriangles = (model: THREE.Object3D) => body(model).reduce((sum, mesh) => sum + triangles(mesh), 0)
const lights = (model: THREE.Object3D) => model.children.filter((child) => child instanceof THREE.PointLight)

// What a model costs each frame: a call and its triangles for each mesh the view draws, and again for each the sun's
// shadow pass draws.
function cost(model: THREE.Object3D) {
  const drawn = meshes(model).flatMap((mesh) => [...(mesh.layers.isEnabled(0) ? [mesh] : []), ...(mesh.castShadow ? [mesh] : [])])
  return { calls: drawn.length, triangles: drawn.reduce((sum, mesh) => sum + triangles(mesh), 0) }
}

// First, while the model has never loaded in this file.
test('with the model failing to load, the cottage built in code stands at every level', async () => {
  vi.mocked(modelFiles.fetch).mockImplementation(async () => {
    throw new Error('offline')
  })
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const glow = new Glow()

  await buildingModelReady('cottage')

  expect(warned).toHaveBeenCalledWith('[buildingModels] Could not load cottage', expect.any(Error))
  for (const level of LEVELS) {
    const model = cottage(building, glow, { level, season: 'summer' })
    expect(meshes(model).length, `level ${level}`).toBeGreaterThan(5)
    disposeOwned(model)
  }
  glow.dispose()
})

test('the cottage file holds the cottage, its four upgrades each under its own node, its glass and its anchors', () => {
  const found = nodes()
  expect(new TextDecoder().decode(bytes())).toContain('meshopt_compression')

  for (const name of ['Body', 'Shadow', 'Window', 'Lamp', 'Door', 'Light', 'Smoke', 'Nook']) expect(found.has(name), name).toBe(true)
  for (const node of UPGRADE_NODES) expect(found.get(node)?.under, node).toEqual(expect.arrayContaining([`${node}_Body`, `${node}_Shadow`]))
  expect(found.get('WindowBoxes')?.under).toEqual(expect.arrayContaining(['WindowBoxes_Leaves0', 'WindowBoxes_Leaves1', 'WindowBoxes_Blooms0']))
  expect(found.get('Porch')?.under).toContain('Porch_Lantern')
  expect(found.get('Loft')?.under).toContain('Loft_Window')
})

test('the chimney smokes, the cat naps and the door opens where the model has them', () => {
  const found = nodes()
  const at = (name: string) => new THREE.Vector3(...(found.get(name)?.at ?? [])).add(new THREE.Vector3(building.x, 0, building.z))
  const nook = porchNook(building)

  for (const axis of ['x', 'y', 'z'] as const) {
    expect(chimneyTop(building)[axis], `smoke ${axis}`).toBeCloseTo(at('Smoke')[axis], 2)
    expect(nook[axis], `nook ${axis}`).toBeCloseTo(at('Nook')[axis], 2)
  }
  expect(at('Door').x).toBeCloseTo(building.x + building.door, 3)
  expect(at('Door').y).toBeCloseTo(0, 3)
  expect(at('Door').z).toBeCloseTo(building.z + building.d / 2 - 0.3, 3)
})

test.each(LEVELS)('at level %i the authored cottage shows its first upgrades and no others, costs no more than the one built in code and stands where it stood', async (level) => {
  await buildingModelReady('cottage')
  const glow = new Glow()
  const built = builtCottage(building, glow, { level, season: 'summer' })
  const authored = cottage(building, glow, { level, season: 'summer' })
  const plain = cottage(building, glow, { level: 0, season: 'summer' })
  const upgrades = [1, 2, 3, 4].map((shown) => upgradeModel(building, glow, { level: shown, season: 'summer' }))

  const [before, after] = [cost(built), cost(authored)]
  console.info(`[budget] cottage level ${level}: ${before.calls} calls and ${before.triangles} triangles built in code, ${after.calls} and ${after.triangles} authored`)
  expect(after.calls).toBeLessThanOrEqual(before.calls)
  expect(after.triangles).toBeLessThanOrEqual(before.triangles)

  expect(body(authored)).toHaveLength(1)
  expect(bodyTriangles(authored)).toBe(bodyTriangles(plain) + upgrades.slice(0, level).reduce((sum, upgrade) => sum + bodyTriangles(upgrade), 0))
  expect(upgrades.every((upgrade) => bodyTriangles(upgrade) > 500)).toBe(true)
  expect(painted(authored, glow.lamp)).toHaveLength(1)
  expect(painted(authored, glow.lantern)).toHaveLength(level >= 2 ? 1 : 0)
  expect(painted(authored, level >= 3 ? glow.hearth : glow.window)).toHaveLength(1)
  expect(painted(authored, level >= 3 ? glow.window : glow.hearth)).toHaveLength(0)
  const [lit] = painted(authored, level >= 3 ? glow.hearth : glow.window)
  const glass = lit.geometry.getAttribute('position')
  const roofLight = Array.from({ length: glass.count }, (_, i) => i).some((i) => glass.getX(i) < -1.2 && glass.getY(i) > 2.6)
  expect(roofLight, 'the roof light glows once there is a loft under it').toBe(level === 4)
  expect(lights(authored), 'the lamp by the door lights the step').toHaveLength(1)
  expect(upgrades.flatMap(lights)).toEqual([])

  const [was, is] = [new THREE.Box3().setFromObject(built), new THREE.Box3().setFromObject(authored)]
  expect(is.min.x).toBeGreaterThan(was.min.x - 0.05)
  expect(is.max.x).toBeLessThan(was.max.x + 0.05)
  expect(is.min.z).toBeGreaterThan(was.min.z - 0.05)
  expect(is.max.z).toBeLessThan(was.max.z + 0.05)
  expect(Math.abs(is.max.y - was.max.y)).toBeLessThan(0.1)
  for (const model of [built, authored, plain, ...upgrades]) disposeOwned(model)
  glow.dispose()
})

test('the whole level-four cottage costs no more than the one built in code and 4,000 triangles', async () => {
  await buildingModelReady('cottage')
  const glow = new Glow()

  const [built, authored] = [builtCottage, cottage].map((draw) => cost(draw(building, glow, { level: 4, season: 'summer' })))

  expect(authored.triangles).toBeLessThanOrEqual(built.triangles + 4000)
  glow.dispose()
})

test.each(SEASONS)('the window boxes are green and in flower in the colours of %s', async (season) => {
  await buildingModelReady('cottage')
  const glow = new Glow()
  const key = (r: number, g: number, b: number) => [r, g, b].map((value) => value.toFixed(2)).join()
  const [mesh] = body(upgradeModel(building, glow, { level: 1, season }))
  const color = mesh.geometry.getAttribute('color')

  const shown = new Set(Array.from({ length: color.count }, (_, i) => key(color.getX(i), color.getY(i), color.getZ(i))))

  for (const hex of [...BOXES[season].leaves, ...BOXES[season].blooms]) {
    const { r, g, b } = new THREE.Color(hex)
    expect(shown.has(key(r, g, b)), `#${hex.toString(16)}`).toBe(true)
  }
  disposeOwned(mesh)
  glow.dispose()
})

test('freeing a drawn cottage frees what it drew and keeps the model, so the next draws again without asking for it', async () => {
  await buildingModelReady('cottage')
  const glow = new Glow()
  const first = cottage(building, glow, { level: 4, season: 'winter' })
  const freed = freedUnder(first)
  const asked = vi.mocked(modelFiles.fetch).mock.calls.length

  disposeOwned(first)

  expect(new Set([...resourcesOf(first)].filter((resource) => !freed.has(resource)))).toEqual(new Set([PAINTED, glow.hearth, glow.lamp, glow.lantern]))
  const second = cottage(building, glow, { level: 4, season: 'winter' })
  expect(bodyTriangles(second)).toBe(bodyTriangles(first))
  expect(vi.mocked(modelFiles.fetch).mock.calls.length).toBe(asked)
  disposeOwned(second)
  glow.dispose()
})

test('a part of the model the cottage does not draw is never merged, so freeing the drawn cottage frees all it made', async () => {
  await buildingModelReady('cottage')
  const parts = buildingAsset('cottage')?.parts
  if (!parts) throw new Error('no cottage model')
  parts.set('Vent', new THREE.BoxGeometry())
  vi.mocked(mergeGeometries).mockClear()
  const glow = new Glow()

  const model = cottage(building, glow, { level: 4, season: 'summer' })

  const drawn = resourcesOf(model)
  expect(vi.mocked(mergeGeometries).mock.results.filter(({ value }) => !drawn.has(value))).toEqual([])
  parts.delete('Vent')
  disposeOwned(model)
  glow.dispose()
})
