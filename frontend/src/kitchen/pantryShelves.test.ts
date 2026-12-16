import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import type { PantryJar } from '../api/types'
import type { Placed } from '../interior/furniture'
import { COTTAGE } from '../interior/cottage'
import { createFinishes } from '../interior/shell'
import { demoFarm, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { PantryShelves } from './pantryShelves'
import { loadVesselModels, vesselModel } from './vesselModels'

const finishes = createFinishes()
const shelfPiece = demoFarm.pieces.find(({ key }) => key === 'pantry_shelf')
if (!shelfPiece) throw new Error('no pantry shelf in the catalogue')
const jar = (id: number, vessel: PantryJar['vessel'], color = '#d42a1e'): PantryJar => ({
  id,
  name: `Batch ${id}`,
  method: 'pickled-peppers',
  vessel,
  plant_key: 'chilli',
  color,
  made_on: '2026-08-01',
  made_real: false,
})
const meshes = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part))
  return found
}

beforeEach(async () => {
  serveModels('models/kitchen/')
  server.use(http.get('*/models/kitchen/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/kitchen/${params.file}`)).buffer)))
  await loadVesselModels()
})

// Between one shelf and the hook under the next there is 0.374 of room.
const ROOM = 0.374

test.each(['Jar', 'Bottle', 'Crock'] as const)('the %s stands on the shelf clear of the hook above, its fill tinted with what was picked', (vessel) => {
  const model = vesselModel(vessel, '#ff0000', finishes)
  const fill = meshes(model).find(({ geometry }) => geometry.getAttribute('color').getY(0) === 0)
  const box = new THREE.Box3().setFromObject(model)

  expect(meshes(model).length).toBeGreaterThanOrEqual(3)
  expect(fill?.material).toBe(finishes.glossy)
  expect(box.min.y).toBeGreaterThan(-0.005)
  expect(box.max.y).toBeLessThan(ROOM)
})

test('a bunch hangs below its hook clear of the shelf under it, its leaves matte and tinted', () => {
  const model = vesselModel('Bunch', '#00ff00', finishes)
  const leaves = meshes(model).filter(({ geometry }) => geometry.getAttribute('color').getX(0) === 0)
  const box = new THREE.Box3().setFromObject(model)

  expect(leaves).toHaveLength(1)
  expect(leaves[0].material).toBe(finishes.matte)
  expect(box.max.y).toBeLessThan(0.02)
  expect(box.min.y).toBeGreaterThan(-ROOM)
})

test('jars stand on a turned shelf inside its tiles, drawn as one mesh per finish, and a ray picks the jar it meets', () => {
  const placed: Placed[] = [{ id: 1, piece: shelfPiece, at: { x: 12, y: 1, turns: 1 } }]
  const shelves = new PantryShelves(COTTAGE, finishes)
  shelves.set(placed, Array.from({ length: 24 }, (_, k) => jar(k + 1, (['jar', 'bunch', 'bottle', 'crock'] as const)[k % 4])))
  const box = new THREE.Box3().setFromObject(shelves.group)

  expect(meshes(shelves.group).filter(({ parent }) => parent?.parent === shelves.group).length).toBeLessThanOrEqual(2)
  expect([box.min.x, box.max.x].every((x) => x > 12 && x < 13)).toBe(true)
  expect([box.min.z, box.max.z].every((z) => z > 1 && z < 3)).toBe(true)
  const picked = shelves.pick(new THREE.Ray(new THREE.Vector3(10, 1.7, 1.25), new THREE.Vector3(1, 0, 0)))

  expect(picked?.jar.id).toBe(1)
  shelves.dispose()
})
