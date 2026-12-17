import * as THREE from 'three'
import type { FarmOut, Tiles } from '../api/types'
import { frosted } from '../world/frost'
import { MEADOW, type WorldLook } from '../world/palette'
import { at, blob, Builder, hash, leaf, type LeafSpec, orient, palmLeaf, rng, sphereGeo, stem, swaying, v3 } from '../world/plants/kit'
import { freeForDecoration, laid, type Point, spotKey, within } from './grid'
import { grassDetailed } from './groundDetail'
import { authoredDetail, DETAIL_KINDS, type DetailKind, type MeadowKind, NATIVE_KINDS, type NativeKind } from './meadowModels'
import { slim, VIEW_ERROR } from './slim'

export type { DetailKind, MeadowKind }

export interface Detail {
  kind: MeadowKind
  x: number
  z: number
  turn: number
  scale: number
  // A sown native's scientific name while it is in leaf or flower, for the caterpillars that eat it.
  latin?: string
}

const FLOWERS: DetailKind[] = ['daisy', 'buttercup', 'bluebell']
const OPEN = 'gt'
const DENSITY = [0, 0.15, 0.55, 0.85, 1]

const lattice = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const smooth = (t: number) => t * t * (3 - 2 * t)

export function valueNoise(x: number, y: number) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const u = smooth(x - ix)
  const v = smooth(y - iy)
  const top = lattice(ix, iy) + (lattice(ix + 1, iy) - lattice(ix, iy)) * u
  const bottom = lattice(ix, iy + 1) + (lattice(ix + 1, iy + 1) - lattice(ix, iy + 1)) * u
  return top + (bottom - top) * v
}

export const openGround = (farm: FarmOut, at: Point) => freeForDecoration(farm, at) && !laid(farm).has(spotKey({ ...at, layer: 'ground' }))

const drift = (x: number, y: number) => 0.78 * valueNoise(x / 6, y / 6) + 0.22 * valueNoise(x / 3 + 31, y / 3 + 17)

// The meadow's colour at a point on the map, in tiles: the season's deep and sunlit greens drifting over several tiles.
export function grassAt(x: number, y: number, [deep, mid, sun]: THREE.Color[], target: THREE.Color) {
  const k = THREE.MathUtils.clamp((drift(x, y) - 0.25) / 0.5, 0, 1)
  return k < 0.5 ? target.lerpColors(deep, mid, k * 2) : target.lerpColors(mid, sun, k * 2 - 1)
}

const TEXELS = 4

// One mesh for every grass tile, coloured by a small texture of the drifting greens under the grass-scale detail,
// lightly worn where it meets a path or a yard's walkway and softly shaded where it runs in under the trees.
export function meadowGround(width: number, depth: number, grass: Point[], rows: string[], look: WorldLook) {
  const w = width * TEXELS
  const h = depth * TEXELS
  const data = new Uint8Array(w * h * 4)
  const colour = new THREE.Color()
  const rgb = { r: 0, g: 0, b: 0 }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const px = (i + 0.5) / TEXELS
      const py = (j + 0.5) / TEXELS
      let wear = 0
      let shade = 0
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const tx = Math.floor(px) + dx
          const ty = Math.floor(py) + dy
          const kind = rows[ty]?.[tx]
          if (kind !== 'p' && kind !== 'y' && kind !== 't') continue
          const gap = Math.hypot(Math.max(tx - px, 0, px - tx - 1), Math.max(ty - py, 0, py - ty - 1))
          if (kind !== 't') wear = Math.max(wear, 1 - gap / 0.7)
          else shade = Math.max(shade, 1 - gap / 1.8)
        }
      grassAt(px, py, look.grass, colour)
        .lerp(look.worn, wear * 0.45)
        .multiplyScalar(1 - 0.14 * shade)
        .getRGB(rgb, THREE.SRGBColorSpace)
      data.set([rgb.r * 255, rgb.g * 255, rgb.b * 255, 255], (j * w + i) * 4)
    }
  const texture = new THREE.DataTexture(data, w, h)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true

  const positions: number[] = []
  const uvs: number[] = []
  const index: number[] = []
  grass.forEach(({ x, y }, n) => {
    for (const [cx, cy] of [
      [x, y],
      [x + 1, y],
      [x, y + 1],
      [x + 1, y + 1],
    ]) {
      positions.push(cx, 0, cy)
      uvs.push(cx / width, cy / depth)
    }
    const a = n * 4
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(index)
  const mesh = new THREE.Mesh(geometry, frosted(grassDetailed(new THREE.MeshStandardMaterial({ map: texture, roughness: 1 }))))
  mesh.name = 'meadow-ground'
  mesh.receiveShadow = true
  return mesh
}

// How many tiles of open grass lie between a tile and the nearest path, yard, fence or building, up to four.
function roomAt(rows: string[], x: number, y: number) {
  for (let r = 1; r < 4; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++)
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && !OPEN.includes(rows[y + dy]?.[x + dx] ?? 't')) return r
  return 4
}

// The meadow's scattered detail on every free grass tile, seeded by the tile so it is the same after a reload and a
// tile that is cleared and freed again grows back as it was. Land sown as a native meadow grows its own.
export function meadowPlan(farm: FarmOut, sown: Tiles[] = []): Detail[] {
  const { rows } = farm.layout
  const details: Detail[] = []
  rows.forEach((row, y) =>
    [...row].forEach((_, x) => {
      if (!openGround(farm, { x, y }) || sown.some((rect) => within(rect, { x, y }))) return
      const density = DENSITY[roomAt(rows, x, y)]
      const random = rng(hash(`meadow:${x},${y}`))
      const add = (kind: DetailKind, cx: number, cz: number, spread: number, scale: number, turn = random() * Math.PI * 2) =>
        details.push({
          kind,
          x: THREE.MathUtils.clamp(cx + (random() - 0.5) * spread, x + 0.08, x + 0.92),
          z: THREE.MathUtils.clamp(cz + (random() - 0.5) * spread, y + 0.08, y + 0.92),
          turn,
          scale,
        })
      const tufts = Math.floor(density * (1.5 + 4 * valueNoise(x / 4 + 9, y / 4 + 23)) + random())
      for (let i = 0; i < tufts; i++) add('tuft', x + 0.5, y + 0.5, 0.9, 0.8 + random() * 0.5, (random() - 0.5) * 1.2)
      if (valueNoise(x / 3 + 40, y / 3 + 40) > 0.6 && random() < density) {
        const kind = FLOWERS[Math.min(2, Math.floor(valueNoise(x / 7 + 90, y / 7 + 3) * 3))]
        const cx = x + 0.3 + random() * 0.4
        const cz = y + 0.3 + random() * 0.4
        const count = 3 + Math.floor(random() * 3)
        for (let i = 0; i < count; i++) add(kind, cx, cz, 0.45, 0.8 + random() * 0.4, (random() - 0.5) * 0.8)
      }
      if (valueNoise(x / 2.5 + 70, y / 2.5 + 11) > 0.7 && random() < 0.4 + density)
        add('clover', x + 0.5, y + 0.5, 0.5, 0.8 + random() * 0.4)
      if (random() < 0.06) add('pebble', x + 0.5, y + 0.5, 0.6, 0.7 + random() * 0.6)
    }),
  )
  return details
}

// Land for sale grown into a wild meadow: tall grass rising and falling in soft swells, lower where it thins at the
// edges, drifts of one wildflower at a time standing above it and the odd round shrub. Seeded by the tile like the
// meadow.
export function overgrowthPlan(tiles: Point[]): Detail[] {
  const wild = new Set(tiles.map(({ x, y }) => `${x},${y}`))
  const details: Detail[] = []
  for (const { x, y } of tiles) {
    const random = rng(hash(`wild:${x},${y}`))
    const edge = [-1, 1].some((d) => !wild.has(`${x + d},${y}`) || !wild.has(`${x},${y + d}`))
    const add = (kind: DetailKind, spread: number, scale: number, turn = random() * Math.PI * 2) =>
      details.push({ kind, x: x + 0.5 + (random() - 0.5) * spread, z: y + 0.5 + (random() - 0.5) * spread, turn, scale })
    const height = edge ? 0.6 : 0.75 + 0.5 * valueNoise(x / 5 + 3, y / 5 + 19)
    for (let i = 0; i < 3; i++) add('tall', 0.95, height * (0.8 + random() * 0.4), (random() - 0.5) * 1.2)
    if (!edge && valueNoise(x / 4 + 51, y / 4 + 8) > 0.66 && random() < 0.2) add('shrub', 0.4, 0.9 + random() * 0.5)
    if (valueNoise(x / 3.5 + 13, y / 3.5 + 7) > 0.56) {
      const kind = FLOWERS[Math.min(2, Math.floor(valueNoise(x / 9 + 30, y / 9 + 70) * 3))]
      const count = 2 + Math.floor(random() * 3)
      for (let i = 0; i < count; i++) add(kind, 0.85, 1.5 + random() * 0.5, (random() - 0.5) * 0.8)
    }
  }
  return details
}

const UP = new THREE.Vector3(0, 1, 0)
const VIEW = new THREE.Vector3(0, 0.58, 0.81)

// The camera always looks from the south, so every face of the soft detail is wound toward it and lit as if it were
// part of a dome rising from the ground: tufts shade like the meadow under them and take snow on top.
function domed(geometry: THREE.BufferGeometry, lift: number) {
  const position = geometry.attributes.position
  const normal = geometry.attributes.normal
  const color = geometry.attributes.color
  const index = geometry.index
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  if (index)
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i))
      b.fromBufferAttribute(position, index.getX(i + 1))
      c.fromBufferAttribute(position, index.getX(i + 2))
      if (b.sub(a).cross(c.sub(a)).dot(VIEW) >= 0) continue
      const first = index.getX(i + 1)
      index.setX(i + 1, index.getX(i + 2))
      index.setX(i + 2, first)
    }
  const n = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    a.fromBufferAttribute(position, i)
    n.set(a.x, 0, a.z).multiplyScalar(0.6).add(UP).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
    const shade = 0.7 + 0.3 * Math.min(1, a.y / lift)
    color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade)
  }
  return geometry
}

function bake(draw: (b: Builder, random: () => number) => void, seed: string) {
  const b = new Builder()
  draw(b, rng(hash(seed)))
  const [[, geometry]] = b.geometries()
  return geometry
}

const BLADE: LeafSpec = { color: MEADOW.blade, profile: 'linear', aspect: 0.22, curl: 0.15, fold: 0, vein: 0, tip: 0.12, segs: [3, 1] }

const STALK: LeafSpec = { ...BLADE, aspect: 0.05, curl: 0.05 }
const SEED: LeafSpec = { ...BLADE, color: MEADOW.seed, profile: 'lance', aspect: 0.3, curl: 0 }

function blades(b: Builder, random: () => number, count: number, height: number, lean: number) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + random() * 0.6
    const out = v3(Math.cos(a), 0, Math.sin(a))
    const base = out.clone().multiplyScalar(0.05 + random() * 0.08)
    const dir = out.clone().multiplyScalar(lean * (0.6 + random() * 0.7)).add(UP)
    b.add(leaf(BLADE), orient(base, dir, 0, height * (0.65 + random() * 0.45), out), 'matte')
  }
}

const PETAL_COUNTS = { daisy: 6, buttercup: 5, bluebell: 5 }

function flower(kind: keyof typeof PETAL_COUNTS) {
  const [petal, heart] = MEADOW[kind]
  const count = PETAL_COUNTS[kind]
  return bake(
    (b, random) => {
      blades(b, random, 3, 0.9, 0.7)
      const top = v3(0.06, 1.55, 0.04)
      stem(b, [v3(0, 0, 0), v3(0.02, 0.8, 0), top], 0.035, 0.025, MEADOW.stem, 3)
      for (let i = 0; i < count; i++)
        b.add(
          leaf({ color: petal, profile: 'petal', aspect: 0.55, curl: -0.05, fold: 0.05, vein: 0.04, tip: 0.04, segs: [3, 2] }),
          at(top, 0.42, (i / count) * Math.PI * 2, -0.35),
          'matte',
        )
      b.add(sphereGeo(5), at(top.clone().setY(top.y + 0.03), v3(0.14, 0.08, 0.14)), 'matte', heart)
    },
    kind,
  )
}

const GEOMETRIES: Record<DetailKind, () => THREE.BufferGeometry> = {
  tuft: () =>
    bake(
      (b, random) => {
        blades(b, random, 10, 1.5, 0.5)
      },
      'tuft',
    ),
  clover: () =>
    bake(
      (b, random) => {
        for (let k = 0; k < 4; k++) {
          const root = v3((random() - 0.5) * 0.9, 0, (random() - 0.5) * 0.9)
          const top = root.clone().setY(0.28 + random() * 0.15)
          stem(b, [root, top], 0.02, 0.015, MEADOW.stem, 3)
          for (let i = 0; i < 3; i++)
            b.add(
              palmLeaf({ color: MEADOW.clover, outline: 'heart', cup: 0.05, curl: 0.05, vein: 0.1, segs: [3, 8] }),
              at(top, 0.22, (i / 3) * Math.PI * 2 + k, -0.15),
              'matte',
            )
        }
      },
      'clover',
    ),
  pebble: () =>
    bake(
      (b, random) => {
        for (let k = 0; k < 3; k++) {
          const size = 0.12 + random() * 0.1
          const spot = v3((random() - 0.5) * 0.5, size * 0.15, (random() - 0.5) * 0.5)
          b.add(sphereGeo(7), at(spot, v3(size * 1.3, size * 0.55, size), random() * 3), 'matte', MEADOW.pebbles[k])
        }
      },
      'pebble',
    ),
  daisy: () => flower('daisy'),
  buttercup: () => flower('buttercup'),
  bluebell: () => flower('bluebell'),
  tall: () =>
    bake(
      (b, random) => {
        blades(b, random, 9, 1.5, 0.32)
        for (let k = 0; k < 2; k++) {
          const a = k * Math.PI + random()
          const out = v3(Math.cos(a), 0, Math.sin(a))
          const dir = out.clone().multiplyScalar(0.15).add(UP).normalize()
          const length = 1.6 + random() * 0.3
          b.add(leaf(STALK), orient(v3(0, 0, 0), dir, 0, length, out), 'matte')
          b.add(leaf(SEED), orient(dir.clone().multiplyScalar(length - 0.05), dir, 0, 0.4, out), 'matte')
        }
      },
      'tall',
    ),
  shrub: () =>
    bake(
      (b, random) => {
        for (let k = 0; k < 7; k++) {
          const a = (k / 6) * Math.PI * 2 + random() * 0.4
          const r = k ? 0.24 + random() * 0.08 : 0
          const size = k ? 0.24 + random() * 0.06 : 0.32
          const spot = v3(Math.cos(a) * r, k ? 0.2 + random() * 0.1 : 0.34, Math.sin(a) * r)
          blob(b, spot, v3(size, size * 0.85, size), MEADOW.leafy[k % 2], 'matte', 8, random() * 3)
        }
      },
      'shrub',
    ),
}

const SIZES: Record<DetailKind, number> = {
  tuft: 0.2,
  clover: 0.42,
  pebble: 0.4,
  daisy: 0.24,
  buttercup: 0.24,
  bluebell: 0.24,
  tall: 0.44,
  shrub: 1,
}
// How tall each soft kind's dome is, in its own units; the stones and the shrub keep their own shading.
const LIFTS: Record<DetailKind, number> = { tuft: 1.4, clover: 0.5, pebble: 0, daisy: 1.4, buttercup: 1.4, bluebell: 1.4, tall: 1.6, shrub: 0 }
const shaped = (kind: DetailKind, geometry: THREE.BufferGeometry) => (LIFTS[kind] ? domed(geometry, LIFTS[kind]) : geometry)

const authored = new Map<MeadowKind, THREE.BufferGeometry>()
const built = new Map<DetailKind, THREE.BufferGeometry>()
const once = <K extends MeadowKind>(made: Map<K, THREE.BufferGeometry>, kind: K, make: () => THREE.BufferGeometry) => {
  let found = made.get(kind)
  if (!found) made.set(kind, (found = make()))
  return found
}

const isNative = (kind: MeadowKind): kind is NativeKind => NATIVE_KINDS.some((native) => native === kind)
const NATIVE_SIZE = 0.36

// The kind's authored model once its file has loaded, and its code build while it has none; a native wildflower has
// only its authored model.
const geometryOf = (kind: MeadowKind) => {
  const body = authoredDetail(kind)
  if (isNative(kind)) return body && once(authored, kind, () => domed(body.clone(), 1.4))
  return body
    ? once(authored, kind, () => shaped(kind, body.clone()))
    : once(built, kind, () => slim(shaped(kind, GEOMETRIES[kind]()), VIEW_ERROR / SIZES[kind]))
}

// The detail's own swaying material, so rain can darken it with the ground it stands in without darkening the plants.
const MATERIAL = frosted(swaying(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })))

export function wetMeadow(wet: number) {
  MATERIAL.color.setScalar(1 - 0.38 * wet)
}

const matrix = new THREE.Matrix4()
const spin = new THREE.Quaternion()
const where = new THREE.Vector3()
const size = new THREE.Vector3()
const tint = new THREE.Color()
const STRAW = new THREE.Color(MEADOW.straw)
const RUSSET = new THREE.Color(MEADOW.russet)

// One instanced mesh per kind present in each of `parts` and in the rest, swaying with the plants, so the wind and
// reduced motion drive it the same way; a part the camera cannot see is not drawn. Tufts and clover take the colour of
// the grass they stand in, lying low and part withered through winter, tall grass the drifting colours of the wild
// meadow and shrubs the season's leaf, all lit by `sun`, and only the season's share of flower drifts is in bloom,
// whole drifts at a time. The geometry is shared for the page; dispose frees only the instances.
export function buildMeadow(details: Detail[], look: WorldLook, sun = 1.35, parts: Tiles[] = []) {
  const group = new THREE.Group()
  const blooming = ({ kind, x, z }: Detail) =>
    !FLOWERS.some((flower) => flower === kind) || lattice(Math.floor(x) + 101, Math.floor(z) + 57) < look.bloom
  // Through winter about half the lawn's tufts and clover die back to straw or russet, a few at a time.
  const lawn = (x: number, z: number) => {
    const fade = lattice(Math.floor(x * 3) + 13, Math.floor(z * 3) + 29)
    grassAt(x, z, look.grass, tint)
    return fade < 0.5 ? tint : tint.lerp(fade < 0.8 ? STRAW : RUSSET, 0.65 * look.mix.winter)
  }
  const buried: Partial<Record<MeadowKind, number>> = {
    tuft: 1 - 0.5 * look.mix.winter,
    clover: 1 - 0.5 * look.mix.winter,
    tall: 1 - 0.3 * look.mix.winter,
  }
  const tinted: Partial<Record<MeadowKind, (x: number, z: number) => THREE.Color>> = {
    tuft: lawn,
    clover: lawn,
    tall: (x, z) => grassAt(x + 50, z + 50, look.wild, tint),
    shrub: (x, z) => tint.copy(look.shrub).multiplyScalar(0.85 + 0.3 * lattice(Math.floor(x * 7), Math.floor(z * 7))),
  }
  const partOf = ({ x, z }: Detail) => parts.findIndex((part) => within(part, { x, y: z }))
  const meshes = [...parts.keys(), -1].flatMap((part) =>
    [...DETAIL_KINDS, ...NATIVE_KINDS].flatMap((kind) => {
      const mine = details.filter((detail) => detail.kind === kind && partOf(detail) === part && blooming(detail))
      const geometry = geometryOf(kind)
      if (!mine.length || !geometry) return []
      const mesh = new THREE.InstancedMesh(geometry, MATERIAL, mine.length)
      mesh.name = `meadow-${kind}`
      mesh.receiveShadow = true
      mine.forEach(({ x, z, turn, scale }, i) => {
        const height = scale * (isNative(kind) ? NATIVE_SIZE : SIZES[kind] * (buried[kind] ?? 1))
        mesh.setMatrixAt(i, matrix.compose(where.set(x, 0, z), spin.setFromAxisAngle(UP, turn), size.setScalar(height)))
        const colour = tinted[kind]?.(x, z)
        if (colour) mesh.setColorAt(i, colour.multiplyScalar(sun))
      })
      mesh.computeBoundingSphere()
      group.add(mesh)
      return [mesh]
    }),
  )
  return { group, meshes, dispose: () => meshes.forEach((mesh) => mesh.dispose()) }
}
