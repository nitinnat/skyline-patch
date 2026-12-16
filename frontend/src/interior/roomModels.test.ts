import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeAll, expect, test, vi } from 'vitest'
import { merged } from '../farm/farmModels'
import { server } from '../test/handlers'
import { serveModels, withoutModels } from '../test/models'
import { furnitureFiles } from '../test/furniture'
import { ALMANAC, COTTAGE, furnishCottage, SEED_TIN, SKETCHBOOK } from './cottage'
import type { Opening } from './plan'
import { authoredFittings, loadRoomModels } from './roomModels'
import { furnishShed, SHELF_SLOTS, slotAt } from './shed'
import { createFinishes } from './shell'
import { DISPLAYS, furnishShop } from './shop'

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
const ROOMS = { shed: () => furnishShed(4, finishes, glows), shop: () => furnishShop(4, finishes, glows) }
const builtRooms = new Map<'shed' | 'shop', ReturnType<typeof furnishShed>>()

// How high the first of the fittings stands straight below x, `from`, z.
function landing(group: THREE.Group, x: number, from: number, z: number) {
  group.updateMatrixWorld(true)
  const [hit] = new THREE.Raycaster(new THREE.Vector3(x, from, z), new THREE.Vector3(0, -1, 0)).intersectObject(group)
  return hit ? hit.point.y : -Infinity
}

beforeAll(async () => {
  withoutModels()
  for (const level of LEVELS) built.set(level, furnish(level))
  for (const key of ['shed', 'shop'] as const) builtRooms.set(key, ROOMS[key]())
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

test.each(['shed', 'shop'] as const)('the %s draws its authored fittings, blocking, lighting and keeping stations where the built ones did, for no more draws', (key) => {
  const before = builtRooms.get(key)
  if (!before) throw new Error(`no ${key} built`)
  const after = ROOMS[key]()
  const [was, is] = [cost(before.group), cost(after.group)]
  console.info(`[budget] ${key} fittings: ${was.calls} calls and ${was.triangles} triangles built, ${is.calls} and ${is.triangles} authored`)

  expect(is, 'the fittings are still the ones built in code').not.toEqual(was)
  expect({ ...after, group: null }).toEqual({ ...before, group: null })
  expect(is.calls).toBeLessThanOrEqual(was.calls)
  expect(is.triangles, 'fittings with this little in them are a placeholder').toBeGreaterThan(15_000)
})

test.each([
  ['shed', [2.65, 5.35], 2.05],
  ['shop', [2, 7.5], 2.39],
] as const)('the %s lamps light at dusk where the room lights them', (key, xs, y) => {
  const shades = new THREE.Box3()
  for (const part of ROOMS[key]().group.children) if (part instanceof THREE.Mesh && part.material === glows.shade) shades.expandByObject(part)

  for (const x of xs) expect(shades.containsPoint(new THREE.Vector3(x, y, shades.getCenter(new THREE.Vector3()).z))).toBe(true)
  expect(shades.max.x - shades.min.x).toBeLessThan(xs[1] - xs[0] + 0.8)
})

test('the almanac lies open on the window seat at its station, read from the floor before it', async () => {
  serveModels('models/interiors/', 'models/furniture/')
  server.use(furnitureFiles())
  await loadRoomModels()
  const { group, stations } = furnish(2)
  const seat = landing(group, 5.9, 2, 0.3)

  expect(stations).toContainEqual(ALMANAC)
  expect(ALMANAC.by).toEqual([{ x: 5, y: 0 }])
  expect(seat).toBeGreaterThan(0.67)
  expect(seat).toBeLessThan(0.8)
  expect(landing(group, 5.9, 2, 0.75), 'the floor before the seat stays clear').toBeLessThan(0.1)
})

test('the sketchbook lies open on the folded throw beside the almanac, leafed through from the floor before it', async () => {
  serveModels('models/interiors/', 'models/furniture/')
  server.use(furnitureFiles())
  await loadRoomModels()
  const { group, stations } = furnish(2)
  const pages = landing(group, 6.3, 2, 0.3)

  expect(stations).toContainEqual(SKETCHBOOK)
  expect(SKETCHBOOK.by).toEqual([{ x: 6, y: 0 }])
  expect(pages, 'the pages lie just over the throw').toBeGreaterThan(0.73)
  expect(pages).toBeLessThan(0.76)
  expect(landing(group, 6.3, 2, 0.75), 'the floor before the seat stays clear').toBeLessThan(0.1)
})

test('the seed tin stands open on the bookshelf over the stairs corner, looked in from the floor before it', async () => {
  serveModels('models/interiors/', 'models/furniture/')
  server.use(furnitureFiles())
  await loadRoomModels()
  const { group, stations } = furnish(2)
  const tin = landing(group, 1.7, 3, 0.14)

  expect(stations).toContainEqual(SEED_TIN)
  expect(SEED_TIN.by).toEqual([{ x: 1, y: 0 }])
  expect(tin, 'the envelopes stand over the shelf top').toBeGreaterThan(2.15)
  expect(tin).toBeLessThan(2.3)
  expect(landing(group, 1.65, 1.9, 0.14), 'nothing hangs under the shelf').toBeLessThan(0.1)
})

test('every stored piece in the shed stands on a clear shelf board', () => {
  const { group } = ROOMS.shed()
  for (let k = 0; k < SHELF_SLOTS; k++) {
    const [x, y, z] = slotAt(k)
    for (const [dx, dz] of [[0, 0], [-0.12, -0.08], [0.12, 0.08]]) expect(landing(group, x + dx, y + 0.4, z + dz), `slot ${k}`).toBeCloseTo(y, 1)
  }
})

test("each of the season's pieces in the shop stands on its display's cloth", () => {
  const { group } = ROOMS.shop()
  for (const { x, tall } of DISPLAYS) {
    for (const [dx, dz] of [[0, 0], [-0.2, -0.2], [0.2, 0.2]]) expect(landing(group, x + 0.5 + dx, 1.5, 2.5 + dz)).toBeCloseTo(tall + 0.03, 1)
  }
})

test('a part in a role the game does not know is left out, with one warning for its file however often and at whatever level its room is furnished', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const parts = new Map([
    ['Body', new THREE.BoxGeometry()],
    ['Ladder_Mystery', new THREE.BoxGeometry()],
    ['Hearth_Flame0', new THREE.BoxGeometry()],
  ])

  expect(authoredFittings(parts, ['', 'Hearth'], finishes, glows).map((mesh) => mesh.material)).toEqual([finishes.matte])
  expect(authoredFittings(parts, [''], finishes, glows).map((mesh) => mesh.material)).toEqual([finishes.matte])
  expect(warn).toHaveBeenCalledExactlyOnceWith('[roomModels] Skipped part Ladder_Mystery')
  warn.mockRestore()
})
