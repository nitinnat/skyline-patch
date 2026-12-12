import * as THREE from 'three'
import { assert, expect, test } from 'vitest'
import type { FarmOut } from '../api/types'
import { demoFarm } from '../test/handlers'
import { leavesOf, snowedOn, snowOn } from '../test/snow'
import { worldLook } from '../world/palette'
import { SHADOW_ONLY } from '../world/light'
import { only } from '../world/season'
import { buildLand, groundShadows, potModel } from './farmLand'
import { contactShadows, disposeOwned, Glow } from './farmModels'
import { planFarm } from './farmPlan'

const summer = worldLook(only('summer'))
const withBed: FarmOut = {
  ...demoFarm,
  layout: {
    ...demoFarm.layout,
    yards: demoFarm.layout.yards.map((yard, index) => ({ ...yard, kind: index ? 'balcony' : 'bed' })),
  },
}

function land(farm: FarmOut) {
  const plan = planFarm(farm)
  const built = buildLand(plan, farm, new Glow(), summer, { level: 0, season: 'summer' }).land
  const instances = (name: string) => {
    const found = built.getObjectByName(name)
    assert(found instanceof THREE.InstancedMesh, `no ${name}`)
    return found
  }
  return { plan, built, instances }
}

const boxesOf = (mesh: THREE.InstancedMesh) =>
  Array.from({ length: mesh.count }, (_, i) => {
    const matrix = new THREE.Matrix4()
    mesh.getMatrixAt(i, matrix)
    return new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5)).applyMatrix4(matrix)
  })

test('each balcony is decked at its real size, two boards to a cell, in staggered lengths', () => {
  const { built, instances } = land(demoFarm)
  const boards = boxesOf(instances('decking'))

  for (const yard of demoFarm.layout.yards) {
    const mine = boards.filter((box) => {
      const { x, z } = box.getCenter(new THREE.Vector3())
      return x > yard.x && x < yard.x + yard.w && z > yard.y - 0.1 && z < yard.y + yard.h + 0.1
    })
    const deck = mine.reduce((all, box) => all.union(box), new THREE.Box3())
    const rows = new Set(mine.map((box) => box.getCenter(new THREE.Vector3()).z.toFixed(3)))

    expect(deck.min.x).toBeCloseTo(yard.x, 0)
    expect(deck.max.x).toBeCloseTo(yard.x + yard.w, 0)
    expect(deck.min.z).toBeCloseTo(yard.y, 0)
    expect(deck.max.z).toBeCloseTo(yard.y + yard.h, 0)
    expect(deck.max.x - deck.min.x).toBeLessThan(yard.w + 0.2)
    expect(rows.size).toBe(yard.h * 2)
    expect(mine.length).toBeGreaterThan(rows.size)
  }
  disposeOwned(built)
})

// One span between every two fence tiles that stand side by side on the map.
const spansOn = ({ layout: { rows } }: FarmOut) =>
  rows.flatMap((row, y) => [...row].flatMap((cell, x) => (cell === 'f' ? [row[x + 1], rows[y + 1]?.[x]] : []))).filter((next) => next === 'f').length

test('a balcony has a railing round it and a bed keeps its garden fence', () => {
  const balconies = land(demoFarm)
  const spans = spansOn(demoFarm)

  expect(spans).toBeGreaterThan(40)
  expect(balconies.built.getObjectByName('fence')).toBeUndefined()
  expect(balconies.instances('railing').count).toBe(spans)

  const mixed = land(withBed)
  const railing = mixed.instances('railing').count
  const fence = mixed.instances('fence').count / 2

  expect(railing).toBeGreaterThan(0)
  expect(fence).toBeGreaterThan(0)
  expect(railing + fence).toBe(spans)
  disposeOwned(balconies.built)
  disposeOwned(mixed.built)
})

test('trees and fences cast from coarser outlines the page keeps, so freeing one build leaves them for the next', () => {
  const { built } = land(demoFarm)
  const twins: THREE.Mesh[] = []
  built.traverse((part) => {
    if (part instanceof THREE.Mesh && part.layers.mask === 1 << SHADOW_ONLY) twins.push(part)
  })
  const freed: string[] = []
  for (const { geometry, name } of twins) geometry.addEventListener('dispose', () => freed.push(name))

  expect(twins.map(({ name }) => name)).toEqual(expect.arrayContaining(['tree-crown-0-shadow', 'tree-pine-0-shadow', 'railing-shadow']))
  disposeOwned(built)
  expect(freed).toEqual([])
})

test('a pot fills more of its cell and stays inside it, and every pot shares one mesh of soft contact shadows', () => {
  const season = { season: 'summer' as const, progress: 0.5, mix: only('summer') }
  const models = (['S', 'M', 'L'] as const).map((size) => {
    const [planned] = planFarm(demoFarm).pots
    const model = potModel({ ...planned, pot: { ...planned.pot, size, plants: [] } }, season)
    const vessel = model.getObjectByName('vessel')
    assert(vessel)
    const across = new THREE.Box3().setFromObject(vessel).getSize(new THREE.Vector3())

    expect(Math.max(across.x, across.z)).toBeGreaterThan(size === 'L' ? 0.85 : 0.6)
    expect(Math.max(across.x, across.z)).toBeLessThanOrEqual(0.95)
    expect(model.userData.shadow.w).toBeGreaterThan(across.x)
    expect(model.userData.shadow.w).toBeLessThan(1.3)
    return model
  })
  models.forEach((model, i) => {
    model.position.set(i * 2, 0.05, 1)
    model.userData.rest = 0.05
  })
  models[2].position.y += 0.35
  const shadows = contactShadows(models.length)
  groundShadows(shadows, models)
  const spot = (i: number) => {
    const matrix = new THREE.Matrix4()
    shadows.getMatrixAt(i, matrix)
    return new THREE.Vector3().setFromMatrixPosition(matrix)
  }

  expect(shadows.count).toBe(3)
  expect(spot(1).x).toBeCloseTo(2)
  expect(spot(2).y).toBeLessThan(0.06)
  shadows.dispose()
})

test('in snow the plants under a cloche are drawn clear, while those in the open pot beside them are snowed on', () => {
  const season = { season: 'winter' as const, progress: 0.5, mix: only('winter') }
  const [planned] = planFarm(demoFarm).pots
  const open = potModel({ ...planned, pot: { ...planned.pot, sheltered: false } }, season)
  const covered = potModel({ ...planned, pot: { ...planned.pot, sheltered: true } }, season)
  const { scene, weather } = snowedOn(open, covered)

  expect(leavesOf(open).length).toBeGreaterThan(0)
  expect(leavesOf(open).map((leaf) => snowOn(leaf, scene))).not.toContain(0)
  expect(leavesOf(covered).map((leaf) => snowOn(leaf, scene))).toEqual(leavesOf(covered).map(() => 0))
  weather.dispose()
})

test('in snow the soil and pot under a cloche stay clear in finishes of their own, the same ones each time it goes on', () => {
  const season = { season: 'winter' as const, progress: 0.5, mix: only('winter') }
  const plans = planFarm(withBed).pots
  const loose = plans.find(({ bed }) => !bed)
  const inBed = plans.find(({ bed }) => bed)
  assert(loose && inBed)
  const model = (planned: (typeof plans)[number], sheltered: boolean) => potModel({ ...planned, pot: { ...planned.pot, sheltered } }, season)
  const surfaces = (root: THREE.Object3D) => {
    const found: THREE.Mesh[] = []
    root.traverse((part) => part instanceof THREE.Mesh && part.material instanceof THREE.MeshStandardMaterial && !part.material.transparent && part.material.emissive.getHex() === 0 && found.push(part))
    return found.filter((mesh) => !leavesOf(root).includes(mesh))
  }
  const open = [model(loose, false), model(inBed, false)]
  const covered = [model(loose, true), model(inBed, true)]
  const { scene, weather } = snowedOn(...open, ...covered)

  for (const root of open) expect(surfaces(root).map((mesh) => snowOn(mesh, scene))).not.toContain(0)
  for (const root of covered) {
    expect(surfaces(root).length).toBeGreaterThan(0)
    expect(surfaces(root).map((mesh) => snowOn(mesh, scene))).toEqual(surfaces(root).map(() => 0))
  }
  const sameFinishes = (root: THREE.Object3D, built: THREE.Object3D) => {
    const [made, kept] = [root, built].map((model) => surfaces(model).map((mesh) => mesh.material))
    expect(made).toHaveLength(kept.length)
    made.forEach((material, i) => expect(material).toBe(kept[i]))
  }
  sameFinishes(model(loose, true), covered[0])
  sameFinishes(model(loose, false), open[0])
  weather.dispose()
})

test('in snow the land for sale lies as white as the farm, and the brook through it stays open water', () => {
  const winter = worldLook(only('winter'))
  const built = buildLand(planFarm(demoFarm), demoFarm, new Glow(), winter, { level: 0, season: 'winter' })
  const brook = built.land.getObjectByName('brook')
  const water: THREE.Mesh[] = []
  brook?.traverse((part) => part instanceof THREE.Mesh && part.material instanceof THREE.MeshStandardMaterial && part.material.transparent && water.push(part))
  const { scene, weather } = snowedOn(built.land)

  expect(built.wild.size).toBeGreaterThan(0)
  for (const { decal } of built.wild.values()) expect(snowOn(decal, scene)).toBeGreaterThan(0.5)
  expect(water.length).toBeGreaterThan(0)
  expect(water.map((mesh) => snowOn(mesh, scene))).toEqual(water.map(() => 0))
  weather.dispose()
})
