import * as THREE from 'three'
import { expect, test } from 'vitest'
import type { FarmOut } from '../api/types'
import { planFarm } from '../farm/farmPlan'
import { demoFarm } from '../test/handlers'
import { plantedBeds, plantOf, planting } from '../test/beds'
import { only } from '../world/season'
import { BED_TRIANGLES, BedModels, bedGhost, FRAME_H, MOONLIT, moonlightAt, moonlit } from './bedModel'

const SEASON = { season: 'summer', progress: 0.5, mix: only('summer') } as const

const triangles = (root: THREE.Object3D) => {
  let count = 0
  root.traverse((part) => {
    if (part instanceof THREE.Mesh && part.visible) count += (part.geometry.index?.count ?? part.geometry.attributes.position.count) / 3
  })
  return count
}

function build(farm: FarmOut, models = new BedModels(), index = 0) {
  const planned = planFarm(farm).pots.find(({ pot }) => pot.id === farm.beds[index].pot_id)
  if (!planned) throw new Error('no bed pot')
  const model = models.model(planned, farm, SEASON)
  if (!model) throw new Error('no bed model')
  return model
}

test('a bed is its pot model: a frame with its lattice, and its crops merged by finish', () => {
  const farm = plantedBeds(demoFarm)

  const model = build(farm)

  const frame = model.getObjectByName('bed-frame')
  const crops = model.getObjectByName('bed-crops')
  expect(model.userData.potId).toBe(farm.beds[0].pot_id)
  expect(frame).toBeInstanceOf(THREE.Mesh)
  expect(crops?.children.length).toBeGreaterThan(0)
  expect(crops?.children.length).toBeLessThanOrEqual(4)
  const size = new THREE.Box3().setFromObject(frame ?? model).getSize(new THREE.Vector3())
  expect([size.x, size.z].map((side) => Math.round(side * 100) / 100)).toEqual([8, 4])
  expect(size.y).toBeCloseTo(FRAME_H + 0.05, 2)
})

test('a fully planted bed stays inside its share of triangles however many plants it holds', () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  farm.beds[0] = { ...bed, plantings: [planting(1, 'radish', 0, 0, 8, 4)] }
  farm.pots = farm.pots.map((pot) => (pot.id === bed.pot_id ? { ...pot, plants: [plantOf(1, 'radish')] } : pot))

  const crops = build(farm).getObjectByName('bed-crops')

  expect(crops && triangles(crops)).toBeLessThanOrEqual(BED_TRIANGLES * 1.1)
  expect(crops && triangles(crops)).toBeGreaterThan(BED_TRIANGLES * 0.3)
})

test('a turned bed turns its body; its hit box covers the turned footprint', () => {
  const farm = plantedBeds(demoFarm)
  farm.decorations = farm.decorations.map((decoration) => (decoration.id === farm.beds[0].decoration_id ? { ...decoration, turns: 1 } : decoration))

  const model = build(farm)

  const [body, hit] = [model.children[0], model.children.at(-1)]
  expect(body.rotation.y).toBeCloseTo(-Math.PI / 2)
  expect(hit?.scale.x).toBe(4)
  expect(hit?.scale.z).toBe(8)
})

test('a bed with a quest open carries its marker above its tallest crop', () => {
  const farm = plantedBeds(demoFarm)
  farm.pots = farm.pots.map((pot) => (pot.id === farm.beds[0].pot_id ? { ...pot, open_quest_kinds: ['water'] } : pot))

  const model = build(farm)

  const marker = model.userData.marker as THREE.Object3D
  expect(marker.position.y).toBeGreaterThan(new THREE.Box3().setFromObject(model.children[0]).max.y)
})

test('an unchanged bed keeps its body between builds, and a changed one is rebuilt and the old freed', () => {
  const farm = plantedBeds(demoFarm)
  const models = new BedModels()
  const first = build(farm, models).children[0]
  models.sweep()

  const again = build(farm, models).children[0]
  models.sweep()
  const crops = first.getObjectByName('bed-crops')?.children[0] as THREE.Mesh
  let freed = false
  crops.geometry.addEventListener('dispose', () => (freed = true))
  const grown = structuredClone(farm)
  grown.pots = grown.pots.map((pot) => ({ ...pot, plants: pot.plants.map((plant) => ({ ...plant, stage: 'blooming' as const })) }))
  const rebuilt = build(grown, models).children[0]

  expect(again).toBe(first)
  expect(rebuilt).not.toBe(first)
  expect(freed).toBe(true)
})

test('any other pot is left to the pot models', () => {
  const planned = planFarm(demoFarm).pots[0]

  expect(new BedModels().model(planned, demoFarm, SEASON)).toBeNull()
})

test('the preview of a bed being placed is its frame at its size', () => {
  const size = new THREE.Box3().setFromObject(bedGhost({ w: 4, h: 4 })).getSize(new THREE.Vector3())

  expect(Math.round(size.x * 100) / 100).toBe(4)
})

test('after dark a bed lifts a little by its own colour, to read against the moonlit grass, in a material freed with the beds', () => {
  const models = new BedModels()
  const frame = build(plantedBeds(demoFarm), models).getObjectByName('bed-frame')
  if (!(frame instanceof THREE.Mesh) || !(frame.material instanceof THREE.Material)) throw new Error('no bed frame')
  let freed = false
  frame.material.addEventListener('dispose', () => (freed = true))

  expect(moonlit('#include <common>\n#include <emissivemap_fragment>')).toContain('totalEmissiveRadiance += diffuseColor.rgb * uMoonlight;')
  expect([moonlightAt(0), moonlightAt(1)]).toEqual([0, MOONLIT])
  models.dispose()
  expect(freed).toBe(true)
})

const cropsOf = (model: THREE.Object3D) =>
  (model.getObjectByName('bed-crops')?.children ?? []).flatMap((part) => (part instanceof THREE.Mesh ? [part.geometry] : []))
const drawn = (geometries: THREE.BufferGeometry[]) => geometries.reduce((sum, { index }) => sum + (index?.count ?? 0) / 3, 0)

test('from a distant view the crops draw slimmed, made once and kept, and as built again close up; freeing the beds frees both', () => {
  const models = new BedModels()
  const model = build(plantedBeds(demoFarm), models)
  const near = cropsOf(model)

  models.distant(true)
  const far = cropsOf(model)
  models.distant(false)
  const back = cropsOf(model)
  models.distant(true)

  expect(drawn(far)).toBeLessThan(drawn(near) * 0.6)
  expect(back).toEqual(near)
  expect(cropsOf(model)).toEqual(far)
  const freed = new Set<THREE.BufferGeometry>()
  for (const geometry of [...near, ...far]) geometry.addEventListener('dispose', () => freed.add(geometry))
  models.dispose()
  expect(freed.size).toBe(near.length * 2)
})

test('a bed built while the view is distant starts with its crops slimmed', () => {
  const farm = plantedBeds(demoFarm)
  const close = cropsOf(build(farm))
  const models = new BedModels()
  models.distant(true)

  expect(drawn(cropsOf(build(farm, models)))).toBeLessThan(drawn(close) * 0.6)
})
