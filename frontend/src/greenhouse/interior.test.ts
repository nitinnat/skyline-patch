import { expect, test } from 'vitest'
import { buildShell, createFinishes, CUT } from '../interior/shell'
import { entrance, interiorGround, key, reachable } from '../interior/plan'
import { demoFarm, demoGreenhouseFarm, fullTrays, withGreenhouse } from '../test/handlers'
import type { Glows } from '../interior/registry'
import { BENCH_SLOTS, BENCH_TOP, displayGreenhouse, furnishGreenhouse, GREENHOUSE, traysIn } from './interior'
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

test('he tends a back tray from out in the aisle, clear of the tray and its tag, and a side tray from beside it', () => {
  const fixtures = furnishGreenhouse(0, createFinishes(), glows)
  const { group, stations } = displayGreenhouse(traysIn(withGreenhouse(demoFarm, fullTrays), 'summer'), createFinishes())
  group.updateMatrixWorld(true)
  const trays = group.children.filter(({ name }) => name === 'seed-tray').map((tray) => new THREE.Box3().setFromObject(tray))
  const ground = interiorGround(GREENHOUSE, new Set(fixtures.blocked.map(key)), stations)

  for (const [k, { at }] of stations.entries()) {
    const spot = ground.spot(at)
    const tray = trays[k]
    if (k < 4) expect(spot.z - tray.max.z, `back tray ${k} is tended from the aisle`).toBeGreaterThan(1.4)
    else expect(spot.z, `side tray ${k} is tended from beside it`).toBe(at.y + 0.5)
    expect(spot.x > tray.min.x - 1 && spot.x < tray.max.x + 1, `tray ${k} is within reach`).toBe(true)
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

test('each tray with seeds in it has a tag naming them, all of them one mesh drawn over whatever stands in front', () => {
  const tagged = (farm: typeof demoFarm) => meshes(displayGreenhouse(traysIn(farm, 'summer'), createFinishes()).group).filter(({ name }) => name === 'tray-tags')
  const [tags] = tagged(withGreenhouse(demoFarm, fullTrays))

  expect(tags.geometry.index?.count).toBe(fullTrays.length * 6)
  expect(tags.material instanceof THREE.Material && [tags.material.depthTest, tags.material.transparent], 'drawn over the gardener').toEqual([false, true])
  expect(tagged(demoFarm)).toEqual([])
})

test('trays stand large on the benches, apart and inside the glass, the back bench tags raised behind their trays', () => {
  const { group } = displayGreenhouse(traysIn(withGreenhouse(demoFarm, fullTrays), 'summer'), createFinishes())
  group.updateMatrixWorld(true)
  const trays = group.children.filter(({ name }) => name === 'seed-tray').map((tray) => new THREE.Box3().setFromObject(tray))
  const [tags] = meshes(group).filter(({ name }) => name === 'tray-tags')
  const position = tags.geometry.attributes.position
  const tagBox = (k: number) => new THREE.Box3().setFromBufferAttribute(new THREE.Float32BufferAttribute(Array.from(position.array.slice(k * 12, k * 12 + 12)), 3))

  expect(trays).toHaveLength(BENCH_SLOTS)
  for (const [k, tray] of trays.entries()) {
    const size = tray.getSize(new THREE.Vector3())
    expect(Math.max(size.x, size.z), `tray ${k} is large`).toBeGreaterThanOrEqual(1.45)
    expect(tray.min.x >= 0 && tray.max.x <= 7 && tray.min.z >= 0 && tray.max.z <= 5, `tray ${k} is inside`).toBe(true)
    expect(trays.filter((other) => other !== tray && other.intersectsBox(tray)), `tray ${k} stands apart`).toEqual([])
  }
  for (const k of [0, 1, 2, 3]) {
    expect(tagBox(k).max.z, `tag ${k} stands behind its tray`).toBeLessThan(trays[k].getCenter(new THREE.Vector3()).z)
    expect(tagBox(k).min.y, `tag ${k} is raised`).toBeGreaterThan(BENCH_TOP + 0.15)
  }
})

test('the farm outside the glass wears the season', () => {
  const grass = (season: 'summer' | 'winter') => {
    const outside = meshes(displayGreenhouse(traysIn(demoFarm, season), createFinishes()).group)
    const ground = outside.reduce((big, mesh) => (mesh.geometry.attributes.position.count > big.geometry.attributes.position.count ? mesh : big))
    return Array.from(ground.geometry.attributes.color.array.slice(0, 3))
  }

  expect(grass('winter')).not.toEqual(grass('summer'))
})
