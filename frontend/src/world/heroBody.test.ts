import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeEach, expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { heroFiles } from '../test/hero'
import { serveModels } from '../test/models'
import type { Hero } from './hero'

beforeEach(() => serveModels('models/hero/'))

// The gardener's modules afresh, his sculpted file not yet loaded, asking the test's server for it.
async function fresh() {
  vi.resetModules()
  return import('./hero')
}

// The shipped file with one joint moved off its rest.
function withMovedBone() {
  const glb = new Uint8Array(readFileSync('public/models/hero/hero.glb')).buffer
  const view = new DataView(glb)
  const length = view.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, length)))
  json.nodes.find(({ name }: { name: string }) => name === 'shin1').translation[1] -= 0.03
  const text = new TextEncoder().encode(JSON.stringify(json).padEnd(length, ' '))
  expect(text.length).toBe(length)
  new Uint8Array(glb, 20, length).set(text)
  return glb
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

    expect(triangles(mesh)).toBeLessThan(30_000)
    expect(triangles(mesh)).toBeGreaterThan(triangles(sculpted(shaven)))
    expect(sculpted(again).geometry, 'every gardener in one look draws from one mesh').toBe(mesh.geometry)
    expect(sculpted(again).skeleton, 'each on his own skeleton').not.toBe(mesh.skeleton)
    const { min, max } = reach(bearded)
    expect(min.y).toBeGreaterThan(-0.02)
    expect(max.y, 'a grown man as tall as the camera frames').toBeGreaterThan(1.45)
    expect(max.y).toBeLessThan(1.56)
  }
})

test('a file whose skeleton is not the one the poses drive is refused, and he is built in code', async () => {
  server.use(http.get('*/models/hero/hero.glb', () => HttpResponse.arrayBuffer(withMovedBone())), heroFiles())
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

test('walking bends a knee and keeps his feet on the ground, watering lifts the can and waving puts it away', async () => {
  server.use(heroFiles())
  const { buildHero } = await fresh()
  const [idle, walking, watering, waving] = await Promise.all([0, 1, 2, 3].map(() => buildHero({ outfit: 'gardening', beard: true })))
  walking.play('walk')
  watering.play('water')
  waving.play('wave')
  const knees: number[] = []
  const spout = (hero: Hero) => bone(sculpted(hero), 'can').getWorldPosition(new THREE.Vector3())
  for (let k = 0; k < 40; k++) {
    for (const hero of [idle, walking, watering, waving]) hero.update(0.05)
    knees.push(bone(sculpted(walking), 'shin1').rotation.x, bone(sculpted(walking), 'shin-1').rotation.x)
    if (k === 20) {
      for (const hero of [idle, watering]) hero.object.updateMatrixWorld(true)
      expect(spout(watering).y).toBeGreaterThan(spout(idle).y + 0.1)
      expect(spout(watering).z).toBeGreaterThan(spout(idle).z + 0.2)
      expect(bone(sculpted(waving), 'can').scale.x).toBeLessThan(0.01)
      expect(reach(waving).max.y, 'a hand over his head').toBeGreaterThan(reach(idle).max.y + 0.02)
    }
    if (k > 10) {
      const { min } = reach(walking)
      expect(min.y, 'a foot on the ground through the stride').toBeLessThan(0.03)
      expect(min.y, 'and never under it').toBeGreaterThan(-0.03)
    }
  }

  expect(Math.max(...knees)).toBeGreaterThan(0.5)
  expect(Math.min(...knees)).toBeGreaterThanOrEqual(0)
  expect(bone(sculpted(idle), 'shin1').rotation.x).toBe(0)
  expect(bone(sculpted(idle), 'can').scale.x).toBe(1)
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
