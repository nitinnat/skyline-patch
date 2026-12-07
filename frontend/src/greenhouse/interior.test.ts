import { expect, test } from 'vitest'
import { buildShell, createFinishes, CUT } from '../interior/shell'
import { entrance, key, reachable } from '../interior/plan'
import { demoFarm, demoGreenhouseFarm, fullTrays, withGreenhouse } from '../test/handlers'
import type { Glows } from '../interior/registry'
import { BENCH_SLOTS, displayGreenhouse, furnishGreenhouse, GREENHOUSE, traysIn } from './interior'
import * as THREE from 'three'

const glows: Glows = {
  shade: new THREE.MeshStandardMaterial(),
  ember: new THREE.MeshStandardMaterial(),
  flame: new THREE.MeshBasicMaterial(),
}

test('every bench slot can be walked up to from the door, along an aisle the benches leave clear', () => {
  const fixtures = furnishGreenhouse(0, createFinishes(), glows)
  const { stations } = displayGreenhouse(traysIn(demoGreenhouseFarm, 'summer'), createFinishes())
  const blocked = new Set(fixtures.blocked.map(key))
  const open = reachable(GREENHOUSE, blocked, entrance(GREENHOUSE).inside)

  expect(stations).toHaveLength(BENCH_SLOTS)
  expect(new Set(stations.map(({ at }) => key(at))).size).toBe(BENCH_SLOTS)
  for (const { at, by } of stations) {
    expect(open.has(key(at)), `slot at ${key(at)} can be reached`).toBe(true)
    expect(by.every((tile) => blocked.has(key(tile)))).toBe(true)
  }
})

test('each slot holding a tray opens the greenhouse at that tray, and an empty slot opens it plain', () => {
  const { stations } = displayGreenhouse(traysIn(demoGreenhouseFarm, 'summer'), createFinishes())

  expect(stations.map(({ opens }) => opens)).toEqual([
    { kind: 'greenhouse', tray: 301 },
    { kind: 'greenhouse' },
    { kind: 'greenhouse' },
    { kind: 'greenhouse' },
    { kind: 'greenhouse' },
    { kind: 'greenhouse', tray: 302 },
    { kind: 'greenhouse' },
    { kind: 'greenhouse' },
  ])
})

test('the benches are redrawn when a sowing comes on or the season turns, and not for anything else on the farm', () => {
  const before = traysIn(demoGreenhouseFarm, 'summer')
  const grown = structuredClone(demoGreenhouseFarm)
  grown.greenhouse.trays[0].sowings[1].growth = 0.5

  expect(traysIn({ ...demoGreenhouseFarm, coins: 5 }, 'summer')).toEqual(before)
  expect(traysIn(grown, 'summer')).not.toEqual(before)
  expect(traysIn(demoFarm, 'summer')).toEqual([...Array(BENCH_SLOTS).fill('null'), 'summer'])
  expect(traysIn(demoGreenhouseFarm, 'winter')).not.toEqual(before)
})

test('full benches draw a seedling for every cell that is up, and none for seeds still under the soil', () => {
  const count = (trays: typeof fullTrays) => {
    const { group } = displayGreenhouse(traysIn(withGreenhouse(demoFarm, trays), 'summer'), createFinishes())
    let meshes = 0
    group.traverse((part) => (meshes += Number(part instanceof THREE.Mesh)))
    return meshes
  }
  const sown = fullTrays.map((tray) => ({ ...tray, sowings: tray.sowings.map((sowing) => ({ ...sowing, phase: 'sown' as const })) }))

  expect(count(fullTrays)).toBeGreaterThan(count(sown) + 8 * 18 * 3)
})

const meshes = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part))
  return found
}

test('its walls stop at the knee wall, and the glass above them and over the roof is its own, letting the sun in', () => {
  const shell = buildShell(GREENHOUSE, createFinishes())
  const fixtures = furnishGreenhouse(0, createFinishes(), glows)
  const glazing = fixtures.glazing ?? new THREE.Group()
  const glass = meshes(glazing).filter(({ material }) => material instanceof THREE.MeshStandardMaterial && material.transparent)
  const top = (root: THREE.Object3D) => new THREE.Box3().setFromObject(root).max.y

  expect(top(shell.seen)).toBeLessThanOrEqual(CUT + 0.01)
  expect(shell.panes).toEqual([])
  expect(meshes(shell.shadow)).toEqual([])
  expect(glass).toHaveLength(1)
  expect(glass.every(({ castShadow }) => !castShadow)).toBe(true)
  expect(Math.max(...glass.map(top))).toBeGreaterThan(3.2)
  const hits: THREE.Intersection[] = []
  const raycaster = new THREE.Raycaster(new THREE.Vector3(3.5, 10, 2.5), new THREE.Vector3(0, -1, 0))
  for (const mesh of meshes(glazing)) mesh.raycast(raycaster, hits)
  expect(hits).toEqual([])
})

test('each tray with seeds in it has a tag naming them at its front, all of them one mesh', () => {
  const tagged = (farm: typeof demoFarm) => meshes(displayGreenhouse(traysIn(farm, 'summer'), createFinishes()).group).filter(({ name }) => name === 'tray-tags')
  const [tags] = tagged(withGreenhouse(demoFarm, fullTrays))

  expect(tags.geometry.index?.count).toBe(fullTrays.length * 6)
  expect(tagged(demoFarm)).toEqual([])
})

test('the farm outside the glass wears the season', () => {
  const grass = (season: 'summer' | 'winter') => {
    const outside = meshes(displayGreenhouse(traysIn(demoFarm, season), createFinishes()).group)
    const ground = outside.reduce((big, mesh) => (mesh.geometry.attributes.position.count > big.geometry.attributes.position.count ? mesh : big))
    return Array.from(ground.geometry.attributes.color.array.slice(0, 3))
  }

  expect(grass('winter')).not.toEqual(grass('summer'))
})
