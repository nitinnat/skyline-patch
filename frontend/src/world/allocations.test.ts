import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { playClearing } from '../farm/clearing'
import { made } from '../test/counting'
import { lightFor } from './light'
import { now, runMotion } from './motion'
import type { Stage } from './stage'
import type { SunPhase } from './sun'
import { createWeather } from './weather'

vi.mock('three', async (actual) => (await import('../test/counting')).counting(await actual<typeof THREE>()))

const NOON: SunPhase = { elevation: 35, azimuth: 180, phase: 'day', day: 1, dusk: 0, night: 0 }

// The vectors, colours and matrices `frame` makes each time it runs, once it has run enough to settle.
function madeEach(frame: (k: number) => void, frames = 20) {
  for (let k = 0; k < 5; k++) frame(k)
  made.count = 0
  for (let k = 5; k < 5 + frames; k++) frame(k)
  return made.count / frames
}

test('a frame of rain makes no vector or colour', () => {
  const tickers = new Set<(dt: number) => void>()
  const stage: Stage = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(35, 1, 0.05, 400),
    frame() {},
    pick: () => null,
    onTick(tick) {
      tickers.add(tick)
      return () => void tickers.delete(tick)
    },
    invalidate() {},
    setSky() {},
    pause() {},
    drawn: () => ({ calls: 0, triangles: 0 }),
    snapshot: () => document.createElement('canvas'),
    dispose() {},
  }
  stage.camera.position.set(10, 12, 24)
  stage.camera.lookAt(10, 0, 10)
  const weather = createWeather(stage, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(40, 10, 40)))
  weather.set({ condition: 'heavy_rain', cloud_cover: 100, precipitation_in: 0.4 })

  expect(madeEach(() => tickers.forEach((tick) => tick(1 / 60)))).toBe(0)

  weather.dispose()
})

test('relighting under a changing sky makes no colour', () => {
  expect(madeEach((k) => lightFor(NOON, { cloud: 0.5 + k / 100, flash: 0.2, gloom: 0.3 }))).toBe(0)
})

test('a frame of land clearing makes no vector, quaternion or matrix', () => {
  const instanced = () => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 6)
    for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(1 + i, 0, 2))
    return mesh
  }
  const scene = new THREE.Scene()
  const start = now()
  const stop = playClearing(
    {
      scene,
      rect: { x: 0, y: 0, w: 8, h: 4 },
      from: new THREE.Vector3(0, 0, 2),
      out: new THREE.Vector3(1, 0, 0),
      marker: new THREE.Group(),
      decal: new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial()),
      trees: [instanced()],
      overgrowth: [instanced()],
    },
    false,
    () => {},
  )

  expect(madeEach((k) => runMotion(start + 1 + k / 60))).toBe(0)

  stop()
})
