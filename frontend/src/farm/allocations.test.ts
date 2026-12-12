import * as THREE from 'three'
import { afterEach, expect, test, vi } from 'vitest'
import { InteriorScene } from '../interior/InteriorScene'
import { INTERIORS } from '../interior/registry'
import { made } from '../test/counting'
import { demoFarm } from '../test/handlers'
import type { Stage } from '../world'
import { only } from '../world/season'
import { FarmScene3D } from './FarmScene3D'
import { frameGround } from './follow'

vi.mock('three', async (actual) => (await import('../test/counting')).counting(await actual<typeof THREE>()))
vi.mock('./follow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./follow')>()
  return { ...actual, frameGround: vi.fn(actual.frameGround) }
})
vi.mock('../world/hero', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../world/hero')>()),
  buildHero: () => new Promise(() => {}),
}))

function fakeStage(): Stage {
  const scene = new THREE.Scene()
  scene.add(new THREE.DirectionalLight())
  return {
    scene,
    camera: new THREE.PerspectiveCamera(35, 800 / 600, 0.05, 400),
    frame() {},
    pick: () => null,
    onTick: () => () => {},
    invalidate() {},
    setSky() {},
    pause() {},
    drawn: () => ({ calls: 0, triangles: 0 }),
    snapshot: () => document.createElement('canvas'),
    dispose() {},
  }
}

function canvas() {
  const made = document.createElement('canvas')
  made.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600)
  return made
}

const scenes: { dispose(): void }[] = []
afterEach(() => scenes.splice(0).forEach((scene) => scene.dispose()))

// The vectors, colours and matrices a scene makes in a frame once it has settled, he standing still.
function madeEach(scene: { tick(dt: number): void }, frames = 60) {
  for (let k = 0; k < 120; k++) scene.tick(1 / 60)
  made.count = 0
  for (let k = 0; k < frames; k++) scene.tick(1 / 60)
  return made.count / frames
}

test('a frame of the farm at rest makes no vector or colour for its doors and tags', () => {
  const scene = new FarmScene3D(fakeStage(), canvas(), structuredClone(demoFarm), { season: 'summer', progress: 0.5, mix: only('summer') })
  scenes.push(scene)
  scene.frameHome()

  expect(madeEach(scene)).toBe(0)
})

test('a frame of a room at rest makes no vector or colour, asks for reduced motion once and frames nothing afresh', () => {
  const scene = new InteriorScene(fakeStage(), canvas(), INTERIORS.cottage, structuredClone(demoFarm), { season: 'summer', progress: 0.5, mix: only('summer') })
  scenes.push(scene)
  const asked = vi.spyOn(window, 'matchMedia')
  const framed = vi.mocked(frameGround)

  expect(madeEach(scene)).toBe(0)

  framed.mockClear()
  asked.mockClear()
  scene.tick(1 / 60)
  expect(framed).not.toHaveBeenCalled()
  expect(asked).toHaveBeenCalledOnce()
})
