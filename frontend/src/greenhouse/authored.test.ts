import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeAll, expect, test, vi } from 'vitest'
import { buildingAsset, buildingModelReady, PAINTED } from '../farm/buildingModels'
import { Glow } from '../farm/farmModels'
import type { Glows } from '../interior/registry'
import { loadRoomModels } from '../interior/roomModels'
import { createFinishes } from '../interior/shell'
import { demoFarm, fullTrays, server, withGreenhouse } from '../test/handlers'
import { serveModels, withoutModels } from '../test/models'
import { snowedOn } from '../test/snow'
import { SHADOW_ONLY } from '../world/light'
import { GreenhouseOnFarm } from './exterior'
import { displayGreenhouse, furnishGreenhouse, traysIn } from './interior'

const glows: Glows = {
  shade: new THREE.MeshStandardMaterial(),
  ember: new THREE.MeshStandardMaterial(),
  flame: new THREE.MeshBasicMaterial(),
}
const full = withGreenhouse(demoFarm, fullTrays)

const meshes = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part))
  return found
}

// What a model costs each frame: a call and its triangles for each mesh the view draws, and again for each the sun's
// shadow pass draws.
function cost(model: THREE.Object3D) {
  const drawn = meshes(model).flatMap((mesh) => [...(mesh.layers.isEnabled(0) ? [mesh] : []), ...(mesh.castShadow ? [mesh] : [])])
  return { calls: drawn.length, triangles: drawn.reduce((sum, { geometry }) => sum + (geometry.index?.count ?? geometry.attributes.position.count) / 3, 0) }
}

const isGlass = ({ material }: THREE.Mesh) => [material].flat().some((paint) => paint.customProgramCacheKey() === 'greenhouse-glass')

function outside() {
  const greenhouse = new GreenhouseOnFarm(new Glow())
  greenhouse.set(full)
  const [model] = greenhouse.group.children
  return { greenhouse, model }
}
const inside = () => furnishGreenhouse(0, createFinishes(), glows)
const benches = () => displayGreenhouse(traysIn(full, 'summer'), createFinishes()).group

let built: { outside: THREE.Object3D; inside: ReturnType<typeof inside>; benches: THREE.Group }

beforeAll(async () => {
  withoutModels()
  built = { outside: outside().model, inside: inside(), benches: benches() }
  await Promise.all([buildingModelReady('greenhouse'), loadRoomModels()])
  serveModels('models/buildings/', 'models/interiors/')
  server.use(
    http.get('*/models/:folder/:file', ({ params }) =>
      HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/${params.folder}/${params.file}`)).buffer),
    ),
  )
  await Promise.all([buildingModelReady('greenhouse'), loadRoomModels()])
})

test('the authored greenhouse stands where the one built in code stood, painted and cast from its hull, its glass one clear pane', () => {
  const { greenhouse, model } = outside()
  const [was, is] = [cost(built.outside), cost(model)]
  console.info(`[budget] greenhouse outside: ${was.calls} calls and ${was.triangles} triangles built, ${is.calls} and ${is.triangles} authored`)
  const [before, after] = [new THREE.Box3().setFromObject(built.outside), new THREE.Box3().setFromObject(model)]

  expect(is.triangles, 'a model with this little in it is a placeholder').toBeGreaterThan(8000)
  expect(meshes(model).length).toBeLessThanOrEqual(6)
  expect(meshes(model).every(({ name }) => name === 'greenhouse')).toBe(true)
  for (const axis of ['x', 'z'] as const) {
    expect(after.min[axis]).toBeGreaterThan(before.min[axis] - 0.15)
    expect(after.max[axis]).toBeLessThan(before.max[axis] + 0.15)
  }
  expect(Math.abs(after.max.y - before.max.y)).toBeLessThan(0.2)
  const painted = meshes(model).filter(({ material }) => material === PAINTED)
  expect(painted).toHaveLength(2)
  expect(painted.filter((mesh) => mesh.castShadow && mesh.layers.isEnabled(SHADOW_ONLY))).toHaveLength(1)
  const glass = meshes(model).filter(isGlass)
  expect(glass).toHaveLength(1)
  expect(glass[0]).toMatchObject({ castShadow: false, material: { opacity: expect.closeTo(0.14, 2), depthWrite: false, transparent: true } })
  greenhouse.dispose()
})

test('snow lying on the farm lies on its frame and drifts over its glass, and a clear day leaves the glass clear', () => {
  const { greenhouse, model } = outside()
  const [glass] = meshes(model).filter(isGlass)
  const drift = (scene: THREE.Scene) => {
    const [material] = [glass.material].flat()
    const shader = Object.assign(Object.create(null), {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    })
    material.onBeforeCompile(shader, Object.create(THREE.WebGLRenderer.prototype))
    material.onBeforeRender(Object.create(THREE.WebGLRenderer.prototype), scene, new THREE.PerspectiveCamera(), glass.geometry, glass, new THREE.Group())
    return shader.uniforms.uSnow.value
  }

  expect(drift(new THREE.Scene())).toBe(0)
  const { scene, weather } = snowedOn(model)
  expect(drift(scene)).toBeCloseTo(1)
  weather.dispose()
  greenhouse.dispose()
})

test('the trays on its benches are the authored tray, standing where the built ones stood', () => {
  const tray = buildingAsset('greenhouse')?.parts.get('Tray')
  const after = benches()
  const holders = (group: THREE.Group) => group.children.filter(({ name }) => name === 'seed-tray')
  const bounds = (group: THREE.Group) => {
    group.updateMatrixWorld(true)
    return holders(group).map((holder) => new THREE.Box3().setFromObject(holder))
  }

  expect(tray).toBeDefined()
  expect(holders(after).every((holder) => meshes(holder).some(({ geometry }) => geometry === tray))).toBe(true)
  for (const [k, box] of bounds(after).entries()) {
    const was = bounds(built.benches)[k]
    expect(box.min.distanceTo(was.min) + box.max.distanceTo(was.max), `tray ${k}`).toBeLessThan(0.1)
  }
})

test('the greenhouse inside draws its authored fittings, blocking, lighting and keeping stations where the built ones did, under glass never tapped', () => {
  const warn = vi.spyOn(console, 'warn')
  const after = inside()
  const [was, is] = [cost(built.inside.group), cost(after.group)]
  console.info(`[budget] greenhouse fittings: ${was.calls} calls and ${was.triangles} triangles built, ${is.calls} and ${is.triangles} authored`)

  expect(is, 'the fittings are still the ones built in code').not.toEqual(was)
  expect({ ...after, group: null, glazing: null }).toEqual({ ...built.inside, group: null, glazing: null })
  expect(is.triangles, 'fittings with this little in them are a placeholder').toBeGreaterThan(8000)
  expect(warn).not.toHaveBeenCalled()

  const glazing = after.glazing ?? new THREE.Group()
  const glass = meshes(glazing).filter(isGlass)
  expect(glass).toHaveLength(1)
  expect(glass[0].castShadow).toBe(false)
  expect(new THREE.Box3().setFromObject(glass[0]).max.y).toBeGreaterThan(3.2)
  expect(meshes(glazing).length).toBeGreaterThan(1)
  const hits: THREE.Intersection[] = []
  const raycaster = new THREE.Raycaster(new THREE.Vector3(3.5, 10, 2.5), new THREE.Vector3(0, -1, 0))
  for (const mesh of meshes(glazing)) mesh.raycast(raycaster, hits)
  expect(hits).toEqual([])

  const shades = new THREE.Box3()
  for (const mesh of meshes(after.group)) if (mesh.material === glows.shade) shades.expandByObject(mesh)
  for (const { x, y, z } of after.lamps) expect(shades.containsPoint(new THREE.Vector3(x, y + 0.1, z)), `a shade lights at ${x}`).toBe(true)
  warn.mockRestore()
})

test('nothing on its benches stands above their tops, so the trays lie flat on them', () => {
  const { group } = inside()
  group.updateMatrixWorld(true)
  const top = (x: number, z: number) => {
    const [hit] = new THREE.Raycaster(new THREE.Vector3(x, 1.5, z), new THREE.Vector3(0, -1, 0)).intersectObject(group)
    return hit?.point.y ?? 0
  }

  for (const [x, z] of [[0.98, 0.52], [2.66, 0.4], [4.34, 0.6], [6.02, 0.52], [0.52, 1.86], [0.52, 3.54], [6.48, 1.86], [6.48, 3.54]])
    expect(top(x, z), `bench at ${x}, ${z}`).toBeCloseTo(0.838, 1)
})
