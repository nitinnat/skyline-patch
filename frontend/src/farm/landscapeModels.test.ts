import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { assert, beforeEach, expect, test, vi } from 'vitest'
import type { FarmOut, LandscapeTile } from '../api/types'
import { demoFarm } from '../test/handlers'
import { serveLandscaping } from '../test/landscaping'
import { worldLook } from '../world/palette'
import { only, SEASONS } from '../world/season'
import { lightFor, SHADOW_ONLY } from '../world/light'
import { sunPhase } from '../world/sun'
import { Landscape, LANDSCAPING, loadLandscapeModels } from './landscapeModels'
import { FAR_ONLY, NEAR_ONLY } from './slim'

beforeEach(async () => {
  serveLandscaping()
  await loadLandscapeModels()
})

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
// What the view draws up close.
const meshes = (group: THREE.Group) => drawn(group).filter((mesh) => mesh.layers.isEnabled(0) || mesh.layers.isEnabled(NEAR_ONLY))
const flat = (group: THREE.Group) => meshes(group).filter((mesh) => !(mesh instanceof THREE.InstancedMesh))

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

test('hedges, edging stones, border flowers and scenery plants are instanced, one mesh per part, the edging in a few runs', () => {
  const { group } = build(landscaped)
  const instances = meshes(group).flatMap((mesh) => (mesh instanceof THREE.InstancedMesh ? [mesh] : []))
  const [runs, others] = [true, false].map((edging) => instances.filter(({ name }) => name.startsWith('landscape-edging') === edging))

  expect(runs.length).toBeGreaterThan(1)
  expect(runs.reduce((sum, { count }) => sum + count, 0), 'a run of edging stones a tile').toBe(10)
  expect(others.map(({ count }) => count).sort((a, b) => a - b)).toEqual(
    [
      40, // border clumps
      70, // border flowers
      10, // hedges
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

test('hedges and scenery plants cast their shadows from coarse authored shapes on the shadow-only layer, sharing their placements', () => {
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
    expect(triangles(twin), twin.name).toBeLessThanOrEqual(80)
  }
  expect(casters.map(({ name }) => name)).toEqual(['landscape-trunk'])
})

test('the hedges, edging stones and border are drawn zoomed far out from coarser authored parts, sharing their placements and colours', () => {
  const { group } = build(landscaped)
  const triangles = ({ geometry, count }: THREE.InstancedMesh) => ((geometry.index?.count ?? 0) / 3) * count
  const fars = drawn(group).filter((mesh): mesh is THREE.InstancedMesh => mesh instanceof THREE.InstancedMesh && mesh.layers.mask === 1 << FAR_ONLY)

  expect(fars.map(({ name }) => name.replace(/landscape-|-far/g, '')).sort()).toEqual(
    ['clump', 'flower', 'hedge', ...new Set(names(group).filter((name) => name.startsWith('edging')))].sort(),
  )
  for (const far of fars) {
    const near = parts(group).find((mesh) => mesh.instanceMatrix === far.instanceMatrix)
    expect(near?.layers.mask, far.name).toBe(1 << NEAR_ONLY)
    expect(far.instanceColor).toBe(near?.instanceColor)
    expect(far.count).toBe(near?.count)
    expect(painted(far), far.name).toBe(true)
    expect(triangles(far), far.name).toBeLessThan(near ? triangles(near) * 0.7 : 0)
  }
})

test('every season dresses it: winter strips the border and the ornamental tree, but lays no snow of its own', () => {
  const winter = build(landscaped, 'winter')
  const summer = build(landscaped, 'summer')

  expect(names(winter.group)).not.toContain('flower')
  expect(names(winter.group)).not.toContain('clump')
  expect(names(summer.group)).toEqual(expect.arrayContaining(['flower', 'clump']))
})

const parts = (group: THREE.Group) => meshes(group).flatMap((mesh) => (mesh instanceof THREE.InstancedMesh && mesh.count ? [mesh] : []))
const names = (group: THREE.Group) => parts(group).map(({ name }) => name.replace('landscape-', '')).sort()
const painted = ({ geometry }: THREE.Mesh) => Math.min(...geometry.getAttribute('color').array) < 1

test('each piece is drawn from its file, in the light and shade painted on it', () => {
  const summer = build(landscaped, 'summer')
  const winter = build(landscaped, 'winter')

  expect(names(summer.group).filter((name) => !name.startsWith('edging'))).toEqual(['bloom', 'box', 'clump', 'conifer', 'crown', 'flower', 'hedge', 'shrub', 'trunk', 'tuft'])
  expect(names(winter.group).filter((name) => !name.startsWith('edging'))).toEqual(['bare', 'box', 'conifer', 'hedge', 'trunk', 'twigs'])
  for (const mesh of [...parts(summer.group), ...parts(winter.group)]) expect(painted(mesh), mesh.name).toBe(true)
})

test('the evergreens keep their leaves through winter, and the flowering shrub and the ornamental tree stand bare', () => {
  const autumn = names(build(landscaped, 'autumn').group)
  const winter = names(build(landscaped, 'winter').group)

  expect(autumn).toEqual(expect.arrayContaining(['shrub', 'crown', 'tuft']))
  expect(autumn).not.toContain('twigs')
  expect(winter).toEqual(expect.arrayContaining(['hedge', 'box', 'conifer', 'twigs', 'bare']))
  expect(winter.filter((name) => ['shrub', 'bloom', 'crown', 'tuft', 'flower'].includes(name))).toEqual([])
})

test('foliage glows only by night, following the scene glow, so by day hedges, shrubs and crowns keep their colour', () => {
  const landscape = build(landscaped)
  const foliage = new Set(
    meshes(landscape.group)
      .filter(({ name }) => ['hedge', 'box', 'shrub', 'conifer', 'crown', 'clump'].some((part) => name.includes(part)))
      .map(({ material }) => material),
  )
  const glowAt = (iso: string) => {
    landscape.glow(lightFor(sunPhase(40, -100, new Date(iso))).glow)
    return [...foliage].map((material) => (material instanceof THREE.MeshStandardMaterial ? material.emissiveIntensity : -1))
  }

  expect(foliage.size).toBe(1)
  expect(glowAt('2026-06-21T18:42:00Z')).toEqual([0])
  expect(glowAt('2026-06-21T06:42:00Z')).toEqual([1])
})

test("the flowering shrub's winter is its own, not the ornamental tree's", () => {
  const winter = worldLook(only('winter'))
  const summer = worldLook(only('summer'))
  const shrubOf = (look: typeof winter) => {
    const landscape = new Landscape(look)
    landscape.set({ ...demoFarm, landscape: [tile(20, 26, 'flowering_shrub', 'plant')] })
    return names(landscape.group)
  }

  expect(shrubOf({ ...winter, ornamental: summer.ornamental })).toContain('twigs')
  expect(shrubOf({ ...summer, ornamental: null })).toContain('shrub')
})

test('a landscape whose files cannot be had is built in code, every part still drawn and taking the season as it is', async () => {
  vi.resetModules()
  const { modelFiles } = await import('../world/modelFiles')
  vi.spyOn(modelFiles, 'fetch').mockRejectedValue(new TypeError('offline'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const fresh = await import('./landscapeModels')
  await fresh.loadLandscapeModels()
  const landscape = new fresh.Landscape(worldLook(only('summer')))
  landscape.set(landscaped)

  expect(names(landscape.group)).toEqual(names(build(landscaped).group))
  for (const mesh of parts(landscape.group)) expect(painted(mesh), mesh.name).toBe(false)
  landscape.dispose()
})

test('a file that failed is asked for again by the next load, and drawn from once it arrives', async () => {
  vi.resetModules()
  const { modelFiles } = await import('../world/modelFiles')
  const asked = vi.spyOn(modelFiles, 'fetch').mockImplementation(async (path) => new Response(new Uint8Array(readFileSync(`public/${path}`))))
  asked.mockRejectedValueOnce(new TypeError('offline'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const fresh = await import('./landscapeModels')
  const hedge = () => {
    const landscape = new fresh.Landscape(worldLook(only('summer')))
    landscape.set({ ...demoFarm, landscape: row('hedge', 24, 20, 22, 'edge_n') })
    return parts(landscape.group)[0]
  }

  await fresh.loadLandscapeModels()
  expect(painted(hedge())).toBe(false)
  await fresh.loadLandscapeModels()

  const files = asked.mock.calls.map(([path]) => path).filter((path) => path.startsWith('models/landscaping/'))
  expect(files).toEqual([...LANDSCAPING.map((key) => `models/landscaping/${key}.glb`), 'models/landscaping/hedge.glb'])
  expect(painted(hedge())).toBe(true)
})

test('a rebuild frees what the last one made and dispose frees the rest, each far part once', () => {
  const landscape = build(landscaped)
  const [first] = flat(landscape.group)
  let freed = false
  first.geometry.addEventListener('dispose', () => (freed = true))
  const far = landscape.group.getObjectByName('landscape-hedge-far')
  assert(far instanceof THREE.InstancedMesh)
  const [twin, shape] = [vi.fn(), vi.fn()]
  far.addEventListener('dispose', twin)
  far.geometry.addEventListener('dispose', shape)

  landscape.set({ ...demoFarm, landscape: [] })

  expect(freed).toBe(true)
  expect(twin).toHaveBeenCalledOnce()
  expect(shape).not.toHaveBeenCalled()
  expect(landscape.group.children.map(({ name }) => name)).toEqual(['ground-path'])
  landscape.dispose()
  expect(shape).toHaveBeenCalledOnce()
})

test("the farm's own path is laid in flat tiles with the landscaping while the yard kit cannot be had", () => {
  const { group } = build(demoFarm)
  const path = group.getObjectByName('ground-path')
  const tiles = demoFarm.layout.rows.join('').split('').filter((kind) => kind === 'p')

  expect(path).toBeInstanceOf(THREE.InstancedMesh)
  expect(path).toHaveProperty('count', tiles.length)
})
