import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { snowOn } from '../test/snow'
import { finishMaterial } from './plants/kit'
import type { Stage } from './stage'
import { createWeather } from './weather'

function fakeStage() {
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
    setSky: vi.fn(),
    pause() {},
    drawn: () => ({ calls: 0, triangles: 0 }),
    snapshot: () => document.createElement('canvas'),
    dispose() {},
  }
  stage.camera.position.set(10, 12, 24)
  stage.camera.lookAt(10, 0, 10)
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) for (const tick of [...tickers]) tick(0.05)
  }
  return { stage, tickers, run }
}

function ground(roughness = 0.9) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ roughness, color: 0x88cc73 }))
  mesh.receiveShadow = true
  return mesh
}

const BOUNDS = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(20, 10, 20))

test('rain wets the ground, and once the sky has cleared and dried the weather stops ticking', () => {
  const { stage, tickers, run } = fakeStage()
  const floor = ground()
  stage.scene.add(floor)
  const weather = createWeather(stage, BOUNDS)

  weather.set({ condition: 'heavy_rain', cloud_cover: 100, precipitation_in: 0.4 })
  run(20)
  expect(floor.material.roughness).toBeLessThan(0.6)
  expect(tickers.size).toBe(1)

  weather.set({ condition: 'clear', cloud_cover: 0 })
  run(240)
  expect(tickers.size).toBe(0)
  expect(floor.material.roughness).toBeCloseTo(0.9, 1)
  weather.dispose()
})

test('disposing in the middle of a storm puts every surface back as it was', () => {
  const { stage, run } = fakeStage()
  const floor = ground()
  stage.scene.add(floor)
  const colour = floor.material.color.clone()
  const weather = createWeather(stage, BOUNDS)
  weather.set({ condition: 'storm', cloud_cover: 100, precipitation_in: 0.5 })
  run(20)

  weather.dispose()

  expect(floor.material.roughness).toBeCloseTo(0.9)
  expect(floor.material.color.equals(colour)).toBe(true)
  expect(stage.setSky).toHaveBeenLastCalledWith({ cloud: 0, fog: 0, flash: 0, gloom: 0 })
})

test('ground that leaves the scene is let go dry, and only what is still there gets wet', () => {
  const { stage, run } = fakeStage()
  const old = ground()
  stage.scene.add(old)
  const weather = createWeather(stage, BOUNDS)
  weather.set({ condition: 'heavy_rain', cloud_cover: 100, precipitation_in: 0.4 })
  run(10)
  expect(old.material.roughness).toBeLessThan(0.9)

  stage.scene.remove(old)
  const fresh = ground(0.8)
  stage.scene.add(fresh)
  run(10)

  expect(old.material.roughness).toBeCloseTo(0.9)
  expect(fresh.material.roughness).toBeLessThan(0.8)
  weather.dispose()
})

test('snow that has not thawed lies from the first frame and stays until it thaws', () => {
  const { stage, tickers, run } = fakeStage()
  const floor = ground()
  stage.scene.add(floor)
  const weather = createWeather(stage, BOUNDS)
  weather.set({ condition: 'clear', cloud_cover: 0 })

  weather.lie(true)
  run(0.1)
  expect(floor.material.customProgramCacheKey()).toMatch(/-snow$/)
  run(240)
  expect(tickers.size).toBe(1)

  weather.lie(false)
  run(60)
  expect(tickers.size).toBe(0)
  weather.dispose()
})

test('disposing frees every instanced mesh it drew with, the puddles included', () => {
  const { stage } = fakeStage()
  const weather = createWeather(stage, BOUNDS)
  const freed: THREE.InstancedMesh[] = []
  const instanced: THREE.InstancedMesh[] = []
  stage.scene.traverse((part) => part instanceof THREE.InstancedMesh && instanced.push(part))
  for (const mesh of instanced) mesh.addEventListener('dispose', () => freed.push(mesh))

  weather.dispose()

  expect(instanced.length).toBeGreaterThan(0)
  expect(freed).toEqual(instanced)
})

test('snow lies on the farm it falls on, and the same plant drawn in a sheet picture or a room is clear', () => {
  const { stage, run } = fakeStage()
  const floor = ground()
  const plant = new THREE.Mesh(new THREE.BoxGeometry(), finishMaterial('matte'))
  stage.scene.add(floor, plant)
  const weather = createWeather(stage, BOUNDS)
  weather.set({ condition: 'snow', cloud_cover: 100, precipitation_in: 0.3 })
  weather.lie(true)
  run(1)

  const picture = new THREE.Scene().add(new THREE.Mesh(plant.geometry, plant.material))
  expect(snowOn(plant, stage.scene)).toBeGreaterThan(0.5)
  expect(snowOn(floor, stage.scene)).toBeGreaterThan(0.5)
  expect(snowOn(plant, picture)).toBe(0)
  expect(snowOn(plant, stage.scene)).toBeGreaterThan(0.5)
  weather.dispose()
  expect(snowOn(plant, stage.scene)).toBe(0)
})

test('a plant under cover stays clear of the snow that lies on open plants and still structures beside it', () => {
  const { stage, run } = fakeStage()
  const open = new THREE.Mesh(new THREE.BoxGeometry(), finishMaterial('waxy'))
  const fence = new THREE.Mesh(new THREE.BoxGeometry(), finishMaterial('matte', false))
  const covered = new THREE.Mesh(new THREE.BoxGeometry(), finishMaterial('waxy', false, false, null, true))
  stage.scene.add(open, fence, covered)
  const weather = createWeather(stage, BOUNDS)
  weather.lie(true)
  run(1)

  expect(snowOn(open, stage.scene)).toBeGreaterThan(0.5)
  expect(snowOn(fence, stage.scene)).toBeGreaterThan(0.5)
  expect(snowOn(covered, stage.scene)).toBe(0)
  weather.dispose()
})
