import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { beforeEach, expect, test, vi } from 'vitest'
import { serveDecor } from '../test/decor'
import { SHADOW_ONLY } from '../world/light'
import { AUTHORED_ONLY, DECOR, decoration, LANDMARKS, loadDecorModels, MADE, MARKS, PAVILION, WOOD, WORKING } from './decorModels'
import { builtDecoration, disposeOwned, Glow, TINT } from './farmModels'
import { builtFurniture, type FurnitureKey, furnitureModel } from './furnitureModels'
import { animatedModel, isAnimated } from './living'
import { type Baked, CHIME, DIAL, FROG, livingModel, MOVE } from './livingModels'
import { builtSeasonal, SEASONAL, seasonalModel } from './seasonalModels'

beforeEach(serveDecor)

const FURNISHED: FurnitureKey[] = [
  'mailbox',
  'garden_chair',
  'watering_can_stand',
  'garden_table',
  'picnic_blanket',
  'large_planter',
  'bird_feeder',
  'raised_bed',
  'adirondack_chair',
  'potting_bench',
  'bird_table',
  'string_lights',
  'sundial_planter',
  'heron_statue',
  'armillary',
  'pergola',
  'fountain',
  'gazebo',
  'porch_swing',
  'hammock_stand',
  'garden_barrow',
  'bistro_set',
  'trough_planter',
  'lantern_trio',
  'parasol',
  'fire_pit',
]
// The authored pieces drawn in the living decorations' shared layers, beside the code-built model each replaces.
const LIVING = [
  ...FURNISHED.map((key) => ({ key, built: () => builtFurniture(key), drawn: () => furnitureModel(key) })),
  ...SEASONAL.filter((key) => DECOR.some((decor) => decor === key)).map((key) => ({ key, built: () => builtSeasonal(key), drawn: () => seasonalModel(key) })),
  ...(['wind_chime', 'lamp_post', 'pond', 'bird_bath', 'trellis_arch', 'sundial'] as const).map((key) => ({ key, built: () => livingModel(key), drawn: () => animatedModel(key) })),
]

// How far each face of a piece's box may move from the code-built one's, so a placed piece stays on its tile.
const REACH = 0.1

const triangles = (geometry: THREE.BufferGeometry | null) => (geometry ? (geometry.index?.count ?? geometry.attributes.position.count) / 3 : 0)

const meshes = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part))
  return found
}

// A decoration's cost each frame: the meshes the view draws, one per material, and the triangles of those and of what
// the sun's shadow pass draws.
function cost(model: THREE.Object3D) {
  const seen = meshes(model).filter((mesh) => mesh.layers.isEnabled(0))
  const cast = meshes(model).filter((mesh) => mesh.castShadow)
  const view = seen.reduce((sum, { geometry }) => sum + triangles(geometry), 0)
  return { materials: seen.length, calls: seen.length + cast.length, view, triangles: view + cast.reduce((sum, { geometry }) => sum + triangles(geometry), 0) }
}

// The same for a piece of furniture, which draws in the living decorations' shared layers.
function bakedCost({ solid, detail, shadow, glass, ember }: Baked) {
  const view = triangles(solid) + triangles(detail) + triangles(glass) + triangles(ember)
  return { view, triangles: view + triangles(shadow) }
}

function bakedBox({ solid, detail }: Baked) {
  const box = new THREE.Box3()
  for (const layer of [solid, detail]) {
    if (!layer) continue
    layer.computeBoundingBox()
    if (layer.boundingBox) box.union(layer.boundingBox)
  }
  return box
}

function expectSameFootprint(was: THREE.Box3, is: THREE.Box3) {
  for (const corner of ['min', 'max'] as const)
    for (const axis of ['x', 'y', 'z'] as const) expect(Math.abs(is[corner][axis] - was[corner][axis]), `${corner}.${axis}`).toBeLessThan(REACH)
}

// The wildlife's pieces, authored with no code-built model before them.
const HABITAT = ['nest_box', 'bee_hotel', 'log_pile', 'winter_feeder']

test.each(DECOR.filter((key) => !isAnimated(key) && !HABITAT.includes(key)))('the authored %s stands where the code-built one did and costs no more to draw', async (key) => {
  expect(new TextDecoder().decode(new Uint8Array(readFileSync(`public/models/decor/${key}.glb`)))).toContain('meshopt_compression')
  const glow = new Glow()
  const built = builtDecoration(key, glow)
  await loadDecorModels()
  const authored = decoration(key, glow)

  const [before, after] = [cost(built), cost(authored)]
  console.info(`[budget] ${key}: ${before.calls} calls, ${before.view} + ${before.triangles - before.view} triangles built in code; ${after.calls} calls, ${after.view} + ${after.triangles - after.view} authored`)
  expect(meshes(authored)[0].material).toBe(TINT)
  expect(after.materials).toBeLessThanOrEqual(before.materials)
  expect(after.calls).toBeLessThanOrEqual(before.calls)
  expect(after.triangles).toBeLessThanOrEqual(before.triangles)
  expect(after.view).toBeLessThanOrEqual(before.view + 1500)
  expectSameFootprint(new THREE.Box3().setFromObject(built), new THREE.Box3().setFromObject(authored))
  const shadows = meshes(authored).filter((mesh) => mesh.castShadow)
  if (key === 'stepping_stone') expect(shadows).toEqual([])
  else expect(shadows.map((mesh) => mesh.layers.mask)).toEqual([1 << SHADOW_ONLY])
})

test.each([...LANDMARKS, ...WORKING.filter((key) => key !== 'henhouse'), ...MADE])('the piece %s is authored, stands on its one tile and draws cheaply', async (key) => {
  expect(new TextDecoder().decode(new Uint8Array(readFileSync(`public/models/decor/${key}.glb`)))).toContain('meshopt_compression')
  await loadDecorModels()
  const authored = decoration(key, new Glow())

  const { calls, view } = cost(authored)
  const box = new THREE.Box3().setFromObject(authored)
  expect(meshes(authored)[0].material).toBe(TINT)
  expect(calls).toBeLessThanOrEqual(3)
  expect(view).toBeLessThanOrEqual(2500)
  for (const axis of ['x', 'z'] as const) expect(Math.max(-box.min[axis], box.max[axis]), axis).toBeLessThanOrEqual(0.5)
  expect(box.min.y).toBeGreaterThan(-0.05)
  expect(meshes(authored).filter((mesh) => mesh.castShadow).map((mesh) => mesh.layers.mask)).toEqual([1 << SHADOW_ONLY])
})

test('the beeswax candles light at dusk as lamp glass, so moths and fireflies treat them as a lamp', async () => {
  await loadDecorModels()
  const glow = new Glow()
  const flames = meshes(decoration('beeswax_candles', glow)).filter((mesh) => mesh.material === glow.lamp)

  expect(flames).toHaveLength(1)
  glow.set(1)
  expect(glow.lamp.emissiveIntensity).toBeGreaterThan(0)
})

test('the henhouse is authored, stands on its 3 by 2 tiles and draws within the budget', async () => {
  expect(new TextDecoder().decode(new Uint8Array(readFileSync('public/models/decor/henhouse.glb')))).toContain('meshopt_compression')
  await loadDecorModels()
  const authored = decoration('henhouse', new Glow())

  const { calls, view } = cost(authored)
  const box = new THREE.Box3().setFromObject(authored)
  console.info(`[budget] henhouse: ${calls} calls, ${view} triangles`)
  expect(meshes(authored)[0].material).toBe(TINT)
  expect(calls).toBeLessThanOrEqual(3)
  expect(view).toBeLessThanOrEqual(12000)
  expect(Math.max(-box.min.x, box.max.x)).toBeLessThanOrEqual(1.5)
  expect(Math.max(-box.min.z, box.max.z)).toBeLessThanOrEqual(1)
  expect(box.min.y).toBeGreaterThan(-0.05)
})

test.each(AUTHORED_ONLY)('the Shop piece %s is authored, stands within its tiles and draws cheaply: its body, shadow and any lamp', async (key) => {
  expect(new TextDecoder().decode(new Uint8Array(readFileSync(`public/models/decor/${key}.glb`)))).toContain('meshopt_compression')
  await loadDecorModels()
  const authored = decoration(key, new Glow())

  const { calls, view } = cost(authored)
  const box = new THREE.Box3().setFromObject(authored)
  expect(meshes(authored)[0].material).toBe(TINT)
  expect(calls).toBeLessThanOrEqual(3)
  expect(view).toBeLessThanOrEqual(2500)
  expect(Math.max(-box.min.x, box.max.x)).toBeLessThanOrEqual(1)
  expect(Math.max(-box.min.z, box.max.z)).toBeLessThanOrEqual(0.5)
  expect(box.min.y).toBeGreaterThan(-0.05)
  expect(meshes(authored).filter((mesh) => mesh.castShadow).map((mesh) => mesh.layers.mask)).toEqual([1 << SHADOW_ONLY])
})

test.each(WOOD)('the gale-wood piece %s is authored, stands within its tiles and draws cheaply', async (key) => {
  expect(new TextDecoder().decode(new Uint8Array(readFileSync(`public/models/decor/${key}.glb`)))).toContain('meshopt_compression')
  await loadDecorModels()
  const authored = decoration(key, new Glow())

  const { calls, view } = cost(authored)
  const box = new THREE.Box3().setFromObject(authored)
  expect(meshes(authored)[0].material).toBe(TINT)
  expect(calls).toBeLessThanOrEqual(2)
  expect(view).toBeLessThanOrEqual(2500)
  expect(Math.max(-box.min.x, box.max.x)).toBeLessThanOrEqual(key === 'rustic_bench' ? 1 : 0.5)
  expect(Math.max(-box.min.z, box.max.z)).toBeLessThanOrEqual(0.5)
  expect(box.min.y).toBeGreaterThan(-0.05)
})

test.each(PAVILION)('the pavilion stage %s is authored, stands on its 3 by 3 tiles and draws within the budget', async (key) => {
  await loadDecorModels()
  const authored = decoration(key, new Glow())

  const { calls, view } = cost(authored)
  const box = new THREE.Box3().setFromObject(authored)
  expect(calls).toBeLessThanOrEqual(3)
  expect(view).toBeLessThanOrEqual(8000)
  for (const axis of ['x', 'z'] as const) expect(Math.max(-box.min[axis], box.max[axis]), axis).toBeLessThanOrEqual(1.5)
  expect(box.min.y).toBeGreaterThan(-0.05)
})

test.each(HABITAT)('the authored %s stands on its own tile and draws as one painted mesh and its shadow', async (key) => {
  expect(new TextDecoder().decode(new Uint8Array(readFileSync(`public/models/decor/${key}.glb`)))).toContain('meshopt_compression')
  await loadDecorModels()
  const authored = decoration(key, new Glow())
  const box = new THREE.Box3().setFromObject(authored)
  const { materials, view, triangles } = cost(authored)
  console.info(`[budget] ${key}: ${materials} material, ${view} + ${triangles - view} triangles`)
  expect(meshes(authored)[0].material).toBe(TINT)
  expect(materials).toBe(1)
  expect(view).toBeLessThan(3000)
  for (const axis of ['x', 'z'] as const) expect(Math.max(-box.min[axis], box.max[axis]), axis).toBeLessThan(0.5)
  expect(box.min.y).toBeGreaterThan(-0.01)
  expect(meshes(authored).filter((mesh) => mesh.castShadow).map((mesh) => mesh.layers.mask)).toEqual([1 << SHADOW_ONLY])
})

test.each(LIVING)('the authored $key stands where the code-built one did and costs no more to draw', async ({ key, built: build, drawn }) => {
  const built = build()
  await loadDecorModels()
  const authored = drawn()

  const [before, after] = [bakedCost(built), bakedCost(authored)]
  console.info(`[budget] ${key}: ${before.view} + ${before.triangles - before.view} triangles built in code; ${after.view} + ${after.triangles - after.view} authored`)
  expect(authored).not.toBe(built)
  expect(drawn(), 'every placement shares the one model').toBe(authored)
  expect(after.triangles).toBeLessThanOrEqual(before.triangles)
  expect(after.view).toBeLessThanOrEqual(before.view + 1500)
  expect(Math.abs(authored.height - built.height), 'the tap target stands as tall').toBeLessThan(REACH)
  expectSameFootprint(bakedBox(built), bakedBox(authored))
  for (const layer of ['detail', 'water', 'glass', 'ember', 'pool'] as const)
    if (authored[layer]) expect(built[layer], `the built ${key} draws a ${layer} layer`).not.toBeNull()
  for (const layer of [authored.solid, authored.detail, authored.glass, authored.ember])
    if (layer) expect(Object.keys(layer.attributes).sort()).toEqual(Object.keys(built.solid.attributes).sort())
})

test('the authored brazier burns in the fire layer and lights a pool, and the evergreen hangs lamp glass', async () => {
  await loadDecorModels()
  const { ember, pool, glass } = seasonalModel('brazier')

  expect(ember?.getAttribute('aMove').getW(0)).toBe(MOVE.flame)
  expect(pool).not.toBeNull()
  expect(glass).toBeNull()
  expect(seasonalModel('frosted_evergreen').glass).not.toBeNull()
})

test('the authored bird bath holds water, the lantern trio lights its glass and a pool, and the fire pit burns', async () => {
  await loadDecorModels()
  const bath = animatedModel('bird_bath')
  const trio = furnitureModel('lantern_trio')
  const pit = furnitureModel('fire_pit')

  bath.water?.computeBoundingBox()
  expect(bath.water?.boundingBox?.max.y).toBeCloseTo(livingModel('bird_bath').water?.getAttribute('position').getY(0) ?? 0, 2)
  expect(trio.glass).not.toBeNull()
  expect(trio.pool).not.toBeNull()
  expect(pit.ember?.getAttribute('aMove').getW(0)).toBe(MOVE.flame)
  expect(pit.pool).not.toBeNull()
})

test("the authored sundial's gnomon shadow stands on its dial, where the sun turns it", async () => {
  await loadDecorModels()
  const { detail, solid } = animatedModel('sundial')
  const moves = detail?.getAttribute('aMove')

  expect(moves?.count).toBe(3)
  expect(moves?.getY(0)).toBeCloseTo(DIAL.top, 2)
  expect(moves?.getW(0)).toBe(MOVE.shadow)
  solid.computeBoundingBox()
  expect(solid.boundingBox?.max.y).toBeCloseTo(DIAL.top + DIAL.gnomon, 2)
})

test("each of the brazier's flames licks about one point at its own foot, so it grows and leans whole", async () => {
  await loadDecorModels()
  const { ember } = seasonalModel('brazier')
  if (!ember) throw new Error('no fire')
  const position = ember.getAttribute('position')
  const moves = ember.getAttribute('aMove')
  const pivots = new Map<string, number>()
  for (let i = 0; i < moves.count; i++) {
    if (position.getY(i) < 0.6) continue
    const pivot = [moves.getX(i), moves.getY(i), moves.getZ(i)].map((n) => n.toFixed(3)).join(' ')
    pivots.set(pivot, Math.min(pivots.get(pivot) ?? Infinity, position.getY(i) - moves.getY(i)))
  }

  expect(pivots.size).toBeGreaterThan(1)
  expect(pivots.size).toBeLessThanOrEqual(8)
  expect([...pivots.values()].every((above) => above > 0)).toBe(true)
})

test('the authored chime swings whole from the tip of its hook, and each feeder from its own', async () => {
  await loadDecorModels()
  const hooks = (baked: Baked) => {
    const moves = baked.solid.getAttribute('aMove')
    const found = new Set<string>()
    for (let i = 0; i < moves.count; i++) if (moves.getW(i) === MOVE.hang) found.add([moves.getX(i), moves.getY(i), moves.getZ(i)].map((n) => n.toFixed(2)).join(' '))
    return [...found].map((hook) => hook.split(' ').map(Number))
  }

  const chime = hooks(animatedModel('wind_chime'))
  expect(chime).toHaveLength(1)
  expect(chime[0][0]).toBeCloseTo(CHIME.x, 1)
  expect(chime[0][1]).toBeCloseTo(CHIME.y, 1)
  expect(hooks(furnitureModel('bird_feeder')).map(([x]) => Math.sign(x)).sort()).toEqual([-1, 1])
})

// Each distinct pivot the vertices of `layer` moving by `code` turn about.
function pivots(layer: THREE.BufferGeometry | null, code: number) {
  const moves = layer?.getAttribute('aMove')
  const found = new Set<string>()
  if (moves) for (let i = 0; i < moves.count; i++) if (moves.getW(i) === code) found.add([moves.getX(i), moves.getY(i), moves.getZ(i)].map((n) => n.toFixed(3)).join(' '))
  return [...found].map((pivot) => pivot.split(' ').map(Number))
}

test('the authored hammock rocks whole about the eyes its ropes hang from, and its posts stand still', async () => {
  await loadDecorModels()
  const { solid } = seasonalModel('hammock')
  const rocking = pivots(solid, MOVE.rock)

  expect(rocking).toHaveLength(1)
  expect(rocking[0][0]).toBeCloseTo(0, 2)
  expect(rocking[0][1]).toBeGreaterThan(1)
  expect(pivots(solid, MOVE.still)).not.toHaveLength(0)
})

test.each([
  ['porch_swing', 1.85],
  ['hammock_stand', 1.1],
] as const)('the authored %s rocks its seat whole about one point at the top of its ropes, and its frame stands still', async (key, top) => {
  await loadDecorModels()
  const { solid } = furnitureModel(key)
  const rocking = pivots(solid, MOVE.rock)

  expect(rocking).toHaveLength(1)
  expect(rocking[0][0]).toBeCloseTo(0, 2)
  expect(rocking[0][1]).toBeGreaterThan(top)
  expect(pivots(solid, MOVE.still)).not.toHaveLength(0)
})

test("the authored pergola's roses sway in sprays, each bending about its own foot high on the frame", async () => {
  await loadDecorModels()
  const { detail } = furnitureModel('pergola')
  const feet = new Set(pivots(detail, MOVE.stalk).map(([, y]) => y))
  const position = detail?.getAttribute('position')
  const moves = detail?.getAttribute('aMove')
  let reach = 0
  for (let i = 0; i < (position?.count ?? 0); i++) reach = Math.max(reach, (position?.getY(i) ?? 0) - (moves?.getY(i) ?? 0))

  expect(feet.size).toBeGreaterThan(10)
  expect(Math.max(...feet)).toBeGreaterThan(2)
  expect(reach, 'no spray is taller than a stretch of cane').toBeLessThan(0.8)
})

test("the authored leaf pile's loose leaves each scatter about their own foot, in the layer that casts no shadow", async () => {
  await loadDecorModels()
  const { solid, detail } = seasonalModel('leaf_pile')

  expect(pivots(detail, MOVE.scatter).length).toBeGreaterThan(20)
  expect(pivots(solid, MOVE.scatter)).toEqual([])
})

test('the lamp post and the string lights light glass that pools light at dusk, and each bulb swings with its socket', async () => {
  await loadDecorModels()
  const lamp = animatedModel('lamp_post')
  const lights = furnitureModel('string_lights')
  const pivots = (geometry: THREE.BufferGeometry | null, code: number) => {
    const moves = geometry?.getAttribute('aMove')
    const found = new Set<string>()
    for (let i = 0; i < (moves?.count ?? 0); i++)
      if (moves?.getW(i) === code) found.add([moves.getX(i), moves.getY(i), moves.getZ(i)].map((n) => n.toFixed(3)).join(' '))
    return [...found].sort()
  }

  expect(lamp.pool).not.toBeNull()
  expect(pivots(lamp.glass, MOVE.still).length).toBeGreaterThan(0)
  expect(lights.pool).not.toBeNull()
  expect(pivots(lights.glass, MOVE.still)).toEqual([])
  expect(pivots(lights.glass, MOVE.hang)).toHaveLength(11)
  expect(pivots(lights.glass, MOVE.hang)).toEqual(pivots(lights.solid, MOVE.hang))
  expect(seasonalModel('frosted_evergreen').pool).toBeNull()
})

test('the authored pond holds water and its frog puffs its throat on the lily pad where the game listens for it', async () => {
  await loadDecorModels()
  const { water, detail } = animatedModel('pond')
  const moves = detail?.getAttribute('aMove')
  const throat = Array.from({ length: moves?.count ?? 0 }, (_, i) => i).filter((i) => moves?.getW(i) === MOVE.throat)

  expect(water?.getAttribute('aMove').getW(0)).toBe(MOVE.still)
  expect(throat.length).toBeGreaterThan(0)
  for (const i of throat) expect(Math.hypot((moves?.getX(i) ?? 0) - FROG.x, (moves?.getZ(i) ?? 0) - FROG.z)).toBeLessThan(0.1)
})

test("the sundial planter's gnomon shadow turns about the dial's middle", async () => {
  await loadDecorModels()
  const moves = furnitureModel('sundial_planter').detail?.getAttribute('aMove')
  const wedge = Array.from({ length: moves?.count ?? 0 }, (_, i) => i).filter((i) => moves?.getW(i) === MOVE.shadow)

  expect(wedge).toHaveLength(3)
  for (const i of wedge) {
    expect(moves?.getX(i)).toBeCloseTo(0, 3)
    expect(moves?.getY(i)).toBeCloseTo(0.531, 3)
    expect(moves?.getZ(i)).toBeCloseTo(0, 3)
  }
})

test('two fence sections laid end to end meet with no gap and no overlap', async () => {
  await loadDecorModels()
  const glow = new Glow()
  const [left, right] = [decoration('fence', glow), decoration('fence', glow)]
  right.position.x = 1
  const [a, b] = [new THREE.Box3().setFromObject(left), new THREE.Box3().setFromObject(right)]

  expect(a.max.x).toBeCloseTo(0.5, 3)
  expect(b.min.x).toBeCloseTo(a.max.x, 3)
})

test('the lantern lights its glass with the lamp material', async () => {
  await loadDecorModels()
  const glow = new Glow()

  expect(meshes(decoration('lantern', glow)).some((mesh) => mesh.material === glow.lamp)).toBe(true)
})

test('every placed copy shares the authored geometry, which clearing the farm leaves for the next draw', async () => {
  await loadDecorModels()
  const glow = new Glow()
  const farm = new THREE.Group().add(decoration('barrel', glow), decoration('barrel', glow))
  const [first, second] = farm.children.map((model) => meshes(model)[0].geometry)
  const freed = vi.fn()
  first.addEventListener('dispose', freed)

  disposeOwned(farm)

  expect(second).toBe(first)
  expect(freed).not.toHaveBeenCalled()
})

test('a piece whose file cannot be had stays built in code, and frees what it built', async () => {
  vi.resetModules()
  const { modelFiles } = await import('../world/modelFiles')
  vi.spyOn(modelFiles, 'fetch').mockRejectedValue(new TypeError('offline'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const fresh = await import('./decorModels')
  const models = await import('./farmModels')
  const furniture = await import('./furnitureModels')
  await fresh.loadDecorModels()
  const glow = new models.Glow()
  const barrel = fresh.decoration('barrel', glow)
  const freed = vi.fn()
  meshes(barrel)[0].geometry.addEventListener('dispose', freed)

  expect(meshes(barrel).some((mesh) => mesh.material === models.TINT)).toBe(false)
  expect(furniture.furnitureModel('mailbox').detail).not.toBeNull()
  const seasonal = await import('./seasonalModels')
  for (const key of ['deck_chair', 'hammock', 'citrus_crate', 'pumpkin_stack', 'leaf_pile', 'wheelbarrow'] as const)
    expect(seasonal.seasonalModel(key)).toBe(seasonal.builtSeasonal(key))
  const living = await import('./living')
  const built = await import('./livingModels')
  for (const key of ['potting_bench', 'bird_table', 'string_lights', 'sundial_planter'] as const)
    expect(furniture.furnitureModel(key)).toBe(furniture.builtFurniture(key))
  for (const key of ['lamp_post', 'pond'] as const) expect(living.animatedModel(key)).toBe(built.livingModel(key))
  models.disposeOwned(barrel)
  expect(freed).toHaveBeenCalled()
})

test('a piece whose file failed is asked for again by the next load, and is authored once it arrives', async () => {
  vi.resetModules()
  const { modelFiles } = await import('../world/modelFiles')
  const asked = vi.spyOn(modelFiles, 'fetch').mockImplementation(async (path) => new Response(new Uint8Array(readFileSync(`public/${path}`))))
  asked.mockRejectedValueOnce(new TypeError('offline'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const fresh = await import('./decorModels')
  const models = await import('./farmModels')
  const glow = new models.Glow()
  const [first] = fresh.DECOR
  const authored = () => meshes(fresh.decoration(first, glow)).some((mesh) => mesh.material === models.TINT)

  await fresh.loadDecorModels()
  expect(authored()).toBe(false)
  await fresh.loadDecorModels()

  expect(asked.mock.calls.map(([path]) => path).filter((path) => path.startsWith('models/decor/'))).toEqual([...DECOR, ...LANDMARKS, ...PAVILION, ...WORKING, ...MARKS, ...AUTHORED_ONLY, ...MADE, ...WOOD].map((key) => `models/decor/${key}.glb`).concat(`models/decor/${first}.glb`))
  expect(authored()).toBe(true)
})
