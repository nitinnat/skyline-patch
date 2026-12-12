import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { furnitureFiles } from '../test/furniture'
import { demoFarm, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { modelFiles } from '../world/modelFiles'
import { pieceModel } from './furnitureModels'
import { FURNITURE, loadFurnitureModels, pieceParts } from './roomModels'
import { createFinishes } from './shell'

const finishes = createFinishes()
const glows = { shade: new THREE.MeshStandardMaterial(), ember: new THREE.MeshStandardMaterial(), flame: new THREE.MeshBasicMaterial() }

const meshes = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part))
  return found
}
const asked = (key: string) => vi.mocked(modelFiles.fetch).mock.calls.filter(([path]) => path === `models/furniture/${key}.glb`).length
const boxOf = (model: THREE.Object3D) => new THREE.Box3().setFromObject(model)

test('a piece whose file cannot be had is built in code, and its file is asked for again', async () => {
  await loadFurnitureModels()
  const before = asked('armchair')

  const model = pieceModel('armchair', finishes, glows)

  expect(meshes(model).length).toBeGreaterThan(10)
  expect(pieceParts('armchair')).toBeUndefined()
  expect(asked('armchair')).toBe(before + 1)
  expect(asked('sofa')).toBe(0)
})

test.each([...FURNITURE])('the %s is drawn from its authored file, standing on its own tiles', async (key) => {
  serveModels('models/furniture/')
  server.use(furnitureFiles())
  await loadFurnitureModels()
  const parts = new Set(pieceParts(key)?.values())
  const piece = demoFarm.pieces.find((each) => each.key === key)
  if (!piece) throw new Error(`no ${key} in the catalogue`)

  const model = pieceModel(key, finishes, glows)
  const drawn = meshes(model)
  const { min, max } = boxOf(model)

  expect(drawn.length).toBeGreaterThan(0)
  expect(drawn.every(({ geometry }) => parts.has(geometry))).toBe(true)
  if (piece.spot === 'floor' || piece.spot === 'rug') {
    expect(Math.max(-min.x, max.x)).toBeLessThanOrEqual(piece.w / 2 + 0.02)
    expect(Math.max(-min.z, max.z)).toBeLessThanOrEqual(piece.h / 2 + 0.02)
  }
})

test('the lamp shade lights on the shared glow, a rug and a canvas cast no shadow, and the landscape hangs flat on the wall', () => {
  const lamp = meshes(pieceModel('floor_lamp', finishes, glows))
  const shade = lamp.filter(({ material }) => material === glows.shade)
  const landscape = pieceModel('landscape', finishes, glows)

  expect(shade).toHaveLength(1)
  expect(shade[0].castShadow).toBe(false)
  expect(boxOf(shade[0]).max.y).toBeGreaterThan(1.6)
  expect(meshes(pieceModel('braided_rug', finishes, glows)).every(({ castShadow }) => !castShadow)).toBe(true)
  expect(boxOf(landscape).min.z).toBeGreaterThanOrEqual(0)
  expect(boxOf(landscape).max.z).toBeLessThan(0.08)
})

test('curtains stand either side of a window of any width, their pole spanning it', () => {
  const across = (span: number) => boxOf(pieceModel('linen_curtains', finishes, glows, span))
  const [narrow, wide] = [across(1), across(2.4)]

  expect(wide.max.x - narrow.max.x).toBeCloseTo(0.7)
  expect(narrow.min.x - wide.min.x).toBeCloseTo(0.7)
  expect(narrow.min.z).toBeGreaterThanOrEqual(0)
})
