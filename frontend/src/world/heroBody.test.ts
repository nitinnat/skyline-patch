import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeEach, expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { heroFiles } from '../test/hero'
import { serveModels } from '../test/models'
import type { Hero } from './hero'
import { SEEN_THROUGH } from './heroBody'

beforeEach(() => serveModels('models/hero/'))

// The gardener's modules afresh, his sculpted file not yet loaded, asking the test's server for it.
async function fresh() {
  vi.resetModules()
  return import('./hero')
}

interface Node {
  name: string
  translation: number[]
  scale?: number[]
}

// The shipped file with one of its nodes changed.
function changed(name: string, change: (node: Node) => void) {
  const glb = new Uint8Array(readFileSync('public/models/hero/hero.glb'))
  const length = new DataView(glb.buffer).getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + length)))
  change(json.nodes.find((node: Node) => node.name === name))
  const text = JSON.stringify(json)
  const chunk = new TextEncoder().encode(text.padEnd(Math.ceil(text.length / 4) * 4, ' '))
  const out = new Uint8Array(glb.length - length + chunk.length)
  out.set(glb.subarray(0, 20))
  out.set(chunk, 20)
  out.set(glb.subarray(20 + length), 20 + chunk.length)
  const header = new DataView(out.buffer)
  header.setUint32(8, out.length, true)
  header.setUint32(12, chunk.length, true)
  return out.buffer
}

const drawn = (hero: Hero) => {
  const meshes: THREE.Mesh[] = []
  hero.object.traverse((part) => part instanceof THREE.Mesh && meshes.push(part))
  return meshes
}
const sculpted = (hero: Hero) => {
  const meshes = drawn(hero).filter((mesh) => mesh instanceof THREE.SkinnedMesh)
  expect(meshes, 'he is one skinned mesh').toHaveLength(1)
  return meshes[0]
}
const triangles = (mesh: THREE.Mesh) => (mesh.geometry.index?.count ?? 0) / 3
const bone = (mesh: THREE.SkinnedMesh, name: string) => mesh.skeleton.getBoneByName(name) ?? new THREE.Bone()

// The lowest and highest his skin reaches, in his own frame, as he is posed now.
function reach(hero: Hero) {
  const mesh = sculpted(hero)
  hero.object.updateMatrixWorld(true)
  const at = new THREE.Vector3()
  const box = new THREE.Box3()
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) box.expandByPoint(mesh.getVertexPosition(i, at))
  return box
}

test('the sculpted gardener is one skinned mesh in every outfit, the beard an option, far lighter than the one built in code', async () => {
  server.use(heroFiles())
  const { buildHero } = await fresh()
  for (const outfit of ['everyday', 'weekend', 'gardening'] as const) {
    const [bearded, shaven, again] = await Promise.all([true, false, true].map((beard) => buildHero({ outfit, beard })))
    const mesh = sculpted(bearded)
    console.info(`[heroBody] ${outfit}: ${triangles(mesh)} triangles bearded, ${triangles(sculpted(shaven))} shaven`)

    expect(triangles(mesh), 'well inside his 30,000 cap').toBeLessThan(27_500)
    expect(triangles(mesh)).toBeGreaterThan(triangles(sculpted(shaven)))
    expect(sculpted(again).geometry, 'every gardener in one look draws from one mesh').toBe(mesh.geometry)
    expect(sculpted(again).skeleton, 'each on his own skeleton').not.toBe(mesh.skeleton)
    const { min, max } = reach(bearded)
    expect(min.y).toBeGreaterThan(-0.02)
    expect(max.y, 'a grown man as tall as the camera frames').toBeGreaterThan(1.45)
    expect(max.y).toBeLessThan(1.56)
  }
})

test.each<[string, string, (node: Node) => void]>([
  ['a joint moved off its rest', 'shin1', (node) => (node.translation[1] -= 0.03)],
  ['a joint scaled', 'forearm-1', (node) => (node.scale = [1.2, 1.2, 1.2])],
  ['its mesh moved off the skeleton', 'Everyday', (node) => (node.translation = [0, 0.1, 0])],
])('a file with %s is refused, and he is built in code', async (_fault, name, change) => {
  server.use(http.get('*/models/hero/hero.glb', () => HttpResponse.arrayBuffer(changed(name, change))), heroFiles())
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { buildHero } = await fresh()

  const hero = await buildHero({ outfit: 'gardening', beard: true })

  expect(warn).toHaveBeenCalledWith('[heroBody] Could not load the gardener', expect.objectContaining({ message: expect.stringMatching(/not rigged/) }))
  expect(drawn(hero).length, 'the figure built in code, part by part').toBeGreaterThan(20)
})

test('without his file he is built in code and nothing is logged; the next gardener asks for it again', async () => {
  const warn = vi.spyOn(console, 'warn')
  server.use(http.get('*/models/hero/hero.glb', () => new HttpResponse(null, { status: 404 })), heroFiles())
  const { buildHero } = await fresh()
  const built = await buildHero({ outfit: 'everyday', beard: true })
  server.use(heroFiles())
  const next = await buildHero({ outfit: 'everyday', beard: true })

  expect(drawn(built).length).toBeGreaterThan(20)
  expect(drawn(next), 'the sculpted one, whole').toHaveLength(1)
  expect(warn).not.toHaveBeenCalled()
})

test('walking bends a knee and never sinks a foot, watering lifts the can and tips its spout down, waving raises the free hand and keeps the can', async () => {
  server.use(heroFiles())
  const { buildHero } = await fresh()
  const [idle, walking, watering, waving] = await Promise.all([0, 1, 2, 3].map(() => buildHero({ outfit: 'gardening', beard: true })))
  walking.play('walk')
  watering.play('water')
  waving.play('wave')
  const knees: number[] = []
  const lowest: number[] = []
  const spout = (hero: Hero) => bone(sculpted(hero), 'can').getWorldPosition(new THREE.Vector3())
  // How steeply the spout climbs from the can to its rose: under zero, water runs out of it.
  const climb = (hero: Hero) => new THREE.Vector3(0, 0.11, 0.135).normalize().transformDirection(bone(sculpted(hero), 'can').matrixWorld).y
  for (let k = 0; k < 40; k++) {
    for (const hero of [idle, walking, watering, waving]) hero.update(0.05)
    knees.push(bone(sculpted(walking), 'shin1').rotation.x, bone(sculpted(walking), 'shin-1').rotation.x)
    if (k === 20) {
      for (const hero of [idle, watering]) hero.object.updateMatrixWorld(true)
      expect(spout(watering).y).toBeGreaterThan(spout(idle).y + 0.1)
      expect(spout(watering).z).toBeGreaterThan(spout(idle).z + 0.2)
      expect(climb(idle), 'carried, the spout points up').toBeGreaterThan(0.5)
      expect(climb(watering), 'pouring, it points down').toBeLessThan(-0.2)
      for (const hero of [idle, waving]) expect(bone(sculpted(hero), 'fingers-1').rotation.z, 'his fingers closed on the handle').toBeGreaterThan(1)
      expect(spout(waving).distanceTo(spout(idle)), 'the can hangs where it did').toBeLessThan(0.01)
    }
    if (k > 10) lowest.push(reach(walking).min.y)
  }

  expect(Math.min(...lowest), 'a foot comes down to the ground').toBeLessThan(0.01)
  expect(Math.min(...lowest), 'and never under it').toBeGreaterThan(-0.03)
  expect(Math.max(...lowest), 'between footfalls he is off it').toBeGreaterThan(0.02)
  expect(Math.max(...knees)).toBeGreaterThan(0.5)
  expect(Math.min(...knees)).toBeGreaterThanOrEqual(0)
  expect(bone(sculpted(idle), 'shin1').rotation.x).toBe(0)
  expect(bone(sculpted(idle), 'can').scale.x).toBe(1)
})

test('his wave is a bent elbow and an open palm toward whoever he greets, never a straight arm held out', async () => {
  server.use(heroFiles())
  const { buildHero } = await fresh()
  const { ACTION_SECONDS } = await import('./heroAnim')
  const hero = await buildHero({ outfit: 'everyday', beard: true })
  const mesh = sculpted(hero)
  const joint = (name: string) => bone(mesh, name).getWorldPosition(new THREE.Vector3())
  hero.play('wave')
  const raised: number[] = []
  const hands: number[] = []
  for (let since = 0; since < ACTION_SECONDS.wave + 0.4; since += 0.02) {
    hero.update(0.02)
    hero.object.updateMatrixWorld(true)
    const [shoulder, elbow, wrist] = ['arm1', 'forearm1', 'hand1'].map(joint)
    const lift = elbow.clone().sub(shoulder).normalize().y
    const bend = elbow.clone().sub(shoulder).angleTo(wrist.clone().sub(elbow))
    if (lift > -0.9) expect(bend, `the elbow is bent while the arm is ${lift.toFixed(2)} up`).toBeGreaterThan(0.9)
    if (wrist.y > shoulder.y) {
      raised.push(bend)
      hands.push(wrist.x)
      expect(bend).toBeGreaterThan(1)
      expect(new THREE.Vector3(-1, 0, 0).transformDirection(bone(mesh, 'hand1').matrixWorld).z, 'his palm faces forward').toBeGreaterThan(0.85)
    }
    expect(joint('arm-1').distanceTo(joint('hand-1')), 'the arm with the can hangs as it did').toBeGreaterThan(0.4)
    expect(bone(mesh, 'can').scale.x).toBe(1)
  }
  expect(raised.length, 'the hand is up for most of the clip').toBeGreaterThan(40)
  expect(Math.max(...hands) - Math.min(...hands), 'and rocks from side to side').toBeGreaterThan(0.06)
  expect(joint('hand1').y, 'then comes down').toBeLessThan(joint('forearm1').y)
})

test('while something stands in front of him he shows through it: a stippled twin on his own skeleton, drawn just before him and only where he lies behind', async () => {
  server.use(heroFiles())
  const { buildHero } = await fresh()
  const hero = await buildHero({ outfit: 'everyday', beard: true })
  const scene = new THREE.Scene().add(hero.object)
  const mesh = sculpted(hero)
  const skinned = () => {
    const found: THREE.SkinnedMesh[] = []
    hero.object.traverse((part) => part instanceof THREE.SkinnedMesh && found.push(part))
    return found
  }
  const render = () => mesh.onBeforeRender(Object.create(THREE.WebGLRenderer.prototype), scene, new THREE.PerspectiveCamera(), mesh.geometry, mesh.material, new THREE.Group())

  render()
  expect(skinned(), 'none until something stands in front of him').toEqual([mesh])

  scene.userData.behind = true
  render()
  const twin = skinned().find((part) => part !== mesh) ?? mesh
  const drawnAs = twin.parent ?? twin
  expect(twin).not.toBe(mesh)
  expect(drawnAs.visible).toBe(true)
  expect([twin.geometry, twin.skeleton]).toEqual([mesh.geometry, mesh.skeleton])
  expect(twin.material).toMatchObject({ depthFunc: THREE.GreaterDepth, depthWrite: false, alphaHash: true })
  expect(drawnAs).toBeInstanceOf(THREE.Group)
  expect(drawnAs.renderOrder, 'after the pots in front of him, before the rest of the scene').toBe(SEEN_THROUGH + 1)
  expect(twin.castShadow).toBe(false)

  scene.userData.behind = false
  render()
  expect(drawnAs.visible).toBe(false)
})

test('a gardener taken out of his scene frees his skeleton but leaves the mesh the next one draws from', async () => {
  server.use(heroFiles())
  const { buildHero } = await fresh()
  const hero = await buildHero({ outfit: 'weekend', beard: false })
  const scene = new THREE.Scene().add(hero.object)
  const mesh = sculpted(hero)
  const [freedBones, freedMesh] = [vi.fn(), vi.fn()]
  mesh.skeleton.computeBoneTexture().boneTexture?.addEventListener('dispose', freedBones)
  mesh.geometry.addEventListener('dispose', freedMesh)

  scene.remove(hero.object)

  expect(freedBones).toHaveBeenCalledOnce()
  expect(freedMesh).not.toHaveBeenCalled()
})
