import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { isShared } from '../world/shared'
import { furnitureFiles } from '../test/furniture'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { freedUnder, resourcesOf } from '../test/resources'
import type { ThumbKind } from './PieceThumb'
import { loadFurnitureModels, pieceParts } from './roomModels'

// Each picture's model as the renderer drew it, with what has been freed of it since.
const shots: { model: THREE.Object3D; freed: ReturnType<typeof freedUnder> }[] = []
vi.mock('three', async (actual) => ({
  ...(await actual<typeof THREE>()),
  WebGLRenderer: class {
    domElement = { toDataURL: () => `picture-${shots.length}` }
    getContext = () => ({ isContextLost: () => false })
    setSize() {}
    render(scene: THREE.Scene) {
      const model = scene.children[scene.children.length - 1]
      shots.push({ model, freed: freedUnder(model) })
    }
    dispose() {}
  },
}))

const { thumbOf } = await import('./pieceThumbs')

const drawn = (model: THREE.Object3D) => {
  const found: THREE.BufferGeometry[] = []
  model.traverse((part) => part instanceof THREE.Mesh && found.push(part.geometry))
  return found
}

function shoot(kind: ThumbKind, key: string) {
  expect(thumbOf(kind, key)).toBe(`picture-${shots.length}`)
  const { model, freed } = shots[shots.length - 1]
  const owned = [...resourcesOf(model)].filter((resource) => resource instanceof THREE.BufferGeometry && !isShared(resource))
  return { model, freed, owned }
}

test.each<[ThumbKind, string]>([
  ['decoration', 'bench'],
  ['home', 'porch'],
  ['greenhouse', 'greenhouse'],
])('a %s picture frees the geometry merged for it, and nothing the next picture shares', (kind, key) => {
  const { freed, owned } = shoot(kind, key)

  expect(owned.length).toBeGreaterThan(0)
  expect(owned.filter((geometry) => !freed.has(geometry))).toEqual([])
  expect([...freed].filter(isShared)).toEqual([])
})

test.each<[ThumbKind, string]>([
  ['furniture', 'sofa'],
  ['decoration', 'wind_chime'],
  ['decoration', 'veg_bed_4x4'],
])('a %s picture of %s is drawn from shared parts, so it frees nothing', (kind, key) => {
  const { model, freed } = shoot(kind, key)

  expect(resourcesOf(model).size).toBeGreaterThan(0)
  expect(freed.size).toBe(0)
})

test.each(['veg_bed_4x8', 'veg_plot_16x16'])('the picture of a %s owns nothing: its frame and its sown crops are kept for the next', (key) => {
  const { model, owned } = shoot('decoration', key)

  expect(resourcesOf(model).size).toBeGreaterThan(1)
  expect(owned).toEqual([])
})

test('a Cottage card drawn while its file could not be had is drawn from the file the next time, once it has loaded', async () => {
  const built = shoot('furniture', 'plant_stand')
  await loadFurnitureModels()
  serveModels('models/furniture/')
  server.use(furnitureFiles())
  await loadFurnitureModels()
  const parts = new Set(pieceParts('plant_stand')?.values())

  const authored = shoot('furniture', 'plant_stand')

  expect(drawn(built.model).some((geometry) => parts.has(geometry))).toBe(false)
  expect(drawn(authored.model).length).toBeGreaterThan(0)
  expect(drawn(authored.model).every((geometry) => parts.has(geometry))).toBe(true)
})
