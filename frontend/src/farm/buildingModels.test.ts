import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeEach, expect, test, vi } from 'vitest'
import { demoFarm, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { snowedOn, snowOn } from '../test/snow'
import { SHADOW_ONLY } from '../world/light'
import { finishMaterial } from '../world/plants/kit'
import { authoredBuilding, buildingModelReady, PAINTED } from './buildingModels'
import { buildingModel, Glow } from './farmModels'
import { planFarm } from './farmPlan'

const AUTHORED = ['shed', 'shop'] as const
const file = (name: string) => new Uint8Array(readFileSync(`public/models/buildings/${name}.glb`)).buffer

beforeEach(() => {
  serveModels('models/buildings/')
  server.use(http.get('*/models/buildings/:file', ({ params }) => HttpResponse.arrayBuffer(file(String(params.file).replace('.glb', '')))))
})

const meshes = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part))
  return found
}

// What a building costs each frame: a call and its triangles for each mesh the view draws, and again for each the
// sun's shadow pass draws.
function cost(model: THREE.Object3D) {
  const drawn = meshes(model).flatMap((mesh) => [...(mesh.layers.isEnabled(0) ? [mesh] : []), ...(mesh.castShadow ? [mesh] : [])])
  const triangles = drawn.reduce((sum, { geometry }) => sum + (geometry.index?.count ?? geometry.attributes.position.count) / 3, 0)
  return { calls: drawn.length, triangles }
}

const painted = (model: THREE.Object3D, material: THREE.Material) => meshes(model).filter((mesh) => mesh.material === material)
const lights = (model: THREE.Object3D) => model.children.filter((child) => child instanceof THREE.PointLight)

test.each(AUTHORED)('the authored %s stands where the one built in code stood and costs no more to draw', async (name) => {
  expect(new TextDecoder().decode(file(name))).toContain('meshopt_compression')
  const building = planFarm(demoFarm).buildings.find((planned) => planned.name === name)
  if (!building) throw new Error(`The farm plans no ${name}`)
  const glow = new Glow()
  const sign = vi.fn((_text: string, w: number, h: number) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial()))
  const built = buildingModel(building, glow, sign)
  sign.mockClear()

  await buildingModelReady(name)
  const authored = authoredBuilding(name, glow, sign)
  if (!authored) throw new Error(`The ${name} did not load`)

  const [before, after] = [cost(built), cost(authored)]
  console.info(`[budget] ${name}: ${before.calls} calls and ${before.triangles} triangles built in code, ${after.calls} and ${after.triangles} authored`)
  expect(after.calls).toBeLessThanOrEqual(before.calls)
  expect(after.triangles).toBeLessThanOrEqual(before.triangles)
  expect(after.triangles, 'a model with this little in it is a placeholder').toBeGreaterThan(2500)

  const [was, is] = [new THREE.Box3().setFromObject(built), new THREE.Box3().setFromObject(authored)]
  expect(is.min.x).toBeGreaterThan(was.min.x - 0.05)
  expect(is.max.x).toBeLessThan(was.max.x + 0.05)
  expect(is.min.z).toBeGreaterThan(was.min.z - 0.05)
  expect(is.max.z, 'only what the old one hung over the grass in front may reach past its own tiles').toBeLessThan(Math.max(was.max.z, building.d / 2) + 0.05)
  expect(Math.abs(is.max.y - was.max.y)).toBeLessThan(0.1)

  expect(painted(authored, PAINTED)).toHaveLength(2)
  expect(painted(authored, PAINTED).filter((mesh) => mesh.castShadow && mesh.layers.isEnabled(SHADOW_ONLY))).toHaveLength(1)
  expect(painted(authored, glow.window)).toHaveLength(1)
  expect(painted(authored, glow.lamp)).toHaveLength(1)
  expect(lights(authored), 'its lantern lights the ground by its door').toHaveLength(1)
  if (name === 'shop') {
    expect(sign).toHaveBeenCalledExactlyOnceWith('Shop', expect.closeTo(2.1, 2), expect.closeTo(0.4, 2))
    const plate = sign.mock.results[0].value
    expect(plate.parent).toBe(authored)
    expect(plate.position.x).toBeCloseTo(building.door, 2)
    expect(plate.position.y).toBeGreaterThan(2.2)
    expect(plate.position.z).toBeGreaterThan(building.d / 2 - 0.3)
  } else expect(sign).not.toHaveBeenCalled()
  glow.dispose()
})

// Where a model file puts the node named `node`.
function anchor(name: string, node: string): number[] {
  const bytes = new Uint8Array(file(name))
  const length = new DataView(bytes.buffer).getUint32(12, true)
  const { nodes } = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)))
  return nodes.find((found: { name?: string }) => found.name === node).translation
}

test.each(AUTHORED)("the authored %s has its door where the plan puts the building's door, in its front wall", (name) => {
  const building = planFarm(demoFarm).buildings.find((planned) => planned.name === name)
  if (!building) throw new Error(`The farm plans no ${name}`)

  const [x, y, z] = anchor(name, 'Door')

  expect(x).toBeCloseTo(building.door, 3)
  expect(y).toBeCloseTo(0, 3)
  expect(z).toBeCloseTo(building.d / 2 - 0.3, 3)
})

test.each(AUTHORED)('snow lies deeper on the authored %s than on the plants beside it, so its roof reads white', async (name) => {
  const glow = new Glow()
  await buildingModelReady(name)
  const authored = authoredBuilding(name, glow, () => new THREE.Mesh())
  if (!authored) throw new Error(`The ${name} did not load`)
  const plant = new THREE.Mesh(new THREE.BoxGeometry(), finishMaterial('matte'))
  const { scene, weather } = snowedOn(authored, plant)

  const [body] = painted(authored, PAINTED)
  expect(snowOn(body, scene)).toBeGreaterThan(0.9)
  expect(snowOn(plant, scene)).toBeCloseTo(0.65)
  weather.dispose()
  glow.dispose()
})
