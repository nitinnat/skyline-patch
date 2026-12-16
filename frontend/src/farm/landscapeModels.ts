import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FarmOut, LandscapeTile } from '../api/types'
import { LANDSCAPE, type WorldLook } from '../world/palette'
import { hash, rng } from '../world/plants/kit'
import { partsLoader } from './buildingModels'
import { groundTiles, instanced, placed } from './farmLand'
import { TREE } from './farmModels'
import { type Links, pathLinks } from './landscape'
import { PAINTERS, pick, type Rgb, seasoned } from './surfaces'
import { farTwin, outline, shadowTwin, slim } from './slim'
import { farmPath, yardKit } from './yardModels'

// Surfaces repeat every two tiles, so a pattern never lines up with the grid.
const PERIOD = 2
const SIZE = 256
const PAINT_Y = 0.012
const PATH_Y = 0.018
const PATH_HALF = 0.31
const KERB = 0.06
const HEDGE = { thick: 0.36, high: 0.72 }
const LEAF_LIGHT = 0x9a9a9a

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

// A tile's run of three edging stones along its edge.
function edgingGeometry(salt: string) {
  const random = rng(hash(salt))
  return merged([-1, 0, 1].map((k) =>
    new RoundedBoxGeometry(0.3, 0.09, 0.11, 1, 0.03).rotateY((random() - 0.5) * 0.12).translate(k * 0.33, 0.04 + (random() - 0.5) * 0.02, 0),
  ))
}

// The landscaping authored in Blender by `assets/landscaping/rebuild.sh`, a file a kind under `models/landscaping`.
export const LANDSCAPING = ['hedge', 'edging', 'flower_border', 'box_shrub', 'flowering_shrub', 'conifer', 'ornamental_tree'] as const
type Authored = (typeof LANDSCAPING)[number]
const files = partsLoader<Authored>('models/landscaping', 'landscapeModels')

// Settles once every authored kind has loaded or could not be. The farm waits for it, so a piece built in code shows
// only when its file could not be had; one that could not be is asked for again next time.
export const loadLandscapeModels = () => Promise.all(LANDSCAPING.map(files.ready)).then(() => undefined)

// A few runs of edging stones, each its own order of shapes, one picked for each tile so a long edge never repeats.
const RUNS = ['edging1', 'edging2', 'edging3']

// Each part the landscaping draws: the file and the part in it that it is drawn from, and the build in code that
// stands in for it when the file cannot be had. Every part is light and shade, multiplied by the colour the season
// gives it.
const PARTS: Record<string, [Authored, string, () => THREE.BufferGeometry]> = {
  hedge: ['hedge', 'Body', hedgeGeometry],
  ...Object.fromEntries(RUNS.map((run, k) => [run, ['edging', `Run${k + 1}`, () => edgingGeometry(run)]])),
  clump: ['flower_border', 'Clump', () => mound(0.14, 0.7, 1, 1)],
  flower: ['flower_border', 'Flower', () => new THREE.IcosahedronGeometry(0.065, 1).scale(1, 0.6, 1)],
  box: ['box_shrub', 'Body', () => mound(0.36, 0.92, 1, 2).translate(0, 0.32, 0)],
  shrub: ['flowering_shrub', 'Body', () => mound(0.42, 0.78, 1, 3).translate(0, 0.3, 0)],
  bloom: ['flowering_shrub', 'Bloom', () => blossoms(0.42, 0.78, 16, 0.05).translate(0, 0.3, 0)],
  twigs: ['flowering_shrub', 'Twigs', () => TREE.bare().clone().translate(0, -1.05, 0).scale(0.35, 0.35, 0.35)],
  conifer: ['conifer', 'Body', coniferGeometry],
  trunk: ['ornamental_tree', 'Trunk', () => TREE.trunk().clone()],
  crown: ['ornamental_tree', 'Crown', () => mound(0.95, 0.85, 1, 4).translate(0, 1.65, 0)],
  tuft: ['ornamental_tree', 'Tuft', () => mound(0.72, 0.85, 1, 5).translate(0.18, 2.25, -0.1)],
  bare: ['ornamental_tree', 'Bare', () => TREE.bare().clone()],
}

// A part slimmed for drawing; one built in code is painted in full light, so it takes the season's colour as it is.
function drawable([file, part, build]: (typeof PARTS)[string]) {
  const authored = files.parts(file)?.get(part)
  const geometry = slim(authored ?? build())
  if (!authored) geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1), 3))
  return geometry
}

// A part as the farm draws it, for the farm seen from somewhere else.
export const landscapePart = (key: string) => drawable(PARTS[key])

// By night foliage glows faintly in its own colour, so a hedge's or a shrub's sides do not go black. By day it does not
// glow at all: `glow` follows the scene's night glow.
function foliage() {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true, emissive: LEAF_LIGHT, emissiveIntensity: 0 })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;',
    )
  }
  material.customProgramCacheKey = () => 'landscape-foliage'
  return material
}

const shade = new THREE.Color()
// The landscaping that casts a shadow, each from the coarse shape its file holds beside the part, `<part>Shadow`, or
// from a simplified outline of itself when there is none.
const CASTERS = ['hedge', 'box', 'shrub', 'conifer', 'crown', 'tuft']
const turnOf = (tile: LandscapeTile, salt: string) => rng(hash(`${salt}:${tile.x},${tile.y}`))

// Everything laid on the farm in Arrange's landscaping, built once per landscape: each painted surface and each path is
// one merged mesh, and the border flowers, hedges, edging stones and scenery plants are instanced, the heaviest of them
// drawn from the coarser `<part>Far` their files hold when the view zooms far out. The materials and textures are made
// once for the season and kept until `dispose`; each rebuild frees only its own geometry and buffers.
export class Landscape {
  readonly group = new THREE.Group()
  private readonly surfaces = new Map<string, THREE.MeshStandardMaterial>()
  private readonly kerb: THREE.MeshStandardMaterial
  private readonly leaves = foliage()
  private readonly matte = new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true })
  private readonly flat = new THREE.MeshStandardMaterial({ roughness: 1 })
  private readonly bark: THREE.MeshStandardMaterial
  private readonly geometries: Record<string, THREE.BufferGeometry>
  private readonly fars: Map<string, THREE.BufferGeometry>
  private readonly outlines: Map<string, THREE.BufferGeometry>
  private readonly distant: [THREE.InstancedMesh, THREE.BufferGeometry][] = []

  constructor(private readonly look: WorldLook) {
    this.kerb = new THREE.MeshStandardMaterial({ color: LANDSCAPE.kerb, roughness: 1 })
    this.bark = new THREE.MeshStandardMaterial({ color: look.bark, roughness: 0.85, vertexColors: true })
    this.geometries = Object.fromEntries(Object.entries(PARTS).map(([key, part]) => [key, drawable(part)]))
    this.fars = new Map(
      Object.entries(PARTS).flatMap(([key, [file, part]]) => {
        const far = files.parts(file)?.get(`${part}Far`)
        return far ? [[key, slim(far)]] : []
      }),
    )
    this.outlines = new Map(
      CASTERS.map((key) => {
        const [file, part] = PARTS[key]
        return [key, outline(files.parts(file)?.get(`${part}Shadow`) ?? this.geometries[key])]
      }),
    )
  }

  private surface(kind: string) {
    let material = this.surfaces.get(kind)
    if (!material) {
      material = new THREE.MeshStandardMaterial({ map: surfaceTexture(seasoned(PAINTERS[kind], this.look)), roughness: 1 })
      this.surfaces.set(kind, material)
    }
    return material
  }

  glow(level: number) {
    this.leaves.emissiveIntensity = level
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
    this.path(farm)
    this.border(of('flower_border'))
    this.edges(of('hedge'), of('edging'))
    this.plants(of('box_shrub'), of('flowering_shrub'), of('conifer'), of('ornamental_tree'))
    for (const [mesh, far] of this.distant.splice(0)) this.group.add(farTwin(mesh, far))
  }

  // The farm's own path, built with the landscaping so it opens to each path laid beside it: authored pieces from the
  // yard kit, or flat tiles while the kit cannot be had.
  private path(farm: FarmOut) {
    const tiles = farm.layout.rows.flatMap((row, y) => [...row].flatMap((kind, x) => (kind === 'p' ? [{ x, y }] : [])))
    if (!tiles.length) return
    const kit = yardKit()
    this.group.add(kit ? farmPath(kit, farm, tiles) : groundTiles('path', tiles, 0.008, this.look.ground.path, this.flat))
  }

  // A caster with an outline hands its shadow to a twin drawn from it, and a part with a far version its view zoomed
  // far out, once its colours are set.
  private add(name: string, material: THREE.Material, count: number, shadow = false) {
    const mesh = instanced(this.geometries[name], material, count, shadow)
    mesh.name = `landscape-${name}`
    this.group.add(mesh)
    const shape = this.outlines.get(name)
    if (shadow && shape) this.group.add(shadowTwin(mesh, shape))
    const far = this.fars.get(name)
    if (far) this.distant.push([mesh, far])
    return mesh
  }

  // The border's perennials die back in winter, leaves and flowers both.
  private border(tiles: LandscapeTile[]) {
    const { border, hedge } = this.look
    if (!tiles.length || !border.length) return
    const clumps = this.add('clump', this.leaves, tiles.length * 4)
    const flowers = this.add('flower', this.matte, tiles.length * 7)
    tiles.forEach((tile, n) => {
      const random = turnOf(tile, 'border')
      for (let i = 0; i < 4; i++) {
        const x = tile.x + 0.25 + (i % 2) * 0.5 + (random() - 0.5) * 0.2
        const z = tile.y + 0.25 + Math.floor(i / 2) * 0.5 + (random() - 0.5) * 0.2
        clumps.setMatrixAt(n * 4 + i, placed(x, 0.02, z, 0.9 + random() * 0.5, random() * 6))
        clumps.setColorAt(n * 4 + i, shade.copy(hedge[0]).lerp(hedge[1], random()).offsetHSL(0.02, 0.05, 0.04))
      }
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
    const { hedge } = this.look
    if (hedges.length) {
      const mesh = this.add('hedge', this.leaves, hedges.length, true)
      hedges.forEach((tile, i) => {
        const { x, z, turn } = along(tile)
        const random = turnOf(tile, 'hedge')
        mesh.setMatrixAt(i, placed(x, 0, z, 1, turn + (random() < 0.5 ? 0 : Math.PI)))
        mesh.setColorAt(i, shade.copy(hedge[0]).lerp(hedge[1], random()))
      })
    }
    for (const run of RUNS) {
      const tiles = edging.filter((tile) => pick(RUNS, turnOf(tile, 'run')()) === run)
      if (!tiles.length) continue
      const stones = this.add(run, this.matte, tiles.length)
      tiles.forEach((tile, i) => {
        const { x, z, turn } = along(tile)
        const random = turnOf(tile, 'edging')
        stones.setMatrixAt(i, placed(x, 0, z, 0.95 + random() * 0.1, turn + (random() < 0.5 ? 0 : Math.PI)))
        stones.setColorAt(i, shade.setHex(pick(LANDSCAPE.flagstone, random())))
      })
    }
  }

  private plants(boxes: LandscapeTile[], shrubs: LandscapeTile[], conifers: LandscapeTile[], trees: LandscapeTile[]) {
    const { hedge, shrub, pine, bloomShrub, bareShrub, ornamental } = this.look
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
      const grown = (random: () => number) => 0.9 + random() * 0.25
      const mesh = this.add(bareShrub ? 'twigs' : 'shrub', bareShrub ? this.bark : this.leaves, shrubs.length, true)
      stand(mesh, shrubs, grown, 'shrub')
      if (!bareShrub) shrubs.forEach((tile, i) => mesh.setColorAt(i, shade.copy(shrub).offsetHSL(0, 0, (turnOf(tile, 'tone')() - 0.5) * 0.08)))
      if (bloomShrub.length) {
        const blooms = this.add('bloom', this.matte, shrubs.length)
        stand(blooms, shrubs, grown, 'shrub')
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
    stand(this.add('trunk', this.bark, trees.length, true), trees, size, 'tree')
    if (!ornamental) return stand(this.add('bare', this.bark, trees.length, true), trees, size, 'tree')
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
    for (const material of [this.kerb, this.leaves, this.matte, this.flat, this.bark]) material.dispose()
    for (const geometry of [...Object.values(this.geometries), ...this.fars.values(), ...this.outlines.values()]) geometry.dispose()
  }
}
