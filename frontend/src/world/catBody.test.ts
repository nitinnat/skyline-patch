import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { assert, expect, test, vi } from 'vitest'
import { catFiles } from '../test/cat'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { createCat } from './cat'
import { buildCat, loadCatModel } from './catBody'

const file = () => new Uint8Array(readFileSync('public/models/cat/cat.glb')).buffer
const serveCat = () => {
  serveModels('models/cat/')
  server.use(catFiles())
}
const skinned = (cat: ReturnType<typeof buildCat>) => {
  const meshes = cat.object.children.filter((child) => child instanceof THREE.SkinnedMesh)
  expect(meshes).toHaveLength(1)
  return meshes[0]
}
const triangles = (mesh: THREE.Mesh) => (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3

test('a cat that goes frees the bone texture the renderer made for its skeleton', () => {
  const cat = buildCat()
  const bones = skinned(cat).skeleton.computeBoneTexture().boneTexture
  const freed = vi.fn()
  bones!.addEventListener('dispose', freed)

  cat.dispose()

  expect(freed).toHaveBeenCalledOnce()
})

test('the authored file is rigged on the skeleton the poses drive, every bone at its rest', async () => {
  const built = buildCat()
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file(), '')
  const authored = scene.getObjectByName('Cat')
  assert(authored instanceof THREE.SkinnedMesh)
  const rest = (bones: THREE.Bone[]) =>
    Object.fromEntries(bones.map((bone) => [bone.name, [...bone.position.toArray().map((x) => x.toFixed(4)), bone.quaternion.angleTo(new THREE.Quaternion()).toFixed(4)]]))

  expect(rest(authored.skeleton.bones)).toEqual(rest(skinned(built).skeleton.bones))
  built.dispose()
})

// The pose a cat holds after two seconds in each mode, as the box round its drawn skin.
function holds(cat: ReturnType<typeof buildCat>) {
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

// The authored cat, once loaded, is kept for the page, so this runs before any test that loads it.
test('until its file loads the cat is built in code and the next cat asks again; the authored one then holds every pose on no more triangles', async () => {
  const built = buildCat()
  await loadCatModel()
  serveCat()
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

test('an authored cat that goes frees its skeleton but leaves the mesh the next cat draws from', async () => {
  serveCat()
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
