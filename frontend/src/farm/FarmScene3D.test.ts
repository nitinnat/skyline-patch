import * as THREE from 'three'
import { afterEach, expect, test, vi } from 'vitest'
import type { FarmOut } from '../api/types'
import { demoFarm } from '../test/handlers'
import type { Stage } from '../world'
import { bridge } from './bridge'
import { FarmScene3D } from './FarmScene3D'
import { TREE } from './farmModels'

vi.mock('../world/hero', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../world/hero')>()),
  buildHero: () => new Promise(() => {}),
}))

const [first] = demoFarm.pots

function fakeStage(): Stage {
  return {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(35, 800 / 600, 0.05, 400),
    frame() {},
    pick: () => null,
    onTick: () => () => {},
    invalidate() {},
    setSky() {},
    pause() {},
    dispose() {},
  }
}

const scenes: FarmScene3D[] = []
const offs: (() => void)[] = []
afterEach(() => {
  scenes.splice(0).forEach((scene) => scene.dispose())
  offs.splice(0).forEach((off) => off())
})

function mount(farm: FarmOut = structuredClone(demoFarm)) {
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600)
  const stage = fakeStage()
  const scene = new FarmScene3D(stage, canvas, farm)
  scenes.push(scene)
  scene.frameHome()
  scene.tick(1 / 60)
  stage.camera.updateMatrixWorld()
  return { scene, stage }
}

const everything = (root: THREE.Object3D) => {
  const found: THREE.Object3D[] = []
  root.traverse((object) => found.push(object))
  return found
}

const geometries = (root: THREE.Object3D) =>
  new Set(
    everything(root).flatMap((object) => (object instanceof THREE.Mesh || object instanceof THREE.LineSegments ? [object.geometry] : [])),
  )

test('a pot held through a refresh that leaves it where it was stays in the hand', () => {
  const { scene } = mount()
  const lost = vi.fn()
  scene.onLost = lost

  expect(scene.lift(first.id, 400, 300)).toBe(true)
  scene.setFarm(structuredClone(demoFarm))
  scene.dragLift(780, 590)

  expect(lost).not.toHaveBeenCalled()
  expect(scene.drop(true).kind).not.toBe('cancelled')
})

test('a pot that moved during a refresh is let go, the controller is told and the page says why', () => {
  const { scene } = mount()
  const lost = vi.fn()
  const refused = vi.fn()
  scene.onLost = lost
  offs.push(bridge.on('move-pot-refused', refused))
  const moved = structuredClone(demoFarm)
  const pot = moved.pots[0]
  pot.tile_x += 1
  pot.tiles = [[pot.tile_x, pot.tile_y]]

  scene.lift(first.id, 400, 300)
  scene.setFarm(moved)

  expect(lost).toHaveBeenCalledOnce()
  expect(refused).toHaveBeenCalledExactlyOnceWith({ potId: first.id, reason: 'changed' })
  expect(scene.drop(true)).toEqual({ kind: 'cancelled' })
})

test('a selection whose yard is gone after a refresh is let go', () => {
  const { scene } = mount()
  const lost = vi.fn()
  scene.onLost = lost
  const [yard] = demoFarm.layout.yards
  const without = structuredClone(demoFarm)
  without.layout.yards = without.layout.yards.slice(1)
  without.pots = without.pots.filter((pot) => pot.tile_x >= without.layout.yards[0].x)

  scene.setEditMode(true)
  scene.beginSelect({ x: yard.x, y: yard.y })
  scene.setFarm(without)

  expect(lost).toHaveBeenCalledOnce()
  expect(scene.endSelect(true)).toBeNull()
})

test('arranging on and off and refreshing the farm adds nothing to the scene', () => {
  const { scene, stage } = mount()
  scene.setEditMode(true)
  scene.setEditMode(false)
  const before = everything(stage.scene).length

  for (let round = 0; round < 5; round++) {
    scene.setEditMode(true)
    scene.setFarm(structuredClone(demoFarm))
    scene.setEditMode(false)
  }

  expect(everything(stage.scene).length).toBe(before)
})

test('a new layout frees everything the old land made for itself and keeps what is shared', () => {
  const { scene, stage } = mount()
  const old = geometries(stage.scene)
  const freed = new Set<THREE.BufferGeometry>()
  for (const geometry of old) geometry.addEventListener('dispose', () => freed.add(geometry))
  const renamed = structuredClone(demoFarm)
  renamed.layout.yards[0].name = 'Back step'

  scene.setFarm(renamed)

  const now = geometries(stage.scene)
  const replaced = [...old].filter((geometry) => !now.has(geometry))
  expect(replaced.length).toBeGreaterThan(10)
  expect(replaced.filter((geometry) => !freed.has(geometry))).toEqual([])
  expect(freed.has(TREE.trunk())).toBe(false)
  expect(now.has(TREE.trunk())).toBe(true)
})

test('disposing the scene frees its land and overlays', () => {
  const { scene, stage } = mount()
  const old = geometries(stage.scene)
  const freed = new Set<THREE.BufferGeometry>()
  for (const geometry of old) geometry.addEventListener('dispose', () => freed.add(geometry))

  scene.dispose()
  scenes.splice(scenes.indexOf(scene), 1)

  expect(freed.size).toBeGreaterThan(10)
  expect(freed.has(TREE.trunk())).toBe(false)
})
