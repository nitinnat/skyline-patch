import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { Glow } from '../farm/farmModels'
import { demoFarm, demoGreenhouseFarm, fullTrays, withGreenhouse } from '../test/handlers'
import { GreenhouseOnFarm } from './exterior'

const meshes = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part))
  return found
}

test('nothing stands on the plot until the greenhouse is built, and then it stands on its tiles, named', () => {
  const greenhouse = new GreenhouseOnFarm(new Glow())

  greenhouse.set(demoFarm)
  expect(greenhouse.group.children).toEqual([])

  greenhouse.set(demoGreenhouseFarm)
  const [model] = greenhouse.group.children
  expect(model.position.toArray()).toEqual([17, 0, 3.5])
  expect(model.userData.tile).toEqual({ x: 15, y: 2 })
  expect(greenhouse.targets).toEqual([model])
  expect(meshes(model).every(({ name }) => name === 'greenhouse')).toBe(true)
})

test('its glass is tinted, nearly clear face on and silvered edge on, writes no depth and casts no shadow, so the trays show', () => {
  const greenhouse = new GreenhouseOnFarm(new Glow())
  greenhouse.set(demoGreenhouseFarm)

  const glass = meshes(greenhouse.group).filter(
    ({ material }) => material instanceof THREE.MeshStandardMaterial && material.transparent && material.side === THREE.DoubleSide,
  )

  expect(glass).toHaveLength(1)
  const [pane] = glass
  expect(pane.material).toMatchObject({ opacity: expect.closeTo(0.14, 2), depthWrite: false })
  expect([pane.material].flat().map((material) => material.customProgramCacheKey())).toEqual(['greenhouse-glass'])
  expect(pane.castShadow).toBe(false)
})

test('its lamps throw soft warm pools that only add light, and only once it is dusk', () => {
  const glow = new Glow()
  const greenhouse = new GreenhouseOnFarm(glow)
  greenhouse.set(demoGreenhouseFarm)
  const [material] = meshes(greenhouse.group).flatMap(({ material }) =>
    material instanceof THREE.MeshStandardMaterial && material.blending === THREE.AdditiveBlending ? [material] : [],
  )
  const { emissiveMap } = material

  expect(emissiveMap).toBeInstanceOf(THREE.DataTexture)
  expect(material.emissive.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l).toBeGreaterThan(0.8)
  expect(material.emissiveIntensity).toBe(0)
  glow.set(1)
  expect(material.emissiveIntensity).toBeGreaterThan(0)

  const freed = vi.spyOn(THREE.Texture.prototype, 'dispose')
  greenhouse.dispose()
  expect(freed.mock.contexts).toContain(emissiveMap)
  freed.mockRestore()
})

test('the whole greenhouse, benches full, is a handful of draws whatever is sown', () => {
  const greenhouse = new GreenhouseOnFarm(new Glow())
  greenhouse.set(withGreenhouse(demoFarm, fullTrays))

  expect(meshes(greenhouse.group).length).toBeLessThanOrEqual(6)
})

test('it is redrawn when its trays change, not otherwise, and frees what it drew', () => {
  const greenhouse = new GreenhouseOnFarm(new Glow())
  greenhouse.set(demoGreenhouseFarm)
  const [first] = greenhouse.group.children
  const disposed = meshes(first).map((mesh) => vi.spyOn(mesh.geometry, 'dispose'))

  greenhouse.set({ ...demoGreenhouseFarm, coins: 99 })
  expect(greenhouse.group.children[0]).toBe(first)

  greenhouse.set(withGreenhouse(demoFarm, fullTrays))
  expect(greenhouse.group.children[0]).not.toBe(first)
  expect(disposed.every((spy) => spy.mock.calls.length === 1)).toBe(true)

  greenhouse.dispose()
  expect(greenhouse.group.children).toEqual([])
})
