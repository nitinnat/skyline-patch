import type * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import { serveTrees } from '../test/trees'
import { loadTreeModels, treeKeys } from './treeModels'

beforeEach(serveTrees)

// The most triangles a tree may have. The code-built trees these replace drew 1,096 for a round tree, 124 for a pine
// and 352 for a bare one on the map, and 294, 66 and 336 in the woods off it, and cast 674, 118 and 352 as shadow; an
// old fruit tree drew 1,880 in fruit. The far version of a tree is also what casts its shadow on the map. The conifers
// spend more than the three cones they replace and the broadleaves less: "cost no more" in woods.test.ts holds the
// whole woods to what it cost before.
const CAPS: [RegExp, number][] = [
  [/^broadleaf\/\d-\w+-light$/, 294],
  [/^broadleaf\/\d-bare$/, 420],
  [/^broadleaf\//, 1096],
  [/^conifer\/\d-evergreen-light$/, 140],
  [/^conifer\//, 700],
  [/^fruit_tree\/\d-\w+-light$/, 320],
  [/^fruit_tree\/\d-bare$/, 460],
  [/^fruit_tree\//, 1740],
]

test('every variant of every tree loads in each of its looks, near and far, under its triangle cap', async () => {
  const models = await loadTreeModels()

  expect(treeKeys()).toHaveLength((3 * 4 + 3 + 2 * 4) * 3)
  expect([...(models?.keys() ?? [])].sort()).toEqual(treeKeys().sort())
  for (const [key, geometry] of models ?? []) {
    const triangles = (geometry.index?.count ?? 0) / 3
    expect(triangles, key).toBeGreaterThan(40)
    expect(triangles, key).toBeLessThanOrEqual(CAPS.find(([pattern]) => pattern.test(key))?.[1] ?? 0)
    expect(geometry.getAttribute('paint').itemSize).toBe(4)
  }
})

// A crown of leaves hides much of itself, so a leafy far tree has shed at least a sixth of its triangles.
test('a far tree is its near tree less the faces the camera never sees, every point painted and shaded the same', async () => {
  const models = await loadTreeModels()
  const points = (geometry: THREE.BufferGeometry) => {
    const [position, normal, paint] = ['position', 'normal', 'paint'].map((name) => geometry.getAttribute(name))
    const values = (part: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) =>
      Array.from({ length: part.itemSize }, (_, k) => part.getComponent(i, k))
    return Array.from({ length: position.count }, (_, i) => ({
      at: values(position, i).map((v) => v.toFixed(4)).join(' '),
      look: [...values(normal, i), ...values(paint, i)],
    }))
  }
  const triangles = (key: string) => (models?.get(key)?.index?.count ?? 0) / 3

  for (const key of treeKeys().filter((key) => key.endsWith('-far'))) {
    const near = key.replace(/-far$/, '')
    const [shown, far] = [models?.get(near), models?.get(key)]
    if (!shown || !far) throw new Error(`${key} has not loaded`)
    const looks = new Map<string, number[][]>()
    for (const { at, look } of points(shown)) looks.set(at, [...(looks.get(at) ?? []), look])
    const unlike = points(far).filter(({ at, look }) => !looks.get(at)?.some((kept) => kept.every((v, k) => Math.abs(v - look[k]) < 0.01)))
    expect(unlike, key).toEqual([])
    expect(triangles(key), key).toBeLessThanOrEqual(triangles(near) * (/^(broadleaf|fruit_tree)\/\d-(?!bare)/.test(key) ? 0.85 : 1))
  }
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
