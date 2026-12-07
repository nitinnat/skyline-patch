import { expect, test } from 'vitest'
import { createFinishes } from '../interior/shell'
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
  const { stations } = displayGreenhouse(traysIn(demoGreenhouseFarm), createFinishes())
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
  const { stations } = displayGreenhouse(traysIn(demoGreenhouseFarm), createFinishes())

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

test('the benches are redrawn when a sowing comes on, and not for anything else on the farm', () => {
  const before = traysIn(demoGreenhouseFarm)
  const grown = structuredClone(demoGreenhouseFarm)
  grown.greenhouse.trays[0].sowings[1].growth = 0.5

  expect(traysIn({ ...demoGreenhouseFarm, coins: 5 })).toEqual(before)
  expect(traysIn(grown)).not.toEqual(before)
  expect(traysIn(demoFarm).every((shown) => shown === 'null')).toBe(true)
})

test('full benches draw a seedling for every cell that is up, and none for seeds still under the soil', () => {
  const count = (trays: typeof fullTrays) => {
    const { group } = displayGreenhouse(traysIn(withGreenhouse(demoFarm, trays)), createFinishes())
    let meshes = 0
    group.traverse((part) => (meshes += Number(part instanceof THREE.Mesh)))
    return meshes
  }
  const sown = fullTrays.map((tray) => ({ ...tray, sowings: tray.sowings.map((sowing) => ({ ...sowing, phase: 'sown' as const })) }))

  expect(count(fullTrays)).toBeGreaterThan(count(sown) + 8 * 18 * 3)
})
