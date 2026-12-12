import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import { serveTrees } from '../test/trees'
import { loadTreeModels, treeKeys } from './treeModels'

beforeEach(serveTrees)

// The most triangles a tree may have. The code-built trees these replace drew 1,096 for a round tree, 124 for a pine
// and 352 for a bare one on the map, and 294, 66 and 336 in the woods off it, and cast 674, 118 and 352 as shadow; an
// old fruit tree drew 1,880 in fruit. The light version of a tree is also what casts its shadow on the map. The conifers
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

  expect(treeKeys()).toHaveLength((3 * 4 + 3 + 2 * 4) * 2 + 3 * 3 + 2 * 3)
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
    expect(triangles(key), key).toBeLessThanOrEqual(triangles(near) * 0.85)
  }
})

// The farm camera sees a tree from every side and from 28 to 70 degrees above the ground on screens up to 21:9, each
// tree stretched 0.92 to 1.08 wide and 0.9 to 1.1 tall. Drawn 160 pixels across from such views, at the two stretches
// furthest apart, the face in front at each pixel of a near tree is one its far version keeps.
test('a far tree leaves out no face the camera can see', async () => {
  const models = await loadTreeModels()
  const SIZE = 160
  const point = new THREE.Vector3()
  const loaded = (key: string) => {
    const geometry = models?.get(key)
    if (!geometry?.index) throw new Error(`${key} has not loaded`)
    return { position: geometry.getAttribute('position'), index: geometry.index }
  }
  const triangles = (key: string) => {
    const { position, index } = loaded(key)
    return Array.from({ length: index.count / 3 }, (_, t) =>
      [0, 1, 2]
        .map((k) => point.fromBufferAttribute(position, index.getX(3 * t + k)).toArray().map((v) => v.toFixed(4)).join(' '))
        .sort()
        .join('|'),
    )
  }
  const holes: string[] = []

  for (const key of treeKeys().filter((key) => key.endsWith('-far'))) {
    const kept = new Set(triangles(key))
    const near = key.replace(/-far$/, '')
    const dropped = triangles(near).map((triangle) => !kept.has(triangle))
    const { position, index } = loaded(near)
    const [x, y, z] = [new Float64Array(position.count), new Float64Array(position.count), new Float64Array(position.count)]
    for (const stretch of [new THREE.Vector3(0.836, 1, 0.836), new THREE.Vector3(1.2, 1, 1.2)])
      for (let lift = 28; lift <= 70; lift += 6)
        for (let turn = 0; turn < 360; turn += 15) {
          const [up, round] = [(lift * Math.PI) / 180, (turn * Math.PI) / 180]
          const toward = new THREE.Vector3(Math.cos(up) * Math.sin(round), Math.sin(up), Math.cos(up) * Math.cos(round))
          const right = new THREE.Vector3(0, 1, 0).cross(toward).normalize()
          const above = toward.clone().cross(right)
          for (let i = 0; i < position.count; i++) {
            point.fromBufferAttribute(position, i).multiply(stretch)
            ;[x[i], y[i], z[i]] = [point.dot(right), point.dot(above), point.dot(toward)]
          }
          const [left, bottom] = [Math.min(...x), Math.min(...y)]
          const scale = (SIZE - 1) / Math.max(Math.max(...x) - left, Math.max(...y) - bottom)
          for (let i = 0; i < position.count; i++) [x[i], y[i]] = [(x[i] - left) * scale, (y[i] - bottom) * scale]
          const front = new Int32Array(SIZE * SIZE).fill(-1)
          const depth = new Float64Array(SIZE * SIZE).fill(-Infinity)
          for (let t = 0; t < index.count / 3; t++) {
            const [a, b, c] = [index.getX(3 * t), index.getX(3 * t + 1), index.getX(3 * t + 2)]
            const area = (x[b] - x[a]) * (y[c] - y[a]) - (y[b] - y[a]) * (x[c] - x[a])
            if (Math.abs(area) < 1e-9) continue
            for (let row = Math.floor(Math.min(y[a], y[b], y[c])); row <= Math.max(y[a], y[b], y[c]); row++)
              for (let column = Math.floor(Math.min(x[a], x[b], x[c])); column <= Math.max(x[a], x[b], x[c]); column++) {
                const [px, py] = [column + 0.5, row + 0.5]
                const wa = ((x[b] - px) * (y[c] - py) - (y[b] - py) * (x[c] - px)) / area
                const wb = ((x[c] - px) * (y[a] - py) - (y[c] - py) * (x[a] - px)) / area
                const nearest = wa * z[a] + wb * z[b] + (1 - wa - wb) * z[c]
                if (Math.min(wa, wb, 1 - wa - wb) >= 0 && nearest > depth[row * SIZE + column]) {
                  depth[row * SIZE + column] = nearest
                  front[row * SIZE + column] = t
                }
              }
          }
          const shows = front.filter((t) => t >= 0 && dropped[t]).length
          if (shows) holes.push(`${key} from ${lift} up and ${turn} round, stretched ${stretch.x}: ${shows} px`)
        }
  }
  expect(holes).toEqual([])
}, 120_000)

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
