import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { modelFiles } from '../world/modelFiles'
import { pieceModel } from './furnitureModels'
import { loadFurnitureModels, pieceParts } from './roomModels'
import { createFinishes } from './shell'

// Each test here has a piece of its own, which no other test serves, so they hold in any order.

const finishes = createFinishes()
const glows = { shade: new THREE.MeshStandardMaterial(), ember: new THREE.MeshStandardMaterial(), flame: new THREE.MeshBasicMaterial() }

const drawn = (model: THREE.Object3D) => {
  const found: THREE.BufferGeometry[] = []
  model.traverse((part) => part instanceof THREE.Mesh && found.push(part.geometry))
  return found
}
const asked = (key: string) => vi.mocked(modelFiles.fetch).mock.calls.filter(([path]) => path === `models/furniture/${key}.glb`).length

test('a piece whose file cannot be had is built in code, and its file is asked for again', async () => {
  await loadFurnitureModels()
  const before = asked('armchair')

  const model = pieceModel('armchair', finishes, glows)

  expect(drawn(model).length).toBeGreaterThan(10)
  expect(pieceParts('armchair')).toBeUndefined()
  expect(asked('armchair')).toBe(before + 1)
  expect(asked('writing_desk')).toBe(0)
})

test('a part of a role the game does not know is left out, and the rest of the piece is drawn', async () => {
  const file = readFileSync('public/models/furniture/side_table.glb').toString('latin1').replaceAll('"Gloss"', '"Brass"')
  serveModels('models/furniture/side_table.glb')
  server.use(http.get('*/models/furniture/side_table.glb', () => HttpResponse.arrayBuffer(new Uint8Array(Buffer.from(file, 'latin1')).buffer)))
  await loadFurnitureModels()
  const parts = pieceParts('side_table')

  expect([...(parts?.keys() ?? [])].sort()).toEqual(['Body', 'Brass'])
  expect(drawn(pieceModel('side_table', finishes, glows))).toEqual([parts?.get('Body')])
})
