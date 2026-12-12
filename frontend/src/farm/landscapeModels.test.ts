import * as THREE from 'three'
import { expect, test } from 'vitest'
import type { FarmOut, LandscapeTile } from '../api/types'
import { demoFarm } from '../test/handlers'
import { worldLook } from '../world/palette'
import { only, SEASONS } from '../world/season'
import { SHADOW_ONLY } from '../world/light'
import { Landscape } from './landscapeModels'

const tile = (x: number, y: number, kind: string, layer: LandscapeTile['layer'] = 'ground'): LandscapeTile => ({ x, y, layer, kind })
const row = (kind: string, y: number, from = 20, to = 30, layer: LandscapeTile['layer'] = 'ground') =>
  Array.from({ length: to - from }, (_, i) => tile(from + i, y, kind, layer))

const landscaped: FarmOut = {
  ...demoFarm,
  landscape: [
    ...row('gravel', 16),
    ...row('brick', 17),
    ...row('flagstone', 18),
    ...row('mulch', 19),
    ...row('flower_border', 20),
    ...row('stone_path', 22),
    tile(20, 23, 'stone_path'),
    ...row('gravel_path', 25),
    ...row('hedge', 24, 20, 30, 'edge_n'),
    ...row('edging', 21, 20, 30, 'edge_n'),
    ...row('box_shrub', 26, 20, 23, 'plant'),
    ...row('flowering_shrub', 26, 23, 25, 'plant'),
    ...row('conifer', 26, 25, 27, 'plant'),
    ...row('ornamental_tree', 26, 27, 30, 'plant'),
  ],
}

const build = (farm: FarmOut, season: (typeof SEASONS)[number] = 'summer') => {
  const landscape = new Landscape(worldLook(only(season)))
  landscape.set(farm)
  return landscape
}

const drawn = (group: THREE.Group) =>
  group.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh && child.name.startsWith('landscape-'))
const meshes = (group: THREE.Group) => drawn(group).filter((mesh) => mesh.layers.isEnabled(0))
const flat = (group: THREE.Group) => meshes(group).filter((mesh) => !(mesh instanceof THREE.InstancedMesh))
const instancedCounts = (group: THREE.Group) =>
  meshes(group).flatMap((mesh) => (mesh instanceof THREE.InstancedMesh ? [mesh.count] : []))

test('each painted surface is one merged mesh with a quad per tile, however many tiles it covers', () => {
  const { group } = build(landscaped)
  const textured = flat(group).filter(({ material }) => material instanceof THREE.MeshStandardMaterial && material.map)
  const paints = textured.filter(({ geometry }) => geometry.index?.count === 10 * 6)

  expect(textured).toHaveLength(7)
  expect(paints).toHaveLength(5)
  expect(new Set(textured.map(({ material }) => material)).size).toBe(7)
})

test('a path is two merged meshes, its kerb and its stones, and runs out to every side it joins', () => {
  const lone = build({ ...demoFarm, landscape: [tile(30, 20, 'stone_path')] })
  const corner = build({ ...demoFarm, landscape: [tile(30, 20, 'stone_path'), tile(31, 20, 'stone_path'), tile(30, 21, 'stone_path')] })
  const triangles = (landscape: Landscape) => flat(landscape.group).map((mesh) => (mesh.geometry.index?.count ?? 0) / 3)

  expect(triangles(lone)).toEqual([2, 2])
  expect(triangles(corner)).toEqual([2 * 7, 2 * 7])
})

test('hedges, edging stones, border flowers and scenery plants are instanced, one mesh per part', () => {
  const { group } = build(landscaped)

  expect(instancedCounts(group).sort((a, b) => a - b)).toEqual(
    [
      40, // border clumps
      70, // border flowers
      10, // hedges
      30, // edging stones
      3, // box balls
      2, // flowering shrubs
      2, // their blossoms
      2, // conifers
      3, // tree trunks
      3,
      3, // their crowns and tufts
    ].sort((a, b) => a - b),
  )
})

test('hedges and scenery plants cast their shadows from coarser outlines on the shadow-only layer, sharing their placements', () => {
  const { group } = build(landscaped)
  const twins = drawn(group).filter((mesh) => mesh.layers.mask === 1 << SHADOW_ONLY)
  const triangles = ({ geometry }: THREE.Mesh) => (geometry.index?.count ?? 0) / 3
  const casters = meshes(group).filter((mesh) => mesh.castShadow)

  expect(twins.map(({ name }) => name).sort()).toEqual(
    ['hedge', 'box', 'shrub', 'conifer', 'crown', 'tuft'].map((name) => `landscape-${name}-shadow`).sort(),
  )
  for (const twin of twins) {
    const seen = meshes(group).find((mesh) => mesh instanceof THREE.InstancedMesh && twin instanceof THREE.InstancedMesh && mesh.instanceMatrix === twin.instanceMatrix)
    expect(twin.castShadow).toBe(true)
    expect(seen?.castShadow).toBe(false)
    expect(triangles(twin)).toBeLessThanOrEqual(seen ? triangles(seen) : 0)
  }
  expect(casters.map(({ name }) => name)).toEqual(['landscape-trunk'])
})

test('every season dresses it: winter strips the border and the ornamental tree, but lays no snow of its own', () => {
  const winter = build(landscaped, 'winter')
  const summer = build(landscaped, 'summer')

  expect(instancedCounts(winter.group).filter((count) => count === 10)).toHaveLength(1)
  expect(instancedCounts(winter.group)).not.toContain(70)
  expect(instancedCounts(summer.group)).toContain(70)
  expect(instancedCounts(summer.group).filter((count) => count === 10)).toHaveLength(1)
})

test('a rebuild frees what the last one made and dispose frees the rest', () => {
  const landscape = build(landscaped)
  const [first] = flat(landscape.group)
  let freed = false
  first.geometry.addEventListener('dispose', () => (freed = true))

  landscape.set({ ...demoFarm, landscape: [] })

  expect(freed).toBe(true)
  expect(landscape.group.children.map(({ name }) => name)).toEqual(['ground-path'])
  landscape.dispose()
})

test("the farm's own path is laid in flat tiles with the landscaping while the yard kit cannot be had", () => {
  const { group } = build(demoFarm)
  const path = group.getObjectByName('ground-path')
  const tiles = demoFarm.layout.rows.join('').split('').filter((kind) => kind === 'p')

  expect(path).toBeInstanceOf(THREE.InstancedMesh)
  expect(path).toHaveProperty('count', tiles.length)
})
