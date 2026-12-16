import * as THREE from 'three'
import { afterEach, expect, test, vi } from 'vitest'
import type { FarmOut } from '../api/types'
import { demoFarm } from '../test/handlers'
import { countDraws, type DrawCount } from '../test/drawCount'
import { createLightRig, lightFor } from '../world/light'
import { CLEAR } from '../world/weatherModel'
import { Glow } from './farmModels'
import { planFarm } from './farmPlan'
import { FURNITURE, furnitureModel } from './furnitureModels'
import {
  archTurn,
  birdPose,
  chimeGap,
  chimeLevel,
  dialShadow,
  FLIGHT,
  LivingDecorations,
  visitTo,
  type World,
  yawFor,
} from './living'
import { LIVING, livingModel, MOVE } from './livingModels'
import { SEASONAL, seasonalModel } from './seasonalModels'

const played = vi.hoisted(() => vi.fn())
vi.mock('../audio', () => ({ sfx: { play: played } }))

const living: LivingDecorations[] = []
afterEach(() => {
  living.splice(0).forEach((layer) => layer.dispose())
  played.mockClear()
  vi.restoreAllMocks()
})

const triangles = (geometry: THREE.BufferGeometry) => (geometry.index?.count ?? 0) / 3

const seeded = (seed = 3) => () => {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}

function layer(keys: string[], off: number[] = []) {
  const farm: FarmOut = {
    ...demoFarm,
    decorations: keys.map((item_key, i) => ({ id: i + 1, item_key, x: 4 + i * 3, y: 20, turns: 0, lit: !off.includes(i) })),
  }
  const made = new LivingDecorations(new Glow(), seeded())
  living.push(made)
  const proxies = made.set(planFarm(farm).decorations, farm)
  return { made, proxies, farm }
}

const DAY = { elevation: 40, azimuth: 180, phase: 'day', day: 1, dusk: 0, night: 0 } as const

const world = (overrides: Partial<World> = {}): World => ({
  hero: new THREE.Vector3(4.5, 0, 20.5),
  look: CLEAR,
  sun: DAY,
  glow: 0,
  ...overrides,
})

const run = (made: LivingDecorations, seconds: number, at: World, each: () => void = () => {}) => {
  for (let t = 0; t < seconds; t += 1 / 30) {
    made.tick(1 / 30, at)
    each()
  }
}

const reduce = () =>
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) =>
    Object.assign(new EventTarget(), { matches: true, media: query, onchange: null, addListener() {}, removeListener() {} }),
  )

test.each(LIVING)('the %s model builds once and is shared by every placement', (key) => {
  const model = livingModel(key)

  expect(livingModel(key)).toBe(model)
  expect(triangles(model.solid)).toBeGreaterThan(100)
  expect(['color', 'aRough', 'aMove', 'aFoot'].every((name) => model.solid.getAttribute(name))).toBe(true)
  expect(Boolean(model.water)).toBe(key === 'pond' || key === 'bird_bath')
  expect(Boolean(model.glass) && Boolean(model.pool)).toBe(key === 'lamp_post')
  const layers = [model.solid, model.water, model.glass, model.pool].flatMap((geometry) => (geometry ? [geometry] : []))
  const values = layers.flatMap((geometry) => Object.values(geometry.attributes).flatMap(({ array }) => Array.from(array)))
  expect(values.every(Number.isFinite)).toBe(true)
})

test('every placement of all six kinds draws as at most one mesh per layer, with a hidden box to tap on each', () => {
  const { made, proxies } = layer([...LIVING, ...LIVING])
  const drawn = made.group.children.filter((child) => child.visible && child instanceof THREE.Mesh)

  expect(drawn.map(({ name }) => name).sort()).toEqual(['living-detail', 'living-glass', 'living-pool', 'living-shadow', 'living-solid', 'living-water'])
  expect(proxies).toHaveLength(12)
  expect(proxies.every((proxy) => !proxy.visible && proxy.userData.tile)).toBe(true)
})

test('every vertex knows the foot of the decoration it belongs to, so the shader can stand it upright', () => {
  const { made, proxies } = layer(['lamp_post', 'wind_chime'])
  const feet = new Set(proxies.map(({ position }) => position.toArray().join()))

  for (const name of ['living-solid', 'living-detail', 'living-glass']) {
    const mesh = made.group.getObjectByName(name)
    if (!(mesh instanceof THREE.Mesh)) throw new Error(`no ${name}`)
    const foot = mesh.geometry.getAttribute('aFoot')
    const seen = new Set(Array.from({ length: foot.count }, (_, i) => [foot.getX(i), foot.getY(i), foot.getZ(i)].join()))
    expect([...seen].every((at) => feet.has(at))).toBe(true)
  }
})

test('putting decorations away frees what their meshes held', () => {
  const { made, farm } = layer(['pond', 'lamp_post'])
  const geometries = made.group.children.flatMap((child) => (child instanceof THREE.Mesh && child.visible ? [child.geometry] : []))
  const freed = geometries.map((geometry) => vi.spyOn(geometry, 'dispose'))

  made.set([], farm)

  expect(freed.every((spy) => spy.mock.calls.length === 1)).toBe(true)
  expect(made.group.children.filter((child) => child.name.startsWith('living'))).toEqual([])
})

test('the same placements are not rebuilt', () => {
  const { made, farm, proxies } = layer(['sundial'])

  expect(made.set(planFarm(farm).decorations, farm)).toBe(proxies)
})

test('the chime is silent in calm air and louder the stronger the wind, and fades with distance', () => {
  expect(chimeLevel(5, 0)).toBe(0)
  expect(chimeLevel(8, 0)).toBeGreaterThan(0)
  expect(chimeLevel(8, 0)).toBeLessThan(chimeLevel(14, 0))
  expect(chimeLevel(14, 0)).toBeLessThan(chimeLevel(25, 0))
  expect(chimeLevel(28, 0)).toBe(1)
  expect(chimeLevel(25, 3)).toBeLessThan(chimeLevel(25, 1))
  expect(chimeLevel(25, 20)).toBe(0)
  expect(chimeGap(25)).toBeLessThan(chimeGap(8))
})

test('a placed chime rings with the wind near the hero, louder and more often in a storm, and never when calm', () => {
  const { made } = layer(['wind_chime'])
  const gains = (mph: number) => {
    played.mockClear()
    run(made, 60, world({ look: { ...CLEAR, wind: mph } }))
    return played.mock.calls.filter(([name]) => name === 'chime').map(([, options]) => options.gain)
  }

  expect(gains(4)).toEqual([])
  const breezy = gains(12)
  const storm = gains(28)
  expect(breezy.length).toBeGreaterThan(0)
  expect(storm.length).toBeGreaterThan(breezy.length)
  expect(Math.min(...storm)).toBeGreaterThan(Math.max(...breezy))
})

test('the chime still rings with reduced motion, while nothing sways and the water is still', () => {
  reduce()
  const { made } = layer(['wind_chime', 'pond'])

  run(made, 30, world({ look: { ...CLEAR, wind: 25, rain: 0.6 } }))

  expect(played.mock.calls.some(([name]) => name === 'chime')).toBe(true)
  expect([made.uniforms.uTime.value, made.uniforms.uSway.value, made.uniforms.uSwing.value]).toEqual([0, 0, 0])
})

test('rain makes rings on the water in proportion to how hard it falls', () => {
  const { made } = layer(['pond'])

  made.tick(1 / 30, world())
  expect(made.uniforms.uRain.value).toBe(0)
  made.tick(1 / 30, world({ look: { ...CLEAR, rain: 0.6 } }))
  expect(made.uniforms.uRain.value).toBe(0.6)
})

test('the frog croaks at dusk and keeps quiet by day', () => {
  const { made } = layer(['pond'])
  const dusk = world({ sun: { elevation: 2, azimuth: 270, phase: 'dusk', day: 0.2, dusk: 0.8, night: 0 } })

  run(made, 30, world())
  expect(played).not.toHaveBeenCalled()
  run(made, 30, dusk)
  expect(played.mock.calls.some(([name]) => name === 'croak')).toBe(true)
})

test('the sundial shadow falls away from the sun, longer when it is low, and fades at night and under cloud', () => {
  const morning = dialShadow({ azimuth: 100, elevation: 20 }, 0)
  const noon = dialShadow({ azimuth: 180, elevation: 60 }, 0)
  const evening = dialShadow({ azimuth: 260, elevation: 20 }, 0)

  expect(morning.x).toBeLessThan(0)
  expect(evening.x).toBeGreaterThan(0)
  expect(noon.z).toBeLessThan(0)
  expect(Math.hypot(noon.x, noon.z)).toBeLessThan(Math.hypot(morning.x, morning.z))
  expect(noon.shade).toBe(1)
  expect(dialShadow({ azimuth: 0, elevation: -20 }, 0).shade).toBe(0)
  expect(dialShadow({ azimuth: 180, elevation: 60 }, 1).shade).toBeLessThan(0.5)
})

test('the sundial follows the sun the scene computes', () => {
  const { made } = layer(['sundial'])

  made.tick(1 / 30, world({ sun: { ...DAY, elevation: 20, azimuth: 100 } }))
  const morning = made.uniforms.uShadow.value.clone()
  made.tick(1 / 30, world({ sun: { ...DAY, elevation: 20, azimuth: 260 } }))

  expect(morning.x).toBeLessThan(0)
  expect(made.uniforms.uShadow.value.x).toBeGreaterThan(0)
})

test('a visiting bird flies in, sits on the rim dipping to drink, and flies off', () => {
  const visit = visitTo(new THREE.Vector3(10.5, 0, 20.5), seeded())
  const at = (t: number) => birdPose(visit, t, false)

  expect(at(0).position.distanceTo(visit.from)).toBeLessThan(0.01)
  expect(at(0.1).flap).not.toBe(0)
  expect(at(FLIGHT + 0.1).position).toEqual(visit.perch)
  expect(visit.perch.distanceTo(new THREE.Vector3(10.5, visit.perch.y, 20.5))).toBeCloseTo(0.34)
  expect(at(FLIGHT + visit.dips[0] + 0.25).pitch).toBeGreaterThan(0.5)
  expect(at(FLIGHT * 2 + visit.stay - 0.01).position.distanceTo(visit.perch)).toBeGreaterThan(3)
  expect(at(FLIGHT * 2 + visit.stay + 0.01).done).toBe(true)
})

test('with reduced motion the bird only sits on the rim, then is gone', () => {
  const visit = visitTo(new THREE.Vector3(10.5, 0, 20.5), seeded())

  for (const t of [0, 1, visit.stay - 0.1])
    expect(birdPose(visit, t, true)).toMatchObject({ position: visit.perch, pitch: 0, flap: 0, done: false })
  expect(birdPose(visit, visit.stay, true).done).toBe(true)
})

test('birds visit the bath by day in fair weather, never at night or in rain', () => {
  const { made } = layer(['bird_bath'])
  const bird = made.group.children.find((child) => child instanceof THREE.Mesh && !child.name && child.castShadow)
  let seen = 0
  const count = () => {
    if (bird?.visible) seen++
  }

  run(made, 120, world({ glow: 1 }), count)
  run(made, 120, world({ look: { ...CLEAR, rain: 0.6 } }), count)
  expect(seen).toBe(0)
  run(made, 120, world(), count)
  expect(seen).toBeGreaterThan(0)
})

test('the lamps light the grass around them only after dusk', () => {
  const { made } = layer(['lamp_post'])
  const pool = made.group.getObjectByName('living-pool')

  made.tick(1 / 30, world())
  expect(pool?.visible).toBe(false)
  made.tick(1 / 30, world({ glow: 0.8 }))
  expect(pool?.visible).toBe(true)
})

test('a switched-off lamp keeps its glass, dark, among the stone and wood, and lights no grass, in no more draws', () => {
  const keys = ['lamp_post', 'lantern_trio', 'string_lights']
  const lit = layer(keys).made
  const oneOff = layer(keys, [0]).made
  const allOff = layer(keys, [0, 1, 2]).made
  const count = (made: LivingDecorations, name: string) => {
    const mesh = made.group.getObjectByName(name)
    return mesh instanceof THREE.Mesh ? mesh.geometry.getAttribute('position').count : 0
  }
  const drawn = (made: LivingDecorations) => made.group.children.filter((child) => child.visible && child instanceof THREE.Mesh).length

  expect(count(oneOff, 'living-glass')).toBeLessThan(count(lit, 'living-glass'))
  expect(count(oneOff, 'living-solid') - count(lit, 'living-solid')).toBe(count(lit, 'living-glass') - count(oneOff, 'living-glass'))
  expect(count(oneOff, 'living-pool')).toBeLessThan(count(lit, 'living-pool'))
  expect(count(allOff, 'living-glass') + count(allOff, 'living-pool')).toBe(0)
  for (const made of [oneOff, allOff]) expect(drawn(made)).toBeLessThanOrEqual(drawn(lit))
})

test('switching a lamp redraws the layers', () => {
  const { made, farm } = layer(['lamp_post'])
  const before = made.group.getObjectByName('living-pool')
  made.set(planFarm({ ...farm, decorations: [{ ...farm.decorations[0], lit: false }] }).decorations, farm)

  expect(before?.parent).toBeNull()
  expect(made.group.getObjectByName('living-pool')).toBeUndefined()
})

test('an arch opens across a path that runs east to west through it, and north to south otherwise', () => {
  const map = (...rows: string[]): FarmOut => ({ ...demoFarm, layout: { ...demoFarm.layout, rows } })

  expect(archTurn(map('ttttt', 'tpgpt', 'ttttt'), { x: 2, y: 1 })).toBe(Math.PI / 2)
  expect(archTurn(map('ttptt', 'tggpt', 'ttptt'), { x: 2, y: 1 })).toBe(0)
  expect(archTurn(map('ttttt', 'tgggt', 'ttttt'), { x: 2, y: 1 })).toBe(0)
})

test('a decoration faces its quarter turns, an arch on top of the way through it, and a sundial always north', () => {
  const across = { ...demoFarm, layout: { ...demoFarm.layout, rows: ['ttttt', 'tpgpt', 'ttttt'] } }
  const tile = { x: 2, y: 1 }

  expect(yawFor(across, { key: 'hammock', tile, turns: 1 })).toBeCloseTo(-Math.PI / 2)
  expect(yawFor(across, { key: 'trellis_arch', tile, turns: 1 })).toBeCloseTo(0)
  expect(yawFor(across, { key: 'trellis_arch', tile, turns: 2 })).toBeCloseTo(-Math.PI / 2)
  expect(yawFor(across, { key: 'sundial', tile, turns: 3 })).toBe(0)
  expect(yawFor(across, { key: 'sundial_planter', tile, turns: 1 })).toBe(0)
})

test.each(SEASONAL)('the seasonal %s model builds once, shared, and stays on its own tiles', (key) => {
  const model = seasonalModel(key)
  const item = demoFarm.catalogue.find((entry) => entry.key === key)
  model.solid.computeBoundingBox()
  const box = model.solid.boundingBox ?? new THREE.Box3()

  expect(seasonalModel(key)).toBe(model)
  expect(triangles(model.solid)).toBeGreaterThan(100)
  expect(triangles(model.solid)).toBeLessThan(25_000)
  expect(Boolean(model.ember) && Boolean(model.pool)).toBe(key === 'brazier')
  expect(Boolean(model.glass)).toBe(key === 'frosted_evergreen')
  expect(model.water).toBeNull()
  expect(Math.max(-box.min.x, box.max.x)).toBeLessThanOrEqual((item?.w ?? 1) / 2)
  expect(Math.max(-box.min.z, box.max.z)).toBeLessThanOrEqual(0.5)
  expect(box.min.y).toBeGreaterThanOrEqual(-0.16)
  const layers = [model.solid, model.glass, model.ember].flatMap((geometry) => (geometry ? [geometry] : []))
  expect(layers.flatMap((geometry) => Object.values(geometry.attributes).flatMap(({ array }) => Array.from(array))).every(Number.isFinite)).toBe(true)
})

test.each(FURNITURE)('the %s builds once, shared, and stands on its own tiles, only a canopy reaching over', (key) => {
  const model = furnitureModel(key)
  const { w, h } = demoFarm.catalogue.find((entry) => entry.key === key) ?? { w: 0, h: 0 }
  const position = model.solid.getAttribute('position')
  const move = model.solid.getAttribute('aMove')
  const low = Array.from({ length: position.count }, (_, i) => i).filter((i) => position.getY(i) < 1.5 && move.getW(i) !== MOVE.shadow)

  expect(furnitureModel(key)).toBe(model)
  expect(triangles(model.solid)).toBeGreaterThan(300)
  expect(triangles(model.solid)).toBeLessThan(25_000)
  expect(Math.max(...low.map((i) => Math.abs(position.getX(i))))).toBeLessThanOrEqual(w / 2)
  expect(Math.max(...low.map((i) => Math.abs(position.getZ(i))))).toBeLessThanOrEqual(h / 2)
  expect(Math.min(...low.map((i) => position.getY(i)))).toBeGreaterThanOrEqual(-0.02)
  expect(Boolean(model.pool)).toBe(['fire_pit', 'lantern_trio', 'string_lights'].includes(key))
  const layers = [model.solid, model.water, model.glass, model.ember].flatMap((geometry) => (geometry ? [geometry] : []))
  expect(layers.flatMap((geometry) => Object.values(geometry.attributes).flatMap(({ array }) => Array.from(array))).every(Number.isFinite)).toBe(true)
})

test('every piece of furniture, placed twice, joins the living meshes with a pick box over its whole footprint', () => {
  const { made, proxies } = layer([...FURNITURE, ...FURNITURE])
  const drawn = made.group.children.filter((child) => child.visible && child instanceof THREE.Mesh)
  const gazebo = proxies[FURNITURE.indexOf('gazebo')]

  expect(drawn.map(({ name }) => name).sort()).toEqual(['living-detail', 'living-ember', 'living-glass', 'living-pool', 'living-shadow', 'living-solid', 'living-water'])
  expect(drawn.filter(({ castShadow }) => castShadow).map(({ name }) => name)).toEqual(['living-shadow'])
  expect(proxies).toHaveLength(FURNITURE.length * 2)
  expect([gazebo.scale.x, gazebo.scale.z]).toEqual([2.9, 2.9])
})

test("the shadow-only stand-in draws into the sun's shadow map and nowhere on screen", () => {
  const { made } = layer([...FURNITURE])
  const scene = new THREE.Scene().add(made.group)
  const rig = createLightRig(scene)
  rig.fit(new THREE.Vector3(10, 0, 10), 30)
  rig.apply(lightFor({ elevation: 60, azimuth: 180, phase: 'day', day: 1, dusk: 0, night: 0 }))
  const camera = new THREE.PerspectiveCamera(35, 1.6, 0.1, 400)
  camera.position.set(10, 40, 40)
  camera.lookAt(10, 0, 10)
  camera.updateProjectionMatrix()
  const tally = new Map<string, DrawCount>()

  countDraws(scene, camera, tally)

  expect(tally.get('shadow living-shadow')?.calls).toBe(1)
  expect(tally.has('view living-shadow')).toBe(false)
})

test('a full year of seasonal pieces joins the living meshes, adding only the fire layer', () => {
  const { made, proxies } = layer([...LIVING, ...SEASONAL])
  const drawn = made.group.children.filter((child) => child.visible && child instanceof THREE.Mesh)

  expect(drawn.map(({ name }) => name).sort()).toEqual(['living-detail', 'living-ember', 'living-glass', 'living-pool', 'living-shadow', 'living-solid', 'living-water'])
  expect(proxies).toHaveLength(LIVING.length + SEASONAL.length)
  expect(proxies.find(({ userData }) => userData.tile.x === 4 + (LIVING.length + 4) * 3)?.scale.x).toBe(1.9)
})

test('walking through a leaf pile lifts its leaves with a rustle, and they settle once the hero has passed', () => {
  const { made, farm } = layer(['leaf_pile'])
  const [pile] = planFarm(farm).decorations
  const hero = new THREE.Vector3(pile.x - 1.2, 0, pile.z)

  run(made, 1.6, world({ hero }), () => hero.setX(hero.x + 1 / 30))
  expect(made.uniforms.uStir.value).toBeGreaterThan(0.9)
  expect(made.uniforms.uStirAt.value.x).toBeCloseTo(hero.x - 1 / 30, 2)
  expect(played.mock.calls.filter(([name]) => name === 'rustle')).toHaveLength(1)

  hero.set(pile.x + 3, 0, pile.z)
  run(made, 3, world({ hero }))
  expect(made.uniforms.uStir.value).toBe(0)
})

test('standing still in a leaf pile, or with reduced motion, leaves the leaves lying', () => {
  const { made, farm } = layer(['leaf_pile'])
  const [pile] = planFarm(farm).decorations

  run(made, 2, world({ hero: new THREE.Vector3(pile.x, 0, pile.z) }))
  expect(made.uniforms.uStir.value).toBe(0)

  reduce()
  const hero = new THREE.Vector3(pile.x - 1, 0, pile.z)
  run(made, 1, world({ hero }), () => hero.setX(hero.x + 1 / 30))
  expect(made.uniforms.uStir.value).toBe(0)
  expect(played).not.toHaveBeenCalled()
})

test('a brazier burns low by day and glows and crackles softly at night, heard only nearby', () => {
  const { made, farm } = layer(['brazier'])
  const [brazier] = planFarm(farm).decorations
  const near = new THREE.Vector3(brazier.x + 1, 0, brazier.z)
  const crackles = (at: World) => {
    played.mockClear()
    run(made, 30, at)
    return played.mock.calls.filter(([name]) => name === 'crackle')
  }

  expect(crackles(world({ hero: near, glow: 0 }))).toEqual([])
  const day = made.uniforms.uFlame.value
  const evening = crackles(world({ hero: near, glow: 1 }))
  expect(evening.length).toBeGreaterThan(4)
  expect(Math.max(...evening.map(([, options]) => options.gain))).toBeLessThanOrEqual(0.7)
  expect(made.uniforms.uFlame.value).toBeGreaterThan(day)
  expect(crackles(world({ hero: new THREE.Vector3(brazier.x + 12, 0, brazier.z), glow: 1 }))).toEqual([])
})
