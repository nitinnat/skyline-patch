import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { assert, expect, test } from 'vitest'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { addHens, buildHen, loadHenModel } from './henBody'
import type { Hen, HenMode } from './hens'

const file = () => new Uint8Array(readFileSync('public/models/hen/hen.glb')).buffer
const serve = () => {
  serveModels('models/hen/')
  server.use(http.get('*/models/hen/hen.glb', () => HttpResponse.arrayBuffer(file())))
}

async function authored() {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file(), '')
  const mesh = scene.getObjectByName('Hen')
  assert(mesh instanceof THREE.SkinnedMesh)
  return mesh
}

const hen = (mode: HenMode): Hen => ({
  x: 0, y: 0, z: 0, heading: 0, mode, goal: 'free', route: [], wait: 0, time: 1, stride: 0, speed: 0.32, seed: 0.3,
})

// The box round the hen's drawn skin and where her head and feet are, after she has held `mode` for two seconds.
function holds(mode: HenMode, geometry: THREE.BufferGeometry) {
  const body = buildHen(geometry, new THREE.MeshStandardMaterial())
  const state = hen(mode)
  const feet: number[] = []
  for (let t = 0; t < 2; t += 0.05) {
    state.stride += state.speed * 0.05
    body.pose(state, 0.05, t)
    body.object.updateMatrixWorld(true)
    const mesh = body.object.children[0]
    assert(mesh instanceof THREE.SkinnedMesh)
    feet.push(mesh.skeleton.getBoneByName('foot1')!.getWorldPosition(new THREE.Vector3()).y)
  }
  const mesh = body.object.children[0]
  assert(mesh instanceof THREE.SkinnedMesh)
  const box = new THREE.Box3()
  const at = new THREE.Vector3()
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) box.expandByPoint(mesh.getVertexPosition(i, at).applyMatrix4(mesh.matrixWorld))
  const head = mesh.skeleton.getBoneByName('head')!.getWorldPosition(new THREE.Vector3())
  body.dispose()
  return { box, head, feet }
}

test('the authored hen is rigged on the skeleton the poses drive, every bone at its rest', async () => {
  const mesh = await authored()
  const body = buildHen(mesh.geometry, new THREE.MeshStandardMaterial())
  const drawn = body.object.children[0]
  assert(drawn instanceof THREE.SkinnedMesh)
  const rest = (bones: THREE.Bone[]) =>
    Object.fromEntries(bones.map((bone) => [bone.name, [...bone.position.toArray().map((x) => x.toFixed(4)), bone.quaternion.angleTo(new THREE.Quaternion()).toFixed(4)]]))

  expect(rest(mesh.skeleton.bones)).toEqual(rest(drawn.skeleton.bones))
  expect(mesh.geometry.index!.count / 3).toBeLessThan(6000)
  body.dispose()
})

test('she walks on her feet, pecks with her beak to the ground and settles down low to roost', async () => {
  const { geometry } = await authored()
  const stand = holds('stand', geometry)
  const walk = holds('walk', geometry)
  const peck = holds('peck', geometry)
  const roost = holds('settle', geometry)

  for (const { box } of [stand, walk, peck]) expect(box.min.y).toBeGreaterThan(-0.01)
  expect(stand.box.min.y).toBeLessThan(0.01)
  expect(Math.max(...walk.feet) - Math.min(...walk.feet)).toBeGreaterThan(0.02)
  expect(Math.max(...stand.feet) - Math.min(...stand.feet)).toBeLessThan(0.002)
  expect(peck.head.y).toBeLessThan(stand.head.y - 0.12)
  expect(peck.box.min.y).toBeLessThan(0.03)
  expect(roost.box.max.y).toBeLessThan(stand.box.max.y - 0.07)
  expect(roost.box.min.y).toBeGreaterThan(-0.01)
})

test('each placed henhouse gets its four hens once the authored hen has loaded, and they go with the scene', async () => {
  serve()
  await loadHenModel()
  const scene = new THREE.Scene()
  const hens = addHens(scene)
  hens.inhabit([{ x: 4, z: 4, yaw: 0 }])

  const group = scene.getObjectByName('hens')!
  expect(group.children.filter(({ name }) => name === 'hen')).toHaveLength(4)
  expect(hens.hens).toHaveLength(4)
  hens.inhabit([])
  expect(group.children).toHaveLength(0)

  hens.dispose()
  expect(scene.getObjectByName('hens')).toBeUndefined()
})
