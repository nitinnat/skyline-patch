import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { demoFarm } from '../test/handlers'
import { plantedBeds } from '../test/beds'
import { countDraws } from '../test/drawCount'
import { BedFlash, flashBed } from './bedFlash'

const farm = plantedBeds(demoFarm)
const [bed] = farm.beds

function looking(at: THREE.Vector3) {
  const camera = new THREE.PerspectiveCamera(40, 1.6, 0.3, 200)
  camera.position.set(at.x, 18, at.z + 18)
  camera.lookAt(at)
  camera.updateMatrixWorld()
  return camera
}

function setUp() {
  const model = new THREE.Group()
  model.position.set(20, 0.02, 6)
  const flash = new BedFlash()
  const scene = new THREE.Scene().add(flash.mesh)
  return { flash, scene, models: new Map([[bed.pot_id, model]]), model }
}

const run = (flash: BedFlash, seconds: number, ...rest: [typeof farm, Map<number, THREE.Object3D>, THREE.Camera]) => {
  for (let t = 0; t < seconds; t += 1 / 30) flash.tick(1 / 30, ...rest)
}

test('a planted-out bed flashes once it shows on the farm, as one quad over its soil, then draws nothing', () => {
  const { flash, scene, models, model } = setUp()
  const away = looking(new THREE.Vector3(-40, 0, -40))
  const near = looking(model.position)

  flashBed(bed.decoration_id)
  run(flash, 2, farm, models, away)
  expect(flash.mesh.visible).toBe(false)

  run(flash, 0.4, farm, models, near)
  expect(flash.mesh.visible).toBe(true)
  expect(flash.mesh.position.x).toBeCloseTo(model.position.x)
  expect(flash.mesh.scale.toArray()).toEqual([bed.w, 1, bed.h])
  expect(countDraws(scene, near)).toEqual({ calls: 1, triangles: 2 })

  run(flash, 1.4, farm, models, near)
  expect(flash.mesh.visible).toBe(false)
  expect(countDraws(scene, near)).toEqual({ calls: 0, triangles: 0 })
  run(flash, 2, farm, models, near)
  expect(flash.mesh.visible).toBe(false)
})

test('a flash for a bed no longer on the farm is dropped', () => {
  const { flash, models, model } = setUp()

  flashBed(9999)
  run(flash, 0.5, farm, models, looking(model.position))

  expect(flash.mesh.visible).toBe(false)
  flashBed(bed.decoration_id)
  run(flash, 0.2, farm, models, looking(model.position))
  expect(flash.mesh.visible).toBe(true)
})

test('the flash frees its quad and material', () => {
  const { flash } = setUp()
  const geometry = vi.spyOn(flash.mesh.geometry, 'dispose')
  const [material] = [flash.mesh.material].flat()
  const freed = vi.spyOn(material, 'dispose')

  flash.dispose()

  expect(geometry).toHaveBeenCalled()
  expect(freed).toHaveBeenCalled()
})
