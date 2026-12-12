import { afterEach, expect, test } from 'vitest'
import { serveTrees } from '../test/trees'
import { disposeTreeModels, loadTreeModels, treeKeys, treeModels } from './treeModels'

afterEach(disposeTreeModels)

// The most triangles a tree may have. The code-built trees these replace drew 1,096 for a round tree, 124 for a pine
// and 352 for a bare one on the map, and 294, 66 and 336 in the woods off it, and cast 674, 118 and 352 as shadow; an
// old fruit tree drew 1,880 in fruit. The far version of a tree is also what casts its shadow on the map. The conifers
// spend more than the three cones they replace and the broadleaves less: "cost no more" in woods.test.ts holds the
// whole woods to what it cost before.
const CAPS: [RegExp, number][] = [
  [/^broadleaf\/\d-\w+-light$/, 260],
  [/^broadleaf\/\d-bare$/, 420],
  [/^broadleaf\//, 1096],
  [/^conifer\/\d-evergreen-light$/, 140],
  [/^conifer\//, 420],
  [/^fruit_tree\/\d-\w+-light$/, 320],
  [/^fruit_tree\/\d-bare$/, 460],
  [/^fruit_tree\//, 1740],
]

test('every variant of every tree loads in each of its looks, near and far, under its triangle cap', async () => {
  serveTrees()

  const models = await loadTreeModels()

  expect(treeKeys()).toHaveLength((3 * 4 + 3 + 2 * 4) * 2)
  expect([...(models?.keys() ?? [])].sort()).toEqual(treeKeys().sort())
  for (const [key, geometry] of models ?? []) {
    const triangles = (geometry.index?.count ?? 0) / 3
    expect(triangles, key).toBeGreaterThan(40)
    expect(triangles, key).toBeLessThanOrEqual(CAPS.find(([pattern]) => pattern.test(key))?.[1] ?? 0)
    expect(geometry.getAttribute('paint').itemSize).toBe(4)
  }
})

test('a tree paints its wood as it is and marks its foliage for the season to tint', async () => {
  serveTrees()

  const models = await loadTreeModels()
  const marks = (key: string) => {
    const paint = models?.get(key)?.getAttribute('paint')
    return new Set(Array.from({ length: paint?.count ?? 0 }, (_, i) => paint?.getW(i)))
  }

  expect(marks('broadleaf/1-bare')).toEqual(new Set([0]))
  expect(marks('broadleaf/1-summer')).toEqual(new Set([0, 1]))
  expect(marks('conifer/2-evergreen-light')).toEqual(new Set([0, 1]))
})

test('the trees are unknown while they load and null when one of their files cannot be had', async () => {
  serveTrees('conifer.glb')

  expect(treeModels()).toBeUndefined()
  expect(await loadTreeModels()).toBeNull()
  expect(treeModels()).toBeNull()
})

test('letting go of the trees frees their geometry and lets the next farm load them again', async () => {
  serveTrees()
  const models = await loadTreeModels()
  let freed = 0
  for (const geometry of models?.values() ?? []) geometry.addEventListener('dispose', () => freed++)

  disposeTreeModels()

  expect(freed).toBe(treeKeys().length)
  expect(treeModels()).toBeUndefined()
  expect(await loadTreeModels()).not.toBe(models)
})
