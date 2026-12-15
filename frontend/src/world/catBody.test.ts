import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { assert, expect, test, vi } from 'vitest'
import { catFiles } from '../test/cat'
import { server } from '../test/handlers'
import { createCat } from './cat'
import type { CatBody } from './catBody'

const file = () => new Uint8Array(readFileSync('public/models/cat/cat.glb')).buffer

// The cat's module afresh, the authored cat not yet loaded, asking the test's server for its file.
async function fresh() {
  vi.resetModules()
  return import('./catBody')
}
const answer = (body: () => Response) => server.use(http.get('*/models/cat/cat.glb', body))
const missing = () => answer(() => new HttpResponse(null, { status: 404 }))

// The shipped file with one joint moved off its rest.
function withMovedBone() {
  const glb = file()
  const view = new DataView(glb)
  const length = view.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, length)))
  json.nodes.find(({ name }: { name: string }) => name === 'shin1').translation[1] -= 0.03
  const text = new TextEncoder().encode(JSON.stringify(json).padEnd(length, ' '))
  expect(text.length).toBe(length)
  new Uint8Array(glb, 20, length).set(text)
  return glb
}

const skinned = (cat: CatBody) => {
  const meshes = cat.object.children.filter((child) => child instanceof THREE.SkinnedMesh)
  expect(meshes).toHaveLength(1)
  return meshes[0]
}
const triangles = (mesh: THREE.Mesh) => (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3

test('a cat that goes frees the bone texture the renderer made for its skeleton', async () => {
  missing()
  const { buildCat, loadCatModel } = await fresh()
  const cat = buildCat()
  await loadCatModel()
  const bones = skinned(cat).skeleton.computeBoneTexture().boneTexture
  const freed = vi.fn()
  bones!.addEventListener('dispose', freed)

  cat.dispose()

  expect(freed).toHaveBeenCalledOnce()
})

test('the authored file is rigged on the skeleton the poses drive, every bone at its rest', async () => {
  missing()
  const { buildCat, loadCatModel } = await fresh()
  const built = buildCat()
  await loadCatModel()
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file(), '')
  const authored = scene.getObjectByName('Cat')
  assert(authored instanceof THREE.SkinnedMesh)
  const rest = (bones: THREE.Bone[]) =>
    Object.fromEntries(bones.map((bone) => [bone.name, [...bone.position.toArray().map((x) => x.toFixed(4)), bone.quaternion.angleTo(new THREE.Quaternion()).toFixed(4)]]))

  expect(rest(authored.skeleton.bones)).toEqual(rest(skinned(built).skeleton.bones))
  built.dispose()
})

// The pose a cat holds after two seconds in each mode, as the box round its drawn skin.
function holds(cat: CatBody) {
  const farm = createCat({ sunny: [{ x: 0, y: 0, z: 0 }], porch: { x: 0, y: 0, z: 0 }, route: () => null }, () => 0.5)
  const mesh = skinned(cat)
  const at = new THREE.Vector3()
  return (['walk', 'sit', 'loaf', 'nap', 'stretch'] as const).map((mode) => {
    Object.assign(farm.cat, { mode, speed: 0.4, stride: 0.3, time: 0.9 })
    for (let t = 0; t < 2; t += 0.1) cat.pose(farm.cat, 0.1, t)
    cat.object.updateMatrixWorld(true)
    const box = new THREE.Box3()
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) box.expandByPoint(mesh.getVertexPosition(i, at).applyMatrix4(mesh.matrixWorld))
    return { mode, box }
  })
}

test('until its file loads the cat is built in code and the next cat asks again; the authored one then holds every pose on no more triangles', async () => {
  missing()
  const { buildCat, loadCatModel } = await fresh()
  const built = buildCat()
  await loadCatModel()
  server.use(catFiles())
  await loadCatModel()
  const [authored, next] = [buildCat(), buildCat()]

  expect(skinned(authored).geometry).not.toBe(skinned(built).geometry)
  expect(skinned(authored).geometry, 'every cat drawn from the one authored mesh').toBe(skinned(next).geometry)
  console.info(`[catBody] ${triangles(skinned(built))} triangles built in code, ${triangles(skinned(authored))} authored`)
  expect(triangles(skinned(authored))).toBeLessThanOrEqual(triangles(skinned(built)))
  const before = holds(built)
  holds(authored).forEach(({ mode, box }, i) => {
    for (const end of ['min', 'max'] as const)
      for (const axis of ['x', 'y', 'z'] as const) expect(Math.abs(box[end][axis] - before[i].box[end][axis]), `${mode} ${end} ${axis}`).toBeLessThan(0.04)
  })
  for (const cat of [built, authored, next]) cat.dispose()
})

test('a file whose skeleton is not the one the poses drive is refused, and the cat is built in code', async () => {
  missing()
  const { buildCat, loadCatModel } = await fresh()
  const built = buildCat()
  await loadCatModel()
  answer(() => HttpResponse.arrayBuffer(withMovedBone()))
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await loadCatModel()
  const cat = buildCat()

  expect(warn).toHaveBeenCalledWith('[catBody] Could not load the cat', expect.objectContaining({ message: expect.stringMatching(/not rigged/) }))
  expect(triangles(skinned(cat)), 'the cat built in code').toBe(triangles(skinned(built)))
  for (const body of [built, cat]) body.dispose()
})

test('an authored cat that goes frees its skeleton but leaves the mesh the next cat draws from', async () => {
  server.use(catFiles())
  const { buildCat, loadCatModel } = await fresh()
  await loadCatModel()
  const cat = buildCat()
  const mesh = skinned(cat)
  const bones = mesh.skeleton.computeBoneTexture().boneTexture
  const [freedBones, freedMesh] = [vi.fn(), vi.fn()]
  bones!.addEventListener('dispose', freedBones)
  mesh.geometry.addEventListener('dispose', freedMesh)

  cat.dispose()

  expect(freedBones).toHaveBeenCalledOnce()
  expect(freedMesh).not.toHaveBeenCalled()
})
