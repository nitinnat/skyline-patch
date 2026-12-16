import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import { demoFarm, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { loadRoomModels, workshopParts } from './roomModels'
import { displayShed, furnishShed, HUNG, SHED, SHELF_SLOTS, storedIn } from './shed'
import { createFinishes } from './shell'

const finishes = createFinishes()
const glows = { shade: new THREE.MeshStandardMaterial(), ember: new THREE.MeshStandardMaterial(), flame: new THREE.MeshBasicMaterial() }
const stored = (count: number) => Array.from({ length: count }, (_, k) => ({ id: k + 1, item_key: 'bistro_set', x: null, y: null, turns: 0, lit: true }))

beforeEach(async () => {
  serveModels('models/workshop/', 'models/interiors/')
  server.use(
    http.get('*/models/:folder/:file', ({ params }) =>
      HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/${params.folder}/${params.file}`)).buffer),
    ),
  )
  await loadRoomModels()
})

test('the shed keeps a key for each bunch on the rack after its stored pieces, no more than the rack has pegs', () => {
  expect(storedIn({ ...demoFarm, decorations: stored(2), hung_bunches: 3 })).toEqual(['bistro_set', 'bistro_set', HUNG, HUNG, HUNG])
  expect(storedIn({ ...demoFarm, decorations: stored(SHELF_SLOTS + 4), hung_bunches: 40 }).filter((key) => key === HUNG)).toHaveLength(6)
  expect(storedIn({ ...demoFarm, decorations: [], hung_bunches: 0 })).toEqual([])
})

test('the bunches hang heads down from the rack on the east wall, over the sacks and clear of the window', () => {
  const room = new THREE.Group().add(furnishShed(0, finishes, glows).group, displayShed([HUNG, HUNG, HUNG, HUNG], finishes).group)
  room.updateMatrixWorld(true)
  const hung = new Set([...(workshopParts('rack') ?? [])].filter(([name]) => name.startsWith('Bunch')).map(([, geometry]) => geometry))
  const bunches: THREE.Mesh[] = []
  room.traverse((part) => part instanceof THREE.Mesh && hung.has(part.geometry) && bunches.push(part))
  const box = new THREE.Box3()
  for (const bunch of bunches) box.expandByObject(bunch)

  expect(bunches).toHaveLength(4)
  expect(box.max.x).toBeLessThan(SHED.rooms[0].w)
  expect(box.min.x).toBeGreaterThan(SHED.rooms[0].w - 0.35)
  expect(box.max.y).toBeLessThan(2.1)
  expect(box.min.y).toBeGreaterThan(1.2)
  expect(box.min.z).toBeGreaterThan(3.1)
  expect(box.max.z).toBeLessThan(4.9)
})
