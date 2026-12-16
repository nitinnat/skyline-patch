import { readdirSync } from 'node:fs'
import * as THREE from 'three'
import { expect, test } from 'vitest'
import { furnitureFiles } from '../test/furniture'
import { demoFarm, server } from '../test/handlers'
import { serveModels } from '../test/models'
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
const boxOf = (model: THREE.Object3D) => new THREE.Box3().setFromObject(model)

test('every authored furniture file the game ships is one the game draws, the unsold almanac, sketchbook and seed tin besides', () => {
  const shipped = readdirSync('public/models/furniture').map((file) => file.replace(/\.glb$/, ''))

  expect(new Set(shipped)).toEqual(new Set([...FURNITURE, 'almanac', 'sketchbook', 'seed_tin']))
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
  expect(new Set(drawn.map(({ geometry }) => geometry))).toEqual(parts)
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

test.each(['round_mirror', 'wall_clock', 'wall_shelf'])('the %s hangs on the wall behind it, its glazed parts on the glossy finish', (key) => {
  const model = pieceModel(key, finishes, glows)

  expect(boxOf(model).min.z).toBeGreaterThan(-1e-6)
  expect(boxOf(model).min.y).toBeGreaterThan(1.2)
  expect(meshes(model).some(({ material }) => material === finishes.glossy)).toBe(true)
})

test('the striped runner lies flat and casts no shadow', () => {
  const runner = pieceModel('striped_runner', finishes, glows)

  expect(meshes(runner).every(({ castShadow }) => !castShadow)).toBe(true)
  expect(boxOf(runner).max.y).toBeLessThan(0.08)
})

test.each(['linen_curtains', 'velvet_curtains'])('the %s stand either side of a window of any width, spanning it', (key) => {
  const across = (span: number) => boxOf(pieceModel(key, finishes, glows, span))
  const [narrow, wide] = [across(1), across(2.4)]

  expect(wide.max.x - narrow.max.x).toBeCloseTo(0.7)
  expect(narrow.min.x - wide.min.x).toBeCloseTo(0.7)
  expect(narrow.min.z).toBeGreaterThanOrEqual(0)
})

test("the stove's fire glows on the hearth's ember, casting no shadow, and its flue rises to the ceiling", () => {
  const stove = pieceModel('wood_stove', finishes, glows)
  const fire = meshes(stove).filter(({ material }) => material === glows.ember)

  expect(fire).toHaveLength(1)
  expect(fire[0].castShadow).toBe(false)
  expect(boxOf(stove).max.y).toBeGreaterThan(2.9)
})

test('the botanical prints hang flat on the wall, their pressings casting no shadow', () => {
  const prints = pieceModel('botanical_prints', finishes, glows)
  const { min, max } = boxOf(prints)

  expect(min.z).toBeGreaterThan(-1e-6)
  expect(max.z).toBeLessThan(0.05)
  expect(min.y).toBeGreaterThan(1.2)
  expect(meshes(prints).some(({ castShadow }) => !castShadow)).toBe(true)
})
