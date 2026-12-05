import * as THREE from 'three'
import { afterEach, expect, test, vi } from 'vitest'
import { buildDrift, type DriftOptions } from './drift'

const sources = [
  { x: 4, z: 4, scale: 1 },
  { x: 10, z: 4, scale: 1.1 },
]
const options: DriftOptions = {
  shape: 'leaf',
  colors: [0xc8661c, 0xa63a1c],
  falling: 20,
  resting: 50,
  size: 0.25,
  spots: [{ x: 6, y: 8 }],
  scattered: 10,
  onGround: (_x, z) => z >= 2,
}
const reduce = (on: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: on && query.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
const at = (mesh: THREE.InstancedMesh, i: number) => {
  const m = new THREE.Matrix4()
  mesh.getMatrixAt(i, m)
  return new THREE.Vector3().setFromMatrixPosition(m)
}

afterEach(() => vi.unstubAllGlobals())

test('fallen leaves lie on the ground where it is allowed and the falling ones move', () => {
  reduce(false)
  const drift = buildDrift(sources, options)
  const { mesh } = drift
  expect(mesh.count).toBe(80)
  for (let i = 20; i < mesh.count; i++) {
    const p = at(mesh, i)
    expect(p.y).toBeLessThan(0.03)
    expect(p.z).toBeGreaterThanOrEqual(2)
  }
  const before = at(mesh, 3)
  drift.tick(1.5)
  expect(at(mesh, 3).distanceTo(before)).toBeGreaterThan(0.01)
  expect(at(mesh, 3).y).toBeGreaterThan(0)
  drift.dispose()
})

test('the same trees shed the same leaves after a reload', () => {
  reduce(false)
  const a = buildDrift(sources, options)
  const b = buildDrift(sources, options)
  expect(Array.from(b.mesh.instanceMatrix.array)).toEqual(Array.from(a.mesh.instanceMatrix.array))
  expect(Array.from(b.mesh.instanceColor?.array ?? [])).toEqual(Array.from(a.mesh.instanceColor?.array ?? []))
})

test('with reduced motion nothing falls, only the fallen lie, and ticking changes nothing', () => {
  reduce(true)
  const drift = buildDrift(sources, options)
  expect(drift.mesh.count).toBe(60)
  const before = Array.from(drift.mesh.instanceMatrix.array)
  drift.tick(3)
  expect(Array.from(drift.mesh.instanceMatrix.array)).toEqual(before)
})

test('dispose frees the geometry, material and instances and leaves the scene', () => {
  reduce(false)
  const drift = buildDrift(sources, options)
  const scene = new THREE.Scene().add(drift.mesh)
  const freed = vi.fn()
  drift.mesh.geometry.addEventListener('dispose', freed)
  const material = drift.mesh.material
  if (!(material instanceof THREE.Material)) throw new Error('one material')
  material.addEventListener('dispose', freed)
  drift.mesh.addEventListener('dispose', freed)
  drift.dispose()
  expect(freed).toHaveBeenCalledTimes(3)
  expect(scene.children).toEqual([])
})
