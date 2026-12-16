import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import { serveTrees } from '../test/trees'
import { loadTreeModels, treeAtlas, treeKeys } from './treeModels'

beforeEach(serveTrees)

// The most triangles a tree may have. The code-built trees these replace drew 1,096 for a round tree, 124 for a pine
// and 352 for a bare one on the map, and 294, 66 and 336 in the woods off it, and cast 674, 118 and 352 as shadow; an
// old fruit tree drew 1,880 in fruit. The light version of a tree is also what casts its shadow on the map and draws
// it zoomed out. The conifers and bare broadleaves spend more than the code-built ones and the leafy broadleaves less:
// "cost no more" in woods.test.ts holds the whole woods to what it cost before.
const CAPS: [RegExp, number][] = [
  [/^broadleaf\/\d-\w+-light$/, 294],
  [/^broadleaf\/\d-bare$/, 500],
  [/^broadleaf\//, 1096],
  [/^conifer\/\d-evergreen-light$/, 140],
  [/^conifer\//, 700],
  [/^fruit_tree\/\d-\w+-light$/, 320],
  [/^fruit_tree\/\d-bare$/, 460],
  [/^fruit_tree\//, 1740],
  [/^native_shrub\/\d-\w+-light$/, 700],
  [/^native_shrub\//, 1800],
]

test('every variant of every tree loads in each of its looks, full and light, under its triangle cap', async () => {
  const models = await loadTreeModels()

  expect(treeKeys()).toHaveLength((3 * 4 + 3 + 2 * 4 + 6 * 4) * 2)
  expect([...(models?.keys() ?? [])].sort()).toEqual(treeKeys().sort())
  for (const [key, geometry] of models ?? []) {
    const triangles = (geometry.index?.count ?? 0) / 3
    expect(triangles, key).toBeGreaterThan(40)
    expect(triangles, key).toBeLessThanOrEqual(CAPS.find(([pattern]) => pattern.test(key))?.[1] ?? 0)
    expect(geometry.getAttribute('paint').itemSize).toBe(4)
    expect(geometry.getAttribute('uv').count, key).toBe(geometry.getAttribute('position').count)
  }
  expect(treeAtlas()).toBeInstanceOf(THREE.Texture)
})

// A card's texture coordinates run one atlas width over (assets/trees/kit.py), which the tree material thins away edge on.
const cards = (key: string, models: Awaited<ReturnType<typeof loadTreeModels>>) => {
  const uv = models?.get(key)?.getAttribute('uv')
  return Array.from({ length: uv?.count ?? 0 }, (_, i) => uv?.getX(i) ?? 0).filter((u) => u > 1).length / 4
}

test('a crown is sprays of leaves on cards and a bare tree has its twigs on cards', async () => {
  const models = await loadTreeModels()

  for (const key of ['broadleaf/1-summer', 'broadleaf/2-autumn-light', 'conifer/3-evergreen', 'fruit_tree/1-blossom']) expect(cards(key, models), key).toBeGreaterThan(12)
  expect(cards('broadleaf/1-bare', models)).toBeGreaterThan(8)
  expect(cards('broadleaf/1-spring', models)).toBeLessThan(cards('broadleaf/1-summer', models))
})

test('a tree paints its wood as it is and marks its foliage for the season to tint', async () => {
  const models = await loadTreeModels()
  const marks = (key: string) => {
    const paint = models?.get(key)?.getAttribute('paint')
    return new Set(Array.from({ length: paint?.count ?? 0 }, (_, i) => paint?.getW(i)))
  }

  expect(marks('broadleaf/1-bare')).toEqual(new Set([0]))
  expect(marks('broadleaf/1-summer')).toEqual(new Set([0, 1]))
  expect(marks('conifer/2-evergreen-light')).toEqual(new Set([0, 1]))
})
