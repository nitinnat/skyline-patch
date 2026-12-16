import * as THREE from 'three'
import { afterEach, expect, test, vi } from 'vitest'
import { now, runMotion } from './motion'
import { SEASONS } from './season'
import { FLOURISH_SECONDS, playSeasonFlourish } from './seasonFlourish'

const AREA = { x: 4, z: 6, w: 20, d: 12 }

afterEach(() => vi.restoreAllMocks())

test.each([...SEASONS, 'frost', 'harvest'] as const)('the %s flourish plays over the yards and is gone, disposed, once it fades', (season) => {
  const scene = new THREE.Scene()
  const start = now()
  playSeasonFlourish(scene, season, AREA)
  const [mesh] = scene.children
  expect(mesh).toBeInstanceOf(THREE.InstancedMesh)
  const disposed = vi.spyOn(mesh as THREE.InstancedMesh, 'dispose')

  runMotion(start + FLOURISH_SECONDS * 0.8)
  expect(scene.children).toHaveLength(1)
  runMotion(start + FLOURISH_SECONDS + 0.1)

  expect(scene.children).toHaveLength(0)
  expect(disposed).toHaveBeenCalled()
})

test('ending early fades it out within a second', () => {
  const scene = new THREE.Scene()
  const start = now()
  const flourish = playSeasonFlourish(scene, 'autumn', AREA)
  runMotion(start + 2)

  flourish.end()
  runMotion(start + 2.5)
  expect(scene.children).toHaveLength(1)
  runMotion(start + 2.9)

  expect(scene.children).toHaveLength(0)
})
