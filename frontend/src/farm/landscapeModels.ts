import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FarmOut, LandscapeTile } from '../api/types'
import { LANDSCAPE, LITTER, PETALS, type WorldLook } from '../world/palette'
import { hash, rng } from '../world/plants/kit'
import { instanced, placed } from './farmLand'
import { paint, TREE } from './farmModels'
import { type Links, pathLinks } from './landscape'
import { outline, shadowTwin, slim } from './slim'

// Surfaces repeat every two tiles, so a pattern never lines up with the grid.
const PERIOD = 2
const SIZE = 256
const PAINT_Y = 0.012
const PATH_Y = 0.018
const PATH_HALF = 0.31
const KERB = 0.06
const HEDGE = { thick: 0.36, high: 0.72 }

type Rgb = [number, number, number]
const rgb = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const scaled = ([r, g, b]: Rgb, k: number): Rgb => [r * k, g * k, b * k]

const lattice = (x: number, y: number, salt: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 982451653)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const wrap = (n: number, period: number) => ((n % period) + period) % period

// Smooth noise that tiles over the texture, `cells` lattice steps across it.
function noise(u: number, v: number, cells: number, salt: number) {
  const x = u * cells
  const y = v * cells
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const at = (i: number, j: number) => lattice(wrap(ix + i, cells), wrap(iy + j, cells), salt)
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * sx
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * sx
  return top + (bottom - top) * sy
}

// Stones laid at random over the texture, tiling: the nearest and second-nearest stone centres, the nearest one's
// cell (for its own colour) and which way from its centre the point lies (for the light on its top-left).
function stones(u: number, v: number, cells: number, salt: number, jitter = 0.8) {
  const x = u * cells
  const y = v * cells
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let first = 9
  let second = 9
  let cell = 0
  let dx = 0
  let dy = 0
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = wrap(ix + i, cells)
      const cy = wrap(iy + j, cells)
      const px = ix + i + 0.5 + (lattice(cx, cy, salt) - 0.5) * jitter
      const py = iy + j + 0.5 + (lattice(cx, cy, salt + 7) - 0.5) * jitter
      const d = Math.hypot(x - px, y - py)
      if (d < first) {
        second = first
        first = d
        cell = lattice(cx, cy, salt + 13)
        dx = x - px
        dy = y - py
      } else if (d < second) second = d
    }
  return { first, gap: second - first, cell, dx, dy }
}

const pick = <T>(list: readonly T[], t: number) => list[Math.min(list.length - 1, Math.floor(t * list.length))]

type Painter = (u: number, v: number) => { colour: Rgb; crevice: number }

const pebbles =
  (tones: readonly number[], fill: number, cells: number): Painter =>
  (u, v) => {
    const { first, cell, dx, dy } = stones(u, v, cells, 3, 0.9)
    const grain = noise(u, v, 48, 5) * 0.16 - 0.08
    if (first > 0.42) return { colour: scaled(rgb(fill), 0.92 + grain), crevice: 1 }
    const lit = 1 + (-dx - dy) * 0.28 - first * 0.18
    return { colour: scaled(rgb(pick(tones, cell)), lit + grain), crevice: Math.max(0, first - 0.3) * 4 }
  }

const paving =
  (tones: readonly number[], grout: number, cells: number, joint: number): Painter =>
  (u, v) => {
    const { gap, cell, dx, dy } = stones(u, v, cells, 11, 0.85)
    const grain = noise(u, v, 32, 9) * 0.14 - 0.07 + noise(u, v, 6, 4) * 0.08
    if (gap < joint) return { colour: scaled(rgb(grout), 0.95 + grain), crevice: 1 }
    const bevel = Math.min(1, (gap - joint) / (joint * 2.2))
    const lit = 0.84 + 0.16 * bevel + (-dx - dy) * 0.05
    return { colour: scaled(rgb(pick(tones, cell)), lit + grain), crevice: 0 }
  }

// Running bond, four bricks to a tile along and eight rows down the two-tile texture.
const bricks: Painter = (u, v) => {
  const row = Math.floor(v * 8)
  const along = u * 4 + (row % 2) * 0.5
  const column = Math.floor(along)
  const fx = along - column
  const fy = v * 8 - row
  const mortar = Math.min(fx, 1 - fx) * 2 < 0.07 || Math.min(fy, 1 - fy) * 2 < 0.13
  const grain = noise(u, v, 40, 6) * 0.12 - 0.06
  if (mortar) return { colour: scaled(rgb(LANDSCAPE.mortar), 0.96 + grain), crevice: 1 }
  const edge = Math.min(Math.min(fx, 1 - fx) * 8, Math.min(fy, 1 - fy) * 4, 1)
  const tone = lattice(wrap(column, 4), row, 21)
  return { colour: scaled(rgb(pick(LANDSCAPE.brick, tone)), 0.86 + 0.14 * edge + grain), crevice: 0 }
}

// Shredded bark: long chips, each lying its own way, over dark crumbs. Chips overlap, the nearest on top.
const CHIPS = 18
const mulch: Painter = (u, v) => {
  const x = u * CHIPS
  const y = v * CHIPS
  let best = 9
  let cell = 0
  for (let j = -2; j <= 2; j++)
    for (let i = -2; i <= 2; i++) {
      const cx = wrap(Math.floor(x) + i, CHIPS)
      const cy = wrap(Math.floor(y) + j, CHIPS)
      const dx = x - (Math.floor(x) + i + lattice(cx, cy, 17))
      const dy = y - (Math.floor(y) + j + lattice(cx, cy, 18))
      const turn = lattice(cx, cy, 19) * Math.PI
      const along = dx * Math.cos(turn) + dy * Math.sin(turn)
      const across = (dy * Math.cos(turn) - dx * Math.sin(turn)) * 3.2
      const d = Math.hypot(along, across)
      if (d < best) {
        best = d
        cell = lattice(cx, cy, 20)
      }
    }
  const grain = noise(u, v, 96, 8) * 0.2 - 0.1
  if (best > 0.75) return { colour: scaled(rgb(LANDSCAPE.mulch[3]), 0.8 + grain), crevice: 1 }
  return { colour: scaled(rgb(pick(LANDSCAPE.mulch, cell)), 1.08 - best * 0.35 + grain), crevice: 0.2 }
}

const soil: Painter = (u, v) => {
  const crumbs = noise(u, v, 40, 12)
  const clods = noise(u, v, 10, 13)
  const colour = mixRgb(rgb(LANDSCAPE.soil[0]), rgb(LANDSCAPE.soil[1]), crumbs * 0.7 + clods * 0.3)
  return { colour: scaled(colour, crumbs > 0.78 ? 1.18 : 1), crevice: 1 - clods }
}

const PAINTERS: Record<string, Painter> = {
  gravel: pebbles(LANDSCAPE.gravel, LANDSCAPE.gravelFill, 13),
  gravel_path: pebbles(LANDSCAPE.pathGravel, LANDSCAPE.pathFill, 15),
  mulch,
  flagstone: paving(LANDSCAPE.flagstone, LANDSCAPE.grout, 2.2, 0.07),
  stone_path: paving(LANDSCAPE.cobble, LANDSCAPE.grout, 4, 0.1),
  brick: bricks,
  flower_border: soil,
}

// The season on top of a surface: snow lying in its cracks and over it, fallen leaves, a few spring petals.
function seasoned(paint: Painter, look: WorldLook): (u: number, v: number) => Rgb {
  const { winter, autumn, spring } = look.mix
  const snow = rgb(LANDSCAPE.snow)
  return (u, v) => {
    const { colour, crevice } = paint(u, v)
    let out = colour
    if (winter) {
      const lying = THREE.MathUtils.clamp(0.2 + 0.5 * noise(u, v, 8, 41) + 0.35 * crevice, 0, 1)
      out = mixRgb(out, snow, winter * lying * 0.8)
    }
    const leaf = stones(u, v, 9, 51, 0.9)
    if (autumn && leaf.cell < 0.16 * autumn && Math.hypot(leaf.dx * 1.6, leaf.dy) < 0.24)
      out = scaled(rgb(pick(LITTER, leaf.cell / (0.16 * autumn))), 0.9 + leaf.dx * 0.3)
    const petal = stones(u, v, 12, 61, 0.9)
    if (spring && petal.cell < 0.07 * spring && petal.first < 0.12) out = rgb(pick(PETALS, petal.cell / (0.07 * spring)))
    return out
  }
}

function surfaceTexture(paint: (u: number, v: number) => Rgb) {
  const data = new Uint8Array(SIZE * SIZE * 4)
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      const [r, g, b] = paint((i + 0.5) / SIZE, (j + 0.5) / SIZE)
      data.set([Math.min(255, r), Math.min(255, g), Math.min(255, b), 255], (j * SIZE + i) * 4)
    }
  const texture = new THREE.DataTexture(data, SIZE, SIZE)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

// Flat rectangles on the ground in one geometry, textured by where they lie so neighbours run on seamlessly.
class Flats {
  readonly positions: number[] = []
  readonly uvs: number[] = []
  readonly index: number[] = []

  rect(x0: number, z0: number, x1: number, z1: number, y: number) {
    const a = this.positions.length / 3
    for (const [x, z] of [
      [x0, z0],
      [x1, z0],
      [x0, z1],
      [x1, z1],
    ]) {
      this.positions.push(x, y, z)
      this.uvs.push(x / PERIOD, z / PERIOD)
    }
    this.index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
  }

  // A path tile: a square in the middle with an arm out to each side it joins, so corners and junctions meet cleanly.
  path(x: number, z: number, links: Links, half: number, y: number) {
    const cx = x + 0.5
    const cz = z + 0.5
    this.rect(cx - half, cz - half, cx + half, cz + half, y)
    if (links.up) this.rect(cx - half, z, cx + half, cz - half, y)
    if (links.down) this.rect(cx - half, cz + half, cx + half, z + 1, y)
    if (links.left) this.rect(x, cz - half, cx - half, cz + half, y)
    if (links.right) this.rect(cx + half, cz - half, x + 1, cz + half, y)
  }

  mesh(name: string, material: THREE.Material) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2))
    geometry.setIndex(this.index)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = `landscape-${name}`
    mesh.receiveShadow = true
    return mesh
  }
}

// A rounded mound with a lumpy outline, the shape of a clipped shrub or a clump of leaves.
function mound(radius: number, squash: number, detail: number, seed: number) {
  const geometry = new THREE.IcosahedronGeometry(radius, detail)
  const position = geometry.attributes.position
  const v = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i)
    const bump = 1 + 0.08 * Math.sin(v.x * 17 + seed) * Math.cos(v.z * 15 - v.y * 9 + seed)
    position.setXYZ(i, v.x * bump, Math.max(v.y * squash * bump, -radius * 0.25), v.z * bump)
  }
  geometry.computeVertexNormals()
  return geometry
}

function merged(parts: THREE.BufferGeometry[]) {
  const pieces = parts.map((part) => (part.index ? part.toNonIndexed() : part))
  const geometry = mergeGeometries(pieces)
  new Set([...parts, ...pieces]).forEach((part) => part.dispose())
  return geometry
}

// Little blossoms spread over the top of a mound.
function blossoms(radius: number, squash: number, count: number, size: number) {
  const random = rng(hash('blossoms'))
  return merged(Array.from({ length: count }, () => {
    const a = random() * Math.PI * 2
    const up = 0.25 + random() * 0.75
    const out = Math.sqrt(1 - up * up)
    return new THREE.IcosahedronGeometry(size, 0).translate(
      Math.cos(a) * out * radius,
      up * radius * squash,
      Math.sin(a) * out * radius,
    )
  }))
}

// A clipped hedge one tile long, a little longer so neighbours meet at corners, with leafy bumps along its top and
// both faces so it never reads as a box.
function hedgeGeometry() {
  const random = rng(hash('hedge'))
  const { thick, high } = HEDGE
  const parts: THREE.BufferGeometry[] = [new RoundedBoxGeometry(1 + thick * 0.7, high, thick, 1, 0.12).translate(0, high / 2, 0)]
  for (let i = 0; i < 9; i++) {
    const row = Math.floor(i / 3)
    const along = (i % 3) / 2 - 0.5 + (row - 1) * 0.12
    const bump = new THREE.IcosahedronGeometry(0.12 + random() * 0.06, 0).rotateY(random() * 6)
    const at: [number, number, number] =
      row === 0
        ? [along * 0.95, high - 0.05, (random() - 0.5) * 0.14]
        : [along * 0.95, 0.22 + random() * (high - 0.38), (row === 1 ? 1 : -1) * thick * 0.4]
    parts.push(bump.translate(at[0] + (random() - 0.5) * 0.1, at[1], at[2]))
  }
  return merged(parts)
}

function coniferGeometry() {
  const parts = [
    new THREE.CylinderGeometry(0.05, 0.06, 0.22, 6).translate(0, 0.11, 0),
    new THREE.ConeGeometry(0.3, 0.75, 9).translate(0, 0.52, 0),
    new THREE.ConeGeometry(0.24, 0.65, 9).translate(0, 0.86, 0),
    new THREE.ConeGeometry(0.15, 0.5, 9).translate(0, 1.18, 0),
  ]
  return merged(parts)
}

const shade = new THREE.Color()
const SNOW = new THREE.Color(LANDSCAPE.snow)
// The landscaping that casts a shadow, each through a simplified outline of itself.
const CASTERS = ['hedge', 'box', 'shrub', 'conifer', 'crown', 'tuft']
const turnOf = (tile: LandscapeTile, salt: string) => rng(hash(`${salt}:${tile.x},${tile.y}`))

// Everything laid on the farm in Arrange's landscaping, built once per landscape: each painted surface and each path is
// one merged mesh, and the border flowers, hedges, edging stones and scenery plants are instanced. The materials and
// textures are made once for the season and kept until `dispose`; each rebuild frees only its own geometry and buffers.
export class Landscape {
  readonly group = new THREE.Group()
  private readonly surfaces = new Map<string, THREE.MeshStandardMaterial>()
  private readonly kerb: THREE.MeshStandardMaterial
  private readonly leaves = new THREE.MeshStandardMaterial({ roughness: 0.9 })
  private readonly matte = new THREE.MeshStandardMaterial({ roughness: 0.85 })
  private readonly geometries: Record<string, THREE.BufferGeometry>
  private readonly outlines: Map<string, THREE.BufferGeometry>

  constructor(private readonly look: WorldLook) {
    this.kerb = new THREE.MeshStandardMaterial({ color: LANDSCAPE.kerb, roughness: 1 })
    const built: Record<string, THREE.BufferGeometry> = {
      hedge: hedgeGeometry(),
      cap: new RoundedBoxGeometry(1 + HEDGE.thick * 0.7, 0.1, HEDGE.thick + 0.1, 2, 0.05).translate(0, HEDGE.high + 0.09, 0),
      stone: new RoundedBoxGeometry(0.3, 0.09, 0.11, 1, 0.03).translate(0, 0.04, 0),
      clump: mound(0.14, 0.7, 1, 1),
      flower: new THREE.IcosahedronGeometry(0.065, 1).scale(1, 0.6, 1),
      box: mound(0.36, 0.92, 1, 2).translate(0, 0.32, 0),
      shrub: mound(0.42, 0.78, 1, 3).translate(0, 0.3, 0),
      bloom: blossoms(0.42, 0.78, 16, 0.05).translate(0, 0.3, 0),
      conifer: coniferGeometry(),
      crown: mound(0.95, 0.85, 1, 4).translate(0, 1.65, 0),
      tuft: mound(0.72, 0.85, 1, 5).translate(0.18, 2.25, -0.1),
    }
    this.geometries = Object.fromEntries(Object.entries(built).map(([key, geometry]) => [key, slim(geometry)]))
    this.outlines = new Map(CASTERS.map((key) => [key, outline(this.geometries[key])]))
  }

  private surface(kind: string) {
    let material = this.surfaces.get(kind)
    if (!material) {
      material = new THREE.MeshStandardMaterial({ map: surfaceTexture(seasoned(PAINTERS[kind], this.look)), roughness: 1 })
      this.surfaces.set(kind, material)
    }
    return material
  }

  set(farm: FarmOut) {
    this.clear()
    const paths = new Set(farm.landscaping.filter(({ layer }) => layer === 'path').map(({ key }) => key))
    const byKind = new Map<string, LandscapeTile[]>()
    for (const tile of farm.landscape) byKind.set(tile.kind, byKind.get(tile.kind)?.concat(tile) ?? [tile])
    const of = (kind: string) => byKind.get(kind) ?? []

    for (const [kind, tiles] of byKind) {
      if (!PAINTERS[kind]) continue
      const flats = new Flats()
      if (paths.has(kind)) {
        const kerb = new Flats()
        for (const { x, y } of tiles) {
          const links = pathLinks(farm, { x, y })
          kerb.path(x, y, links, PATH_HALF + KERB, PATH_Y - 0.003)
          flats.path(x, y, links, PATH_HALF, PATH_Y)
        }
        this.group.add(kerb.mesh(`${kind}-kerb`, this.kerb))
      } else for (const { x, y } of tiles) flats.rect(x, y, x + 1, y + 1, PAINT_Y)
      this.group.add(flats.mesh(kind, this.surface(kind)))
    }
    this.border(of('flower_border'))
    this.edges(of('hedge'), of('edging'))
    this.plants(of('box_shrub'), of('flowering_shrub'), of('conifer'), of('ornamental_tree'))
  }

  // A caster with an outline hands its shadow to a twin drawn from it.
  private add(name: string, material: THREE.Material, count: number, shadow = false, geometry = this.geometries[name]) {
    const mesh = instanced(geometry, material, count, shadow)
    mesh.name = `landscape-${name}`
    this.group.add(mesh)
    const shape = this.outlines.get(name)
    if (shadow && shape) this.group.add(shadowTwin(mesh, shape))
    return mesh
  }

  private border(tiles: LandscapeTile[]) {
    if (!tiles.length) return
    const { border, hedge } = this.look
    const clumps = this.add('clump', this.leaves, tiles.length * 4)
    const flowers = this.add('flower', this.matte, border.length ? tiles.length * 7 : 0)
    tiles.forEach((tile, n) => {
      const random = turnOf(tile, 'border')
      for (let i = 0; i < 4; i++) {
        const x = tile.x + 0.25 + (i % 2) * 0.5 + (random() - 0.5) * 0.2
        const z = tile.y + 0.25 + Math.floor(i / 2) * 0.5 + (random() - 0.5) * 0.2
        clumps.setMatrixAt(n * 4 + i, placed(x, 0.02, z, 0.9 + random() * 0.5, random() * 6))
        clumps.setColorAt(n * 4 + i, shade.copy(hedge[0]).lerp(hedge[1], random()).offsetHSL(0.02, 0.05, 0.04))
      }
      if (!border.length) return
      for (let i = 0; i < 7; i++) {
        const [x, y, z] = [tile.x + 0.12 + random() * 0.76, 0.15 + random() * 0.07, tile.y + 0.12 + random() * 0.76]
        flowers.setMatrixAt(n * 7 + i, placed(x, y, z, 0.8 + random() * 0.5))
        flowers.setColorAt(n * 7 + i, shade.setHex(border[Math.floor(random() * border.length)]))
      }
    })
  }

  private edges(hedges: LandscapeTile[], edging: LandscapeTile[]) {
    const along = ({ x, y, layer }: LandscapeTile) =>
      layer === 'edge_n' ? { x: x + 0.5, z: y, turn: 0 } : { x, z: y + 0.5, turn: Math.PI / 2 }
    const { hedge, mix } = this.look
    if (hedges.length) {
      const mesh = this.add('hedge', this.leaves, hedges.length, true)
      const caps = mix.winter > 0.3 ? this.add('cap', this.matte, hedges.length) : null
      hedges.forEach((tile, i) => {
        const { x, z, turn } = along(tile)
        const random = turnOf(tile, 'hedge')
        mesh.setMatrixAt(i, placed(x, 0, z, 1, turn + (random() < 0.5 ? 0 : Math.PI)))
        mesh.setColorAt(i, shade.copy(hedge[0]).lerp(hedge[1], random()))
        caps?.setMatrixAt(i, placed(x, 0, z, 1, turn))
        caps?.setColorAt(i, shade.setHex(LANDSCAPE.snow))
      })
    }
    if (edging.length) {
      const stones = this.add('stone', this.matte, edging.length * 3)
      edging.forEach((tile, i) => {
        const { x, z, turn } = along(tile)
        const random = turnOf(tile, 'edging')
        for (let k = 0; k < 3; k++) {
          const offset = (k - 1) * 0.33
          const at = turn ? [x, z + offset] : [x + offset, z]
          stones.setMatrixAt(i * 3 + k, placed(at[0], (random() - 0.5) * 0.02, at[1], 0.95 + random() * 0.1, turn + (random() - 0.5) * 0.12))
          stones.setColorAt(i * 3 + k, shade.setHex(pick(LANDSCAPE.flagstone, random())).lerp(SNOW, mix.winter * 0.35))
        }
      })
    }
  }

  private plants(boxes: LandscapeTile[], shrubs: LandscapeTile[], conifers: LandscapeTile[], trees: LandscapeTile[]) {
    const { hedge, shrub, pine, bloomShrub, ornamental } = this.look
    const stand = (mesh: THREE.InstancedMesh, tiles: LandscapeTile[], size: (random: () => number) => number, salt: string) =>
      tiles.forEach((tile, i) => {
        const random = turnOf(tile, salt)
        mesh.setMatrixAt(i, placed(tile.x + 0.5, 0, tile.y + 0.5, size(random), random() * Math.PI * 2))
      })
    if (boxes.length) {
      const mesh = this.add('box', this.leaves, boxes.length, true)
      stand(mesh, boxes, (random) => 0.9 + random() * 0.2, 'box')
      boxes.forEach((tile, i) => mesh.setColorAt(i, shade.copy(hedge[0]).lerp(hedge[1], turnOf(tile, 'tone')()).offsetHSL(0, 0, -0.03)))
    }
    if (shrubs.length) {
      const mesh = this.add('shrub', this.leaves, shrubs.length, true)
      stand(mesh, shrubs, (random) => 0.9 + random() * 0.25, 'shrub')
      shrubs.forEach((tile, i) => mesh.setColorAt(i, shade.copy(shrub).offsetHSL(0, 0, (turnOf(tile, 'tone')() - 0.5) * 0.08)))
      if (bloomShrub.length) {
        const blooms = this.add('bloom', this.matte, shrubs.length)
        stand(blooms, shrubs, (random) => 0.9 + random() * 0.25, 'shrub')
        shrubs.forEach((tile, i) => blooms.setColorAt(i, shade.setHex(pick(bloomShrub, turnOf(tile, 'tone')()))))
      }
    }
    if (conifers.length) {
      const mesh = this.add('conifer', this.leaves, conifers.length, true)
      stand(mesh, conifers, (random) => 0.85 + random() * 0.35, 'conifer')
      conifers.forEach((tile, i) => mesh.setColorAt(i, shade.copy(pine[0]).lerp(pine[2], turnOf(tile, 'tone')() * 0.6)))
    }
    if (!trees.length) return
    const size = (random: () => number) => 0.62 + random() * 0.12
    const bark = paint(this.look.bark)
    stand(this.add('trunk', bark, trees.length, true, TREE.trunk()), trees, size, 'tree')
    if (!ornamental) return stand(this.add('bare', bark, trees.length, true, TREE.bare()), trees, size, 'tree')
    // A small garden tree: a low-poly crown and a tuft on the trunk the forest uses.
    for (const [k, layer] of ['crown', 'tuft'].entries()) {
      const crown = this.add(layer, this.leaves, trees.length, true)
      stand(crown, trees, size, 'tree')
      trees.forEach((tile, i) => crown.setColorAt(i, shade.setHex(ornamental[k]).offsetHSL(0, 0, (turnOf(tile, 'tone')() - 0.5) * 0.06)))
    }
  }

  private clear() {
    for (const child of [...this.group.children]) {
      child.removeFromParent()
      if (child instanceof THREE.InstancedMesh) child.dispose()
      else if (child instanceof THREE.Mesh) child.geometry.dispose()
    }
  }

  dispose() {
    this.clear()
    this.group.removeFromParent()
    for (const material of this.surfaces.values()) {
      material.map?.dispose()
      material.dispose()
    }
    for (const material of [this.kerb, this.leaves, this.matte]) material.dispose()
    for (const geometry of [...Object.values(this.geometries), ...this.outlines.values()]) geometry.dispose()
  }
}
