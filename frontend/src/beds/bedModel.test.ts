import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { assert, expect, test, vi } from 'vitest'
import type { FarmOut, FarmPlant } from '../api/types'
import { planFarm } from '../farm/farmPlan'
import { demoFarm, server } from '../test/handlers'
import { plantedBeds, plantOf, planting } from '../test/beds'
import { serveModels } from '../test/models'
import { leavesOf, snowedOn, snowOn } from '../test/snow'
import { drawnFreed, freedUnder } from '../test/resources'
import { SHADOW_ONLY } from '../world/light'
import { now, runMotion } from '../world/motion'
import { textureDecoder } from '../world/modelFiles'
import { plantModelReady } from '../world/plantModels'
import { finishMaterial } from '../world/plants/kit'
import { only } from '../world/season'
import { BED_TRIANGLES, BedModels, bedGhost, bedShowcase, FRAME_H, MOONLIT, moonlightAt, moonlit, SOIL_Y } from './bedModel'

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
  expect(new THREE.Box3().setFromObject(marker).min.y).toBeGreaterThan(new THREE.Box3().setFromObject(model.children[0]).max.y)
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

test("a bed drawn before its crop's model has loaded is rebuilt from the model once it has, and the stand-in crops freed", async () => {
  serveModels('models/plants/')
  server.use(
    http.get('*/models/plants/kale/growing.glb', () => HttpResponse.arrayBuffer(new Uint8Array(readFileSync('public/models/plants/kale/growing.glb')).buffer)),
  )
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  const kale = { ...plantOf(1, 'lettuce'), name: 'Kale', catalogue_key: 'kale' }
  farm.beds[0] = { ...bed, plantings: [planting(1, 'lettuce', 0, 0, 8, 4)] }
  farm.pots = farm.pots.map((pot) => (pot.id === bed.pot_id ? { ...pot, plants: [kale] } : pot))
  const models = new BedModels()
  const crops = (model: THREE.Object3D) => model.getObjectByName('bed-crops')?.children.filter((child) => child instanceof THREE.Mesh) ?? []
  const points = (model: THREE.Object3D) => crops(model).map(({ geometry }) => geometry.attributes.position.count)

  const cold = build(farm, models)
  models.sweep()
  const standIn = points(cold)
  const freed = freedUnder(cold.children[0])
  await plantModelReady(kale, 'growing')
  const loaded = build(farm, models)
  models.sweep()
  const [body] = loaded.children

  expect(points(loaded)).toEqual(points(build(farm)))
  expect(points(loaded)).not.toEqual(standIn)
  expect(crops(cold).every(({ geometry }) => freed.has(geometry))).toBe(true)
  expect(drawnFreed(loaded, freed)).toEqual([])
  expect(build(farm, models).children[0]).toBe(body)
})

test("a crop drawn from its form's model keeps its leaves cut out of the atlas, so a bed of it is leaves and not cards", async () => {
  serveModels('models/plants/forms/')
  vi.spyOn(textureDecoder, 'decode').mockResolvedValue(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1))
  server.use(
    http.get('*/models/plants/forms/grass_tuft/growing.glb', () =>
      HttpResponse.arrayBuffer(new Uint8Array(readFileSync('public/models/plants/forms/grass_tuft/growing.glb')).buffer),
    ),
  )
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  const chives: FarmPlant = { ...plantOf(1, 'radish'), name: 'Chives', catalogue_key: 'chives', form: 'grass_tuft' }
  farm.beds[0] = { ...bed, plantings: [planting(1, 'radish', 0, 0, 8, 4)] }
  farm.pots = farm.pots.map((pot) => (pot.id === bed.pot_id ? { ...pot, plants: [chives] } : pot))
  await plantModelReady(chives, 'growing')

  const leaves = build(farm).getObjectByName('bed-crops')?.children ?? []

  expect(leaves.length).toBeGreaterThan(0)
  for (const leaf of leaves) {
    assert(leaf instanceof THREE.Mesh)
    expect(leaf.material.map).toBeInstanceOf(THREE.Texture)
    expect(leaf.geometry.getAttribute('uv')?.count).toBe(leaf.geometry.getAttribute('position').count)
  }
})

test('any other pot is left to the pot models', () => {
  const planned = planFarm(demoFarm).pots[0]

  expect(new BedModels().model(planned, demoFarm, SEASON)).toBeNull()
})

test('the preview of a bed being placed is its frame at its size', () => {
  const size = new THREE.Box3().setFromObject(bedGhost({ w: 4, h: 4 })).getSize(new THREE.Vector3())

  expect(Math.round(size.x * 100) / 100).toBe(4)
})

// How far the outermost leaves of a sown bed may spill over its frame.
const LEAF = 0.25

const meshesOf = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((child) => child instanceof THREE.Mesh && found.push(child))
  return found
}

test.each([
  [4, 4],
  [8, 4],
  [8, 8],
  [16, 16],
])('the Shop pictures a %i by %i bed sown in its frame in a few meshes, its front row of blocks bare to show the soil', (w, h) => {
  const picture = bedShowcase({ w, h })
  picture.updateMatrixWorld(true)
  const [, ...crops] = meshesOf(picture)
  const box = new THREE.Box3()
  for (const crop of crops) box.expandByObject(crop)
  const block = Math.max(1, Math.min(w, h) / 4)
  const sown = crops.reduce((sum, { geometry }) => sum + (geometry.index?.count ?? geometry.attributes.position.count) / 3, 0)

  expect(meshesOf(picture).length).toBeLessThanOrEqual(4)
  expect(sown).toBeLessThanOrEqual(BED_TRIANGLES)
  expect(box.min.x).toBeGreaterThan(-w / 2 - LEAF)
  expect(box.max.x).toBeLessThan(w / 2 + LEAF)
  expect(box.min.z).toBeGreaterThan(-h / 2 - LEAF)
  expect(box.max.z).toBeLessThan(h / 2 - block / 2)
  expect(box.min.y).toBeGreaterThanOrEqual(SOIL_Y - 0.05)
})

test('the Shop shares one sown picture of each size of bed', () => {
  const first = meshesOf(bedShowcase({ w: 16, h: 16 }))
  const second = meshesOf(bedShowcase({ w: 16, h: 16 }))

  expect(second.length).toBe(first.length)
  second.forEach((mesh, i) => expect(mesh.geometry).toBe(first[i].geometry))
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

test('a crop sown sixteen to a square grows into a clump, its plants about as big as when sown four to a square', () => {
  const height = (count: number) => {
    const farm = plantedBeds(demoFarm)
    const [bed] = farm.beds
    farm.beds[0] = { ...bed, plantings: [{ ...planting(1, 'carrot', 0, 0, 2, 2), count }] }
    farm.pots = farm.pots.map((pot) => (pot.id === bed.pot_id ? { ...pot, plants: [plantOf(1, 'carrot')] } : pot))
    const crops = build(farm).getObjectByName('bed-crops')
    if (!crops) throw new Error('no crops')
    return new THREE.Box3().setFromObject(crops).getSize(new THREE.Vector3()).y
  }

  expect(height(64)).toBeGreaterThan(height(16) * 0.9)
})

test('thickly sown crops at the edge of a bed keep their leaves inside its frame', () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  farm.beds[0] = { ...bed, plantings: [planting(1, 'carrot', 0, 0, bed.w, bed.h)] }
  farm.pots = farm.pots.map((pot) => (pot.id === bed.pot_id ? { ...pot, plants: [plantOf(1, 'carrot')] } : pot))

  const model = build(farm)

  const [crops, frame] = ['bed-crops', 'bed-frame'].map((name) => new THREE.Box3().setFromObject(model.getObjectByName(name) ?? model))
  expect(crops.min.x).toBeGreaterThanOrEqual(frame.min.x)
  expect(crops.max.x).toBeLessThanOrEqual(frame.max.x)
  expect(crops.min.z).toBeGreaterThanOrEqual(frame.min.z)
  expect(crops.max.z).toBeLessThanOrEqual(frame.max.z)
})

test("a bed's frame casts its shadow from a simplified outline of itself, on the layer only the sun's shadow camera draws", () => {
  const frame = build(plantedBeds(demoFarm)).getObjectByName('bed-frame')
  if (!(frame instanceof THREE.Mesh)) throw new Error('no bed frame')
  const [twin] = frame.children

  expect(frame.castShadow).toBe(false)
  expect(twin).toBeInstanceOf(THREE.Mesh)
  expect(twin instanceof THREE.Mesh && twin.castShadow && twin.layers.mask).toBe(1 << SHADOW_ONLY)
  expect(twin instanceof THREE.Mesh && triangles(twin) < triangles(frame) / 4).toBe(true)
})

test('in snow the crops of a bed under its frost cover are drawn clear, and those of an open bed are snowed on', () => {
  const farm = plantedBeds(demoFarm)
  const shelter = (sheltered: boolean): FarmOut => ({
    ...farm,
    pots: farm.pots.map((pot) => (pot.id === farm.beds[0].pot_id ? { ...pot, sheltered } : pot)),
  })
  const crops = (sheltered: boolean) => {
    const found = build(shelter(sheltered)).getObjectByName('bed-crops')
    assert(found)
    return found
  }
  const open = crops(false)
  const covered = crops(true)
  const { scene, weather } = snowedOn(open, covered)

  expect(leavesOf(open).length).toBeGreaterThan(0)
  expect(leavesOf(open).map((leaf) => snowOn(leaf, scene))).not.toContain(0)
  expect(leavesOf(covered).map((leaf) => snowOn(leaf, scene))).toEqual(leavesOf(covered).map(() => 0))
  weather.dispose()
})

test("in snow an open bed's crops lie buried like the yard around them, deeper than a potted plant's dusting", () => {
  const crops = build(plantedBeds(demoFarm)).getObjectByName('bed-crops')
  assert(crops)
  const potted = new THREE.Mesh(new THREE.BoxGeometry(), finishMaterial('matte'))
  const { scene, weather } = snowedOn(crops, potted)

  expect(leavesOf(crops).map((leaf) => snowOn(leaf, scene) > 0.9)).not.toContain(false)
  expect(snowOn(potted, scene)).toBeCloseTo(0.65)
  weather.dispose()
})

test('in snow the soil and frame of a bed under its frost cover stay clear, in one finish however often it is covered', () => {
  const farm = plantedBeds(demoFarm)
  const frame = (sheltered: boolean, models = new BedModels()) => {
    const found = build({ ...farm, pots: farm.pots.map((pot) => ({ ...pot, sheltered })) }, models).getObjectByName('bed-frame')
    assert(found instanceof THREE.Mesh)
    return found
  }
  const open = frame(false)
  const covered = frame(true)
  const { scene, weather } = snowedOn(open, covered)

  expect(snowOn(open, scene)).toBeGreaterThan(0.5)
  expect(snowOn(covered, scene)).toBe(0)
  weather.dispose()

  const models = new BedModels()
  const finishes = [true, false, true, false, true].map((sheltered) => frame(sheltered, models).material)
  expect(new Set(finishes).size).toBe(2)
  models.dispose()
})

test('in snow a bed’s soil clears once its frost cover has unrolled, and is snowed on again once the cover has rolled off', () => {
  const farm = plantedBeds(demoFarm)
  const models = new BedModels()
  const bed = (sheltered: boolean) => build({ ...farm, pots: farm.pots.map((pot) => ({ ...pot, sheltered })) }, models)
  const { scene, weather } = snowedOn(bed(false))
  const snowAfter = (sheltered: boolean, seconds: number) => {
    const frame = scene.add(bed(sheltered)).getObjectByName('bed-frame')
    assert(frame instanceof THREE.Mesh)
    runMotion(now() + seconds)
    return snowOn(frame, scene)
  }

  expect(snowAfter(true, 0.1)).toBeGreaterThan(0.5)
  expect(snowAfter(true, 1)).toBe(0)
  expect(snowAfter(false, 0.1)).toBe(0)
  expect(snowAfter(false, 1)).toBeGreaterThan(0.5)
  weather.dispose()
  models.dispose()
})
