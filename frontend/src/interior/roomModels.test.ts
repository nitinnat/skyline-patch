import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeAll, expect, test } from 'vitest'
import { merged } from '../farm/farmModels'
import { server } from '../test/handlers'
import { serveModels, withoutModels } from '../test/models'
import { COTTAGE, furnishCottage } from './cottage'
import type { Opening } from './plan'
import { loadRoomModels } from './roomModels'
import { createFinishes } from './shell'

const glows = {
  shade: new THREE.MeshStandardMaterial(),
  ember: new THREE.MeshStandardMaterial(),
  flame: new THREE.MeshBasicMaterial(),
}
const finishes = createFinishes()
const LEVELS = [0, 1, 2, 3, 4]
const furnish = (level: number, dressed: Opening[] = []) => furnishCottage(level, finishes, glows, dressed)

// What a room's fittings cost each frame once the room merges them: a call and its triangles for each mesh the view
// draws, and again for each the sun's shadow pass draws.
function cost(group: THREE.Group) {
  const drawn: THREE.Mesh[] = []
  merged(group).traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    if (part.layers.isEnabled(0)) drawn.push(part)
    if (part.castShadow) drawn.push(part)
  })
  return { calls: drawn.length, triangles: drawn.reduce((sum, { geometry }) => sum + (geometry.index?.count ?? geometry.attributes.position.count) / 3, 0) }
}

// Where the fittings painted in `material` stand, with every window dressed in bought curtains so only fittings count.
const shown = (level: number, material: THREE.Material) => {
  const box = new THREE.Box3()
  for (const part of furnish(level, COTTAGE.openings).group.children) if (part instanceof THREE.Mesh && part.material === material) box.expandByObject(part)
  return box
}

const built = new Map<number, ReturnType<typeof furnish>>()

beforeAll(async () => {
  withoutModels()
  for (const level of LEVELS) built.set(level, furnish(level))
  await loadRoomModels()
  serveModels('models/interiors/')
  server.use(
    http.get('*/models/interiors/:file', ({ params }) =>
      HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/interiors/${params.file}`)).buffer),
    ),
  )
  await loadRoomModels()
})

test.each(LEVELS)('at home level %i the authored fittings block, light and warm the room where the built ones did, for no more draws', (level) => {
  const before = built.get(level)
  if (!before) throw new Error(`no room built at level ${level}`)
  const after = furnish(level)
  const [was, is] = [cost(before.group), cost(after.group)]
  console.info(`[budget] cottage fittings at level ${level}: ${was.calls} calls and ${was.triangles} triangles built, ${is.calls} and ${is.triangles} authored`)

  expect(is, 'the fittings are still the ones built in code').not.toEqual(was)
  expect({ ...after, group: null, flames: Boolean(after.flames) }).toEqual({ ...before, group: null, flames: Boolean(before.flames) })
  expect(is.calls).toBeLessThanOrEqual(was.calls)
  expect(is.triangles).toBeLessThanOrEqual(was.triangles)
  expect(is.triangles, 'fittings with this little in them are a placeholder').toBeGreaterThan(15_000)
})

test('the sconce shades light at dusk at every level, the stove door glows before the chimney and the firebed in the hearth after it', () => {
  for (const level of LEVELS) expect(shown(level, glows.shade).isEmpty()).toBe(false)
  const ember = (level: number) => shown(level, glows.ember).getCenter(new THREE.Vector3())

  expect(ember(2).z).toBeGreaterThan(0.7)
  expect(ember(3).z).toBeLessThan(0.5)
  expect(ember(3).y).toBeLessThan(0.2)
})

test('the ladder up to the loft stands in the stairs corner only once the loft is built', () => {
  expect(shown(3, finishes.matte).min.x).toBeGreaterThan(0.5)
  expect(shown(4, finishes.matte).min.x).toBeLessThan(0.3)
})

test('the hearth burns authored flames over its logs, orange at the root and yellow at the tip, each clump flickering about its own foot', () => {
  for (const level of [0, 1, 2]) expect(furnish(level).flames).toBeNull()
  const clumps = furnish(3).flames?.children ?? []
  const firebox = new THREE.Box3(new THREE.Vector3(2.95, 0.05, 0.1), new THREE.Vector3(4.05, 0.95, 0.5))
  const yellow = (geometry: THREE.BufferGeometry, end: 'min' | 'max') => {
    const position = geometry.getAttribute('position')
    const heights = Array.from({ length: position.count }, (_, i) => position.getY(i))
    return geometry.getAttribute('color').getY(heights.indexOf(Math[end](...heights)))
  }

  expect(clumps).toHaveLength(3)
  for (const clump of clumps) {
    const [flame] = clump.children
    if (!(flame instanceof THREE.Mesh)) throw new Error('a clump without its flame')
    expect(flame.material).toBe(glows.flame)
    expect(yellow(flame.geometry, 'max')).toBeGreaterThan(yellow(flame.geometry, 'min') + 0.2)
    clump.updateMatrixWorld(true)
    const still = new THREE.Box3().setFromObject(clump)
    expect(firebox.containsBox(still)).toBe(true)
    clump.scale.y = 0.85
    clump.updateMatrixWorld(true)
    const low = new THREE.Box3().setFromObject(clump)
    expect(low.min.y).toBeCloseTo(still.min.y)
    expect(low.max.y).toBeLessThan(still.max.y - 0.02)
  }
})
