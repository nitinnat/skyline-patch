import * as THREE from 'three'
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest'
import type { FarmOut } from '../api/types'
import { planFarm } from '../farm/farmPlan'
import { demoFarm } from '../test/handlers'
import { plantedBeds } from '../test/beds'
import { withoutModels } from '../test/models'
import { now, runMotion } from '../world/motion'
import { only } from '../world/season'
import { BedModels, FRAME_H } from './bedModel'
import { moonlitCloth } from './frostCover'

const SEASON = { season: 'winter', progress: 0.5, mix: only('winter') } as const

const sheltered = (farm: FarmOut, covered = true) => ({
  ...farm,
  pots: farm.pots.map((pot) => (farm.beds.some(({ pot_id }) => pot_id === pot.id) ? { ...pot, sheltered: covered } : pot)),
})

function build(farm: FarmOut, models: BedModels, index = 0) {
  const planned = planFarm(farm).pots.find(({ pot }) => pot.id === farm.beds[index].pot_id)
  const model = planned && models.model(planned, farm, SEASON)
  if (!model) throw new Error('no bed model')
  model.updateMatrixWorld(true)
  return model
}

// One crop a bed, which is all a test about the cover needs and a fraction of the cost of building every crop.
const planted = (): FarmOut => {
  const farm = plantedBeds(demoFarm)
  return { ...farm, pots: farm.pots.map((pot) => ({ ...pot, plants: pot.plants.slice(0, 1) })) }
}

const coverOf = (model: THREE.Object3D) => model.getObjectByName('bed-cover')
const settle = (seconds = 1) => runMotion(now() + seconds)

const models: BedModels[] = []
const fresh = () => {
  const made = new BedModels()
  models.push(made)
  return made
}
const original = window.matchMedia
afterEach(() => {
  settle(5)
  models.splice(0).forEach((made) => made.dispose())
  window.matchMedia = original
})

// Both beds sheltered from their first draw, built once for the tests that only look at them.
const coveredBeds = new BedModels()
let covered: THREE.Object3D[] = []
beforeAll(() => {
  withoutModels()
  const farm = sheltered(plantedBeds(demoFarm, 'blooming'))
  covered = [build(farm, coveredBeds, 0), build(farm, coveredBeds, 1)]
})
afterAll(() => coveredBeds.dispose())

test('a sheltered bed wears one cover the length and width of the bed, over its tallest crop', () => {
  const [model] = covered

  const cover = coverOf(model)
  if (!(cover instanceof THREE.Mesh)) throw new Error('no cover')
  const size = new THREE.Box3().setFromObject(cover).getSize(new THREE.Vector3())
  const crops = new THREE.Box3().setFromObject(model.getObjectByName('bed-crops') ?? model)
  expect(model.getObjectsByProperty('name', 'bed-cover')).toHaveLength(1)
  expect(size.x).toBeCloseTo(8, 0)
  expect(size.z).toBeCloseTo(4.1, 0)
  expect(new THREE.Box3().setFromObject(cover).max.y).toBeGreaterThan(crops.max.y)
  expect(new THREE.Box3().setFromObject(cover).min.y).toBeLessThan(FRAME_H)
})

test('a bed out in the open has no cover', () => {
  expect(coverOf(build(planted(), fresh()))).toBeUndefined()
})

test('a turned bed turns its cover with it', () => {
  const farm = sheltered(planted())
  farm.decorations = farm.decorations.map((decoration) => (decoration.id === farm.beds[0].decoration_id ? { ...decoration, turns: 1 } : decoration))

  const cover = coverOf(build(farm, fresh()))

  const size = new THREE.Box3().setFromObject(cover ?? new THREE.Object3D()).getSize(new THREE.Vector3())
  expect(size.x).toBeCloseTo(4.1, 0)
  expect(size.z).toBeCloseTo(8, 0)
})

test('every cover is one mesh in the one material all covers share, drawn in a single pass', () => {
  const [first, second] = covered.map(coverOf).map((cover) => (cover instanceof THREE.Mesh ? cover.material : null))
  expect(first).toBeInstanceOf(THREE.Material)
  expect(second).toBe(first)
  expect(first instanceof THREE.Material && (first.side !== THREE.DoubleSide || first.forceSinglePass)).toBe(true)
})

test('answering Shelter unrolls the cover along the bed, and Bring back out rolls it away and takes it off', () => {
  const farm = planted()
  const beds = fresh()
  build(farm, beds)
  beds.sweep()

  const covering = coverOf(build(sheltered(farm), beds))
  beds.sweep()
  expect(covering?.visible).toBe(false)
  settle(0.2)
  const partway = covering?.scale.z ?? 0
  settle(1)
  expect(partway).toBeGreaterThan(0)
  expect(partway).toBeLessThan(1)
  expect(covering?.scale.z).toBe(1)
  expect(covering?.position.length()).toBeCloseTo(0)

  const uncovering = build(farm, beds)
  beds.sweep()
  expect(coverOf(uncovering)).toBe(covering)
  settle(0.2)
  expect(covering?.scale.z).toBeLessThan(1)
  settle(1)
  expect(coverOf(uncovering)).toBeUndefined()
})

test('a bed already sheltered when first drawn shows its cover at once', () => {
  expect(covered.map((model) => coverOf(model)?.scale.z)).toEqual([1, 1])
})

test('with reduced motion the cover goes on and comes off at once', () => {
  window.matchMedia = (query: string) => ({ ...original(query), matches: query.includes('reduce') })
  const farm = planted()
  const beds = fresh()
  build(farm, beds)

  const on = build(sheltered(farm), beds)
  expect(coverOf(on)?.scale.z).toBe(1)
  expect(coverOf(on)?.visible).toBe(true)
  expect(coverOf(build(farm, beds))).toBeUndefined()
})

test("a cover's geometry is freed when its bed is gone, when its crops outgrow it, and with the beds; the shared material with the beds", () => {
  const farm = sheltered(planted())
  const beds = new BedModels()
  const freed: string[] = []
  const watch = (model: THREE.Object3D, name: string) => {
    const cover = coverOf(model)
    if (!(cover instanceof THREE.Mesh)) throw new Error('no cover')
    cover.geometry.addEventListener('dispose', () => freed.push(name))
    return cover
  }
  const small = watch(build(farm, beds, 1), 'gone')
  watch(build(farm, beds, 0), 'outgrown')
  small.material.addEventListener('dispose', () => freed.push('material'))
  beds.sweep()

  build(farm, beds, 0)
  beds.sweep()
  expect(freed).toEqual(['gone'])

  const grown = structuredClone(farm)
  grown.pots = grown.pots.map((pot) => ({ ...pot, plants: pot.plants.map((plant) => ({ ...plant, stage: 'blooming' as const })) }))
  watch(build(grown, beds, 0), 'last')
  beds.sweep()
  expect(freed).toEqual(['gone', 'outgrown'])

  beds.dispose()
  expect(freed).toEqual(['gone', 'outgrown', 'last', 'material'])
})

test('the cloth glows a little by its own colour, more after dark, with a sheen that turns moonlight blue', () => {
  const fragment = moonlitCloth('#include <common>\n#include <emissivemap_fragment>')

  expect(fragment).toContain('uniform float uMoonlight;')
  expect(fragment).toContain('diffuseColor.rgb * (0.16 + 0.3 * uMoonlight)')
  expect(fragment).toContain('mix(vec3(0.22), vec3(0.62, 0.72, 0.95), uMoonlight) * sheen')
})
