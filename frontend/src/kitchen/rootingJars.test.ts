import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import type { PropagationLog } from '../api/types'
import { createFinishes } from '../interior/shell'
import { demoToday, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { loadRootingModels, RootingJars, SILL_TOP, SLOTS } from './rootingJars'

const finishes = createFinishes()
const [basil] = demoToday.areas[0].pots[0].plants
const cutting = (log_id: number, leaf_color = '#4f9a3a'): PropagationLog => ({
  log_id,
  method: 'cutting',
  on: '2026-06-10',
  plant: { ...basil, look: { ...basil.look, leaf_color }, growing: true },
})
const boxOf = (group: THREE.Object3D) => new THREE.Box3().setFromObject(group)

beforeEach(async () => {
  serveModels('models/kitchen/')
  server.use(http.get('*/models/kitchen/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/kitchen/${params.file}`)).buffer)))
  await loadRootingModels()
})

test('each cutting stands in its own jar on the kitchen sill, as many as the sill holds, clear of the tap', () => {
  const jars = new RootingJars(finishes)
  const cuttings = Array.from({ length: SLOTS.length + 2 }, (_, k) => cutting(k + 1))
  jars.set(cuttings)
  const { min, max } = boxOf(jars.group)

  expect(min.y).toBeCloseTo(SILL_TOP, 2)
  expect(max.y - SILL_TOP, 'tall enough to read across the room, under the window head').toBeGreaterThan(0.25)
  expect(max.y).toBeLessThan(2)
  expect(min.x).toBeGreaterThan(9.9)
  expect(max.x).toBeLessThan(11.75)
  expect(min.z).toBeGreaterThan(0)
  for (const [k, x] of SLOTS.entries()) {
    const down = new THREE.Ray(new THREE.Vector3(x, 1.5, 2), new THREE.Vector3(0, -0.3, -1.9).normalize())
    expect(jars.pick(down)?.cutting.log_id, `the jar at ${x}`).toBe(k + 1)
  }
  const tap = new THREE.Ray(new THREE.Vector3(10.8, 1.15, 2), new THREE.Vector3(0, 0, -1))
  expect(jars.pick(tap), 'nothing stands before the tap').toBeNull()
})

test("a jar's cutting takes its plant's leaf colour, and a potted-up cutting's jar goes", () => {
  const jars = new RootingJars(finishes)
  jars.set([cutting(1, '#d42a1e')])
  const leaves = jars.group.children[0].children.find((part) => part instanceof THREE.Mesh && part.material === finishes.matte)
  if (!(leaves instanceof THREE.Mesh)) throw new Error('no leaves drawn')
  const color = leaves.geometry.getAttribute('color')

  expect(color.getX(0)).toBeGreaterThan(color.getY(0) * 2)

  jars.set([])
  expect(jars.group.children).toHaveLength(0)
  expect(jars.pick(new THREE.Ray(new THREE.Vector3(SLOTS[0], 1.2, 2), new THREE.Vector3(0, 0, -1)))).toBeNull()
})
