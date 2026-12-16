import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FarmBed, FarmOut, FarmPlant, Stage } from '../api/types'
import { markBody } from '../farm/decorModels'
import { geo, outlineOf, TINT } from '../farm/farmModels'
import type { PlannedPot } from '../farm/farmPlan'
import { type GroundsKit, groundsKit, stretched } from '../farm/groundsModels'
import { shadowChild } from '../farm/slim'
import { type Size, turned, yawOf } from '../farm/turns'
import { buildMarker, buildPlant, foliageFor, shelterPlant } from '../world'
import { finishMaterial, hash, rng } from '../world/plants/kit'
import { keep } from '../world/shared'
import { plantModelFile, plantModelReady } from '../world/plantModels'
import type { PlantInput } from '../world/plants'
import type { SeasonNow } from '../world/season'
import { letGo } from '../world/shared'
import { FrostCovers } from './frostCover'
import { bedOfPot, type CropSpot, type CropSpotOf, cropSpots } from './layout'
import { pose, poseOf, type StressPose } from './stressPose'

await MeshoptSimplifier.ready

// Two courses of inch-and-a-half cedar under a flat cap rail, six inches high in all, with square posts inside the
// corners.
const BOARD = { t: 0.125, h: 0.22 }
const CAP = { t: 0.05, w: 0.21 }
export const FRAME_H = 2 * BOARD.h + CAP.t
const POST = 0.2
export const SOIL_Y = FRAME_H - 0.1
const LATH = { w: 0.035, h: 0.022 }
// Each plant fills this share of the room it has, so neighbours just touch, and grows no larger than this.
const FILL = 1.05
const LARGEST = 1.7
// Sown thickly, a crop's plants grow into each other: none is drawn narrower than this share of a square, or a square
// of sixteen carrots is sixteen specks instead of one clump of carrot tops.
const NARROWEST = 0.5
// A plant widened so stands at least this far inside the bed's outer face: its leaves stay within the frame, and under
// the frost cover, which clears the tallest crop this far in.
const INSIDE = 0.35
// The triangles every crop in one bed may share; each plant is simplified to its share, within these bounds.
export const BED_TRIANGLES = 60_000
const FEWEST = 48
const MOST = 1536
const STAKE_IN = POST + 0.12
// A real plant label is a foot high, which the farm's camera loses among the crops; the trial stake is drawn half again as big.
const STAKE_SCALE = 1.5
const HIT = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false })

// Fresh western red cedar and loose, light potting mix: pale enough to read under the moon as well as by day.
const CEDAR = [0xcf9265, 0xc4875a, 0xd69c6e, 0xbf8054]
const GRAIN = new THREE.Color(0x96603b)
const END_GRAIN = new THREE.Color(0xe6bf8f)
const SUN_BLEACHED = new THREE.Color(0xddb187)
const POST_WOOD = new THREE.Color(0xb27a50)
const SOIL = [0x926a4b, 0xac835f]
const LATTICE = 0xd8c39a
const WHITE = new THREE.Color(0xffffff)
// Warm soil and cedar take little of the blue moonlight, so after dark a bed sank far below the moonlit grass it matches
// by day. As night falls the frame lifts from within by its own colour, this much at full dark.
export const MOONLIT = 0.2
export const moonlightAt = (glow: number) => MOONLIT * glow
export const moonlit = (fragment: string) =>
  fragment
    .replace('#include <common>', '#include <common>\nuniform float uMoonlight;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uMoonlight;')

function coloured(geometry: THREE.BufferGeometry, colorAt: (x: number, z: number, y: number) => THREE.Color) {
  geometry.deleteAttribute('uv')
  const position = geometry.attributes.position
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) colorAt(position.getX(i), position.getZ(i), position.getY(i)).toArray(colors, i * 3)
  return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, color: number) {
  const fixed = new THREE.Color(color)
  return coloured(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), () => fixed)
}

// One cedar board `length` long along x, centred on x and z with its foot at y 0: grain streaks along its length over
// every long face, its top a little weathered, and light end grain where its sawn ends show.
function cedarBoard(length: number, height: number, depth: number, random: () => number) {
  const segments = [Math.ceil(length * 5), Math.ceil(height * 24), depth > BOARD.t ? Math.ceil(depth * 24) : 1] as const
  const geometry = new THREE.BoxGeometry(length, height, depth, ...segments).translate(0, height / 2, 0)
  geometry.deleteAttribute('uv')
  const base = new THREE.Color(CEDAR[Math.floor(random() * CEDAR.length)])
  const [phase, wave] = [random() * 10, 1 + random() * 2]
  const { position, normal } = geometry.attributes
  const colors = new Float32Array(position.count * 3)
  const color = new THREE.Color()
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    if (Math.abs(normal.getX(i)) > 0.5) color.copy(END_GRAIN).lerp(GRAIN, 0.25 + 0.2 * Math.sin(Math.hypot(y - height / 2, z) * 60 + phase))
    else {
      const across = Math.abs(normal.getY(i)) > 0.5 ? z : y
      color.copy(base).lerp(GRAIN, Math.max(0, Math.sin(across * 40 + Math.sin(x * wave + phase) * 2.5 + phase)) ** 4 * 0.5)
      if (normal.getY(i) > 0.5) color.lerp(SUN_BLEACHED, 0.3)
    }
    color.toArray(colors, i * 3)
  }
  return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

// A cedar bed two courses high under a cap rail, round loose, light soil, with the light wooden lattice of square-foot
// gardening over it, one square to a foot: centred on the bed, its foot at y 0. The courses overlap at the corners in
// turn, so every corner shows the sawn ends of one course.
function buildFrame(w: number, h: number) {
  const random = rng(hash(`bed:${w}x${h}`))
  const { t } = BOARD
  const parts: THREE.BufferGeometry[] = []
  const wall = BOARD.h - 0.012
  for (const course of [0, 1]) {
    const [along, across] = course ? [w - 2 * t, h] : [w, h - 2 * t]
    for (const side of [-1, 1]) {
      parts.push(cedarBoard(along, wall, t, random).translate(0, course * BOARD.h, (side * (h - t)) / 2))
      parts.push(cedarBoard(across, wall, t, random).rotateY(Math.PI / 2).translate((side * (w - t)) / 2, course * BOARD.h, 0))
    }
  }
  const capAt = (size: number) => (size - CAP.w) / 2
  for (const side of [-1, 1]) {
    parts.push(cedarBoard(w, CAP.t, CAP.w, random).translate(0, 2 * BOARD.h, side * capAt(h)))
    const between = cedarBoard(h - 2 * CAP.w, CAP.t, CAP.w, random).rotateY(Math.PI / 2)
    parts.push(between.translate(side * capAt(w), 2 * BOARD.h, 0))
  }
  const postH = FRAME_H + 0.05
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const corner = new RoundedBoxGeometry(POST, postH, POST, 1, 0.03).translate(0, postH / 2, 0)
      const topped = coloured(corner, (_x, _z, y) => (y > postH - 0.01 ? END_GRAIN : POST_WOOD))
      parts.push(mergeVertices(topped.translate(sx * (w / 2 - t - POST / 2), 0, sz * (h / 2 - t - POST / 2))))
      topped.dispose()
    }
  const inner = { w: w - 2 * t, h: h - 2 * t }
  const soil = new THREE.PlaneGeometry(inner.w, inner.h, Math.ceil(inner.w * 5), Math.ceil(inner.h * 5)).rotateX(-Math.PI / 2)
  const position = soil.attributes.position
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)]
    const edge = Math.min(inner.w / 2 - Math.abs(x), inner.h / 2 - Math.abs(z))
    position.setY(i, SOIL_Y + Math.min(edge, 0.12) * 0.25 + Math.sin(x * 9.1 + z * 3.7) * Math.sin(z * 8.3 - x * 2.9) * 0.008)
  }
  soil.computeVertexNormals()
  const [dark, light] = SOIL.map((color) => new THREE.Color(color))
  const crumb = new THREE.Color()
  parts.push(coloured(soil, (x, z) => crumb.copy(dark).lerp(light, 0.5 + 0.15 * Math.sin(x * 23.1) * Math.sin(z * 19.7) + (random() - 0.5) * 0.5)))
  const top = SOIL_Y + 0.03
  for (let i = 1; i < w; i++) parts.push(box(LATH.w, LATH.h, inner.h, i - w / 2, top, 0, LATTICE))
  for (let j = 1; j < h; j++) parts.push(box(inner.w, LATH.h, LATH.w, 0, top, j - h / 2, LATTICE))
  const frame = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return frame
}

// The bed laid from its authored pieces: each course's boards and the cap rail stretched along their length to the
// bed's size and overlapping at the corners as the built frame's do, a post inside each corner, a tile of soil to each
// square turned its own way and held inside the boards, and the lattice's laths along the squares' edges.
function authoredFrame(kit: GroundsKit, w: number, h: number) {
  const random = rng(hash(`bed:${w}x${h}`))
  const { t } = BOARD
  const pick = (name: string) => kit(`${name}${Math.floor(random() * 3)}`)
  const parts: THREE.BufferGeometry[] = []
  for (const [course, name] of ['Low', 'High'].entries()) {
    const [along, across] = course ? [w - 2 * t, h] : [w, h - 2 * t]
    for (const side of [-1, 1]) {
      parts.push(stretched(pick(`Board${name}`), along).translate(0, 0, (side * (h - t)) / 2))
      parts.push(stretched(pick(`Board${name}`), across).rotateY(Math.PI / 2).translate((side * (w - t)) / 2, 0, 0))
    }
  }
  const capAt = (size: number) => (size - CAP.w) / 2
  for (const side of [-1, 1]) {
    parts.push(stretched(kit(`Cap${(side + 1) / 2}`), w).translate(0, 0, side * capAt(h)))
    parts.push(stretched(kit(`Cap${(1 - side) / 2}`), h - 2 * CAP.w).rotateY(Math.PI / 2).translate(side * capAt(w), 0, 0))
  }
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) parts.push(kit('Post').clone().translate(sx * (w / 2 - t - POST / 2), 0, sz * (h / 2 - t - POST / 2)))
  const inner = { w: w / 2 - t, h: h / 2 - t }
  for (let i = 0; i < w; i++)
    for (let j = 0; j < h; j++) {
      const soil = pick('Soil').clone().rotateY((Math.floor(random() * 4) * Math.PI) / 2).translate(i + 0.5 - w / 2, 0, j + 0.5 - h / 2)
      const position = soil.getAttribute('position')
      for (let k = 0; k < position.count; k++) {
        position.setX(k, THREE.MathUtils.clamp(position.getX(k), -inner.w, inner.w))
        position.setZ(k, THREE.MathUtils.clamp(position.getZ(k), -inner.h, inner.h))
      }
      parts.push(soil)
    }
  for (let i = 1; i < w; i++) parts.push(stretched(kit('Lath'), 2 * inner.h).rotateY(Math.PI / 2).translate(i - w / 2, 0, 0))
  for (let j = 1; j < h; j++) parts.push(stretched(kit('Lath'), 2 * inner.w).translate(0, 0, j - h / 2))
  const frame = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return frame
}

export const builtFrame = (w: number, h: number) => geo(`vegetable-bed-${w}x${h}`, () => buildFrame(w, h))

// The frame authored once its pieces have loaded, and built in code until then or when they cannot be had.
export function bedFrame(w: number, h: number) {
  const kit = groundsKit('beds')
  return kit ? geo(`vegetable-bed-authored-${w}x${h}`, () => authoredFrame(kit, w, h)) : builtFrame(w, h)
}

// A bed's frame alone, for the preview carried while it is placed or moved.
export function bedGhost({ w, h }: Size) {
  const group = new THREE.Group()
  const frame = new THREE.Mesh(bedFrame(w, h), TINT)
  frame.castShadow = true
  group.add(frame)
  return group
}

const turn = new THREE.Quaternion()
const UP = new THREE.Vector3(0, 1, 0)

// Where one plant of a crop `width` across stands in a bed of `size`, from the bed's centre at soil level: turned, and
// as large as the room it has lets it grow.
function cropAt({ x, z, room, yaw }: CropSpot, width: number, { w, h }: Size, matrix: THREE.Matrix4) {
  const scale = Math.min(Math.max(room * FILL, NARROWEST) / width, LARGEST)
  const edge = room * FILL < NARROWEST ? INSIDE : 0
  const at = new THREE.Vector3(THREE.MathUtils.clamp(x, edge, w - edge) - w / 2, 0, THREE.MathUtils.clamp(z, edge, h - edge) - h / 2)
  return matrix.compose(at, turn.setFromAxisAngle(UP, yaw), new THREE.Vector3(scale, scale, scale))
}

// A crop's parts are keyed by the plain finish material each is drawn in, which carries the atlas a form model's leaves
// are cut out of.
interface Crop {
  parts: Map<THREE.MeshStandardMaterial, THREE.BufferGeometry>
  width: number
}

// How far each vertex attribute holds the simplifier back: colours where leaf meets fruit or flower, and the edges of
// the atlas cut-outs.
const KEEP = { normal: 0.2, color: 1, uv: 1 }

// `source` simplified to about `triangles`, keeping its colours and its leaves' cut-outs.
function simplified(source: THREE.BufferGeometry, triangles: number) {
  const welded = mergeVertices(source, 1e-5)
  const count = welded.attributes.position.count
  const kept = (['normal', 'color', 'uv'] as const).filter((name) => welded.hasAttribute(name))
  const weights = kept.flatMap((name) => Array<number>(welded.getAttribute(name).itemSize).fill(KEEP[name]))
  const attributes = new Float32Array(count * weights.length)
  for (let i = 0, at = 0; i < count; i++)
    for (const name of kept) {
      const attribute = welded.getAttribute(name)
      for (let k = 0; k < attribute.itemSize; k++) attributes[at++] = attribute.getComponent(i, k)
    }
  const [index] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(welded.index?.array ?? []),
    Float32Array.from(welded.attributes.position.array),
    3,
    attributes,
    weights.length,
    weights,
    null,
    Math.min(triangles * 3, welded.index?.count ?? 0),
    1,
    ['ErrorAbsolute'],
  )
  const [remap, unique] = MeshoptSimplifier.compactMesh(index)
  const geometry = new THREE.BufferGeometry()
  for (const name of ['position', ...kept]) {
    const from = welded.getAttribute(name)
    const out = new Float32Array(unique * from.itemSize)
    remap.forEach((to, at) => {
      if (to < unique) for (let k = 0; k < from.itemSize; k++) out[to * from.itemSize + k] = from.getComponent(at, k)
    })
    geometry.setAttribute(name, new THREE.BufferAttribute(out, from.itemSize))
  }
  return geometry.setIndex(new THREE.BufferAttribute(index, 1))
}

// One plant of a crop at a stage, as one geometry per finish and atlas in its own space, simplified to `triangles`.
function buildCrop(plant: PlantInput, stage: Stage, foliage: ReturnType<typeof foliageFor>, triangles: number): Crop {
  const model = buildPlant(plant, stage, foliage)
  model.updateMatrixWorld(true)
  const pieces = new Map<THREE.MeshStandardMaterial, THREE.BufferGeometry[]>()
  let total = 0
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return
    const [material] = [child.material].flat()
    const atlas = material instanceof THREE.MeshStandardMaterial ? material.map : null
    const look = finishMaterial(material.userData.finish ?? 'matte', { atlas })
    const shape = new THREE.BufferGeometry()
    for (const name of ['position', 'normal']) shape.setAttribute(name, child.geometry.getAttribute(name).clone())
    const fill = material instanceof THREE.MeshStandardMaterial && !material.vertexColors ? material.color : null
    const color = child.geometry.getAttribute('color')
    shape.setAttribute('color', fill || !color ? coloured(shape, () => fill ?? WHITE).getAttribute('color') : color.clone())
    if (atlas) shape.setAttribute('uv', child.geometry.getAttribute('uv').clone())
    shape.setIndex(child.geometry.index?.clone() ?? null)
    pieces.set(look, [...(pieces.get(look) ?? []), shape.applyMatrix4(child.matrixWorld)])
    total += (shape.index?.count ?? shape.attributes.position.count) / 3
  })
  const parts = new Map(
    [...pieces].map(([look, list]) => {
      const merged = mergeGeometries(list.map((piece) => (piece.index ? piece : mergeVertices(piece))))
      return [look, simplified(merged, Math.max(8, Math.round((triangles * (merged.index?.count ?? 0)) / 3 / total)))]
    }),
  )
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3())
  letGo(model)
  return { parts, width: Math.max(size.x, size.z, 0.05) }
}

// A power of two, so plantings of a size share their simplified crops.
const shareOf = (plants: number) => 2 ** Math.round(Math.log2(THREE.MathUtils.clamp(BED_TRIANGLES / Math.max(plants, 1), FEWEST, MOST)))

// Every plant of each crop at its spots, merged into one geometry per finish and atlas in the frame of a bed of `size`, at
// soil level.
function sow(sown: { crop: Crop; spots: CropSpot[] }[], size: Size) {
  const lists = new Map<THREE.MeshStandardMaterial, THREE.BufferGeometry[]>()
  const matrix = new THREE.Matrix4()
  for (const { crop, spots } of sown)
    for (const spot of spots) {
      cropAt(spot, crop.width, size, matrix)
      for (const [look, geometry] of crop.parts) lists.set(look, [...(lists.get(look) ?? []), geometry.clone().applyMatrix4(matrix)])
    }
  return new Map(
    [...lists].map(([look, list]) => {
      const merged = mergeGeometries(list)
      list.forEach((geometry) => geometry.dispose())
      return [look, merged] as const
    }),
  )
}

// The leafy crops the Shop pictures its beds sown with, one plant to a square.
const SHOWN: PlantInput[] = ['lettuce', 'kale', 'swiss-chard', 'beetroot'].map((catalogue_key) => ({ catalogue_key, model: null, form: 'bushy_herb' }))
export const showcaseReady = () => Promise.all(SHOWN.map((plant) => plantModelReady(plant, 'growing')))
// What a block's plants are sown from, so no two blocks have the same give in their rows.
const SEED = { crop: 97, column: 13, row: 1 }
const showcases = new Map<string, Map<THREE.MeshStandardMaterial, THREE.BufferGeometry>>()

// The crops of a bed as the Shop pictures it, sown in blocks of one crop each, a quarter of its shorter side a block,
// with the front row of blocks left bare to show the soil and lattice. Made once for each size and kept for the page.
function showcaseCrops(size: Size) {
  const key = `${size.w}x${size.h}`
  let found = showcases.get(key)
  if (!found) {
    const block = Math.max(1, Math.min(size.w, size.h) / 4)
    const blocks: { k: number; spots: CropSpot[] }[] = []
    for (let j = 0; j < size.h / block - 1; j++)
      for (let i = 0; i < size.w / block; i++) {
        const k = (i + 2 * j) % SHOWN.length
        const plant_id = k * SEED.crop + i * SEED.column + j * SEED.row
        blocks.push({ k, spots: cropSpots({ plant_id, x: i * block, y: j * block, w: block, h: block, count: block * block }) })
      }
    const share = shareOf(blocks.reduce((sum, { spots }) => sum + spots.length, 0))
    const crops = SHOWN.map((plant) => buildCrop(plant, 'growing', 'leaf', share))
    found = sow(blocks.map(({ k, spots }) => ({ crop: crops[k], spots })), size)
    for (const { parts } of crops) parts.forEach((geometry) => geometry.dispose())
    found.forEach(keep)
    showcases.set(key, found)
  }
  return found
}

// A bed as the Shop pictures it, its frame sown in blocks of leafy crops, drawn from shared parts.
export function bedShowcase(size: Size) {
  const group = bedGhost(size)
  const crops = new THREE.Group()
  crops.position.y = SOIL_Y
  for (const [look, geometry] of showcaseCrops(size)) crops.add(new THREE.Mesh(geometry, look))
  group.add(crops)
  return group
}

// The trial bed's stake, pushed into the soil at its front left corner, inside the posts.
function trialStake(geometry: THREE.BufferGeometry, { w, h }: Size) {
  const stake = new THREE.Mesh(geometry, TINT)
  stake.position.set(-w / 2 + STAKE_IN, SOIL_Y - 0.02, h / 2 - STAKE_IN)
  stake.rotation.y = 0.35
  stake.scale.setScalar(STAKE_SCALE)
  stake.receiveShadow = true
  shadowChild(stake, outlineOf(geometry))
  stake.name = 'trial-stake'
  return stake
}

type BedCrop = PlantInput & { id: number; stage: Stage; deciduous: boolean; pose?: StressPose | null }

// A trial bed's trials that are up, as plants at the stage the garden's weather has grown them to, posed for today's
// stress if its weather is past their limits. Their ids are kept apart from the garden's plants', which are never negative.
export const trialCrops = (bed: FarmBed): { planting: CropSpotOf; plant: BedCrop }[] =>
  (bed.trial?.plantings ?? []).flatMap(({ id, x, y, w, h, count, stage, stressed, catalogue_key, model, form, look }) =>
    stage === null
      ? []
      : [{ planting: { plant_id: -id, x, y, w, h, count }, plant: { id: -id, stage, deciduous: false, catalogue_key, model, form, look, pose: poseOf(stressed) } }],
  )

// The farm's vegetable beds, each the model of its pot: frame, soil and lattice, and every planting as rows of its crop
// at the stage it was last confirmed. A bed's crops are merged into one mesh per plant finish and atlas, so a bed is a
// handful of draw calls however full. Bodies and crops are kept while the bed, the season and the model files its crops
// are drawn from are unchanged.
export class BedModels {
  private readonly moonlight = { value: 0 }
  // The frame with its soil, open to the snow, and its twin for a bed under its frost cover, which snow never dusts.
  private readonly frames = [false, true].map((sheltered) => {
    const material = Object.assign(TINT.clone(), {
      onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => {
        shader.uniforms.uMoonlight = this.moonlight
        shader.fragmentShader = moonlit(shader.fragmentShader)
      },
      customProgramCacheKey: () => 'bed-moonlit',
    })
    material.userData.sheltered = sheltered
    return material
  })
  private bodies = new Map<number, { key: string; body: THREE.Group }>()
  private crops = new Map<string, Crop>()
  private usedBodies = new Set<number>()
  private usedCrops = new Set<string>()
  private readonly covers = new FrostCovers()
  private warmed = false

  // The model for a planned pot that is a bed's, or null for any other pot.
  model({ pot, mark }: PlannedPot, farm: FarmOut, season: SeasonNow) {
    const bed = bedOfPot(farm, pot.id)
    const decoration = bed && farm.decorations.find(({ id }) => id === bed.decoration_id)
    if (!bed || !decoration) return null
    const group = Object.assign(new THREE.Group(), { name: `bed-${pot.id}` })
    const body = this.body(bed, pot.plants, season)
    body.rotation.y = yawOf(decoration.turns)
    const tunnel = { length: Math.max(bed.w, bed.h), span: Math.min(bed.w, bed.h), across: bed.w > bed.h }
    const covered = (whole: boolean) => (body.userData.frame.material = this.frames[Number(whole)])
    this.covers.place(pot.id, body, pot.sheltered, { ...tunnel, rim: FRAME_H, soil: SOIL_Y, top: body.userData.top }, covered)
    shelterPlant(body.userData.crops, pot.sheltered)
    group.add(body)
    if (mark) {
      const marker = buildMarker(mark, new THREE.Box3().setFromObject(body))
      group.add(marker)
      group.userData.marker = marker
    }
    const { w, h } = turned(bed, decoration.turns)
    const hit = new THREE.Mesh(HIT, HIDDEN)
    hit.scale.set(w, FRAME_H + 0.4, h)
    group.add(hit)
    group.userData.potId = pot.id
    return group
  }

  private body(bed: FarmBed, plants: FarmPlant[], season: SeasonNow) {
    const shown = [...bed.plantings.map((planting) => ({ planting, plant: plants.find(({ id }) => id === planting.plant_id) })), ...trialCrops(bed)].flatMap(
      ({ planting, plant }) => {
        if (!plant) return []
        const foliage = foliageFor(plant, season)
        return [{ planting, plant, foliage, file: plantModelFile(plant, plant.stage, foliage) ?? null }]
      },
    )
    const share = shareOf(shown.reduce((sum, { planting }) => sum + planting.count, 0))
    const key = JSON.stringify([bed.w, bed.h, share, shown, bed.trial !== null])
    this.usedBodies.add(bed.pot_id)
    const kept = this.bodies.get(bed.pot_id)
    if (kept?.key === key) return kept.body
    if (kept) this.free(kept.body)
    const body = new THREE.Group()
    const frame = new THREE.Mesh(bedFrame(bed.w, bed.h), this.frames[0])
    frame.receiveShadow = true
    shadowChild(frame, outlineOf(frame.geometry))
    frame.name = 'bed-frame'
    frame.onBeforeRender = (_renderer, scene) => (this.moonlight.value = moonlightAt(Number(scene.userData.glow ?? 0)))
    body.add(frame)
    body.userData.frame = frame
    const stake = bed.trial && markBody('trial_stake')
    if (stake) body.add(trialStake(stake, bed))
    if (!this.warmed) body.add(this.speck(frame))
    const crops = new THREE.Group()
    crops.position.y = SOIL_Y
    crops.name = 'bed-crops'
    const sown = shown.map(({ planting, plant, foliage }) => ({ crop: this.crop(plant, foliage, share), spots: cropSpots(planting) }))
    for (const [look, geometry] of sow(sown, bed)) {
      const mesh = new THREE.Mesh(geometry, finishMaterial(look.userData.finish, { buried: true, atlas: look.map }))
      mesh.receiveShadow = true
      crops.add(mesh)
    }
    body.add(crops)
    body.userData.crops = crops
    body.userData.top = new THREE.Box3().setFromObject(crops).max.y
    this.bodies.set(bed.pot_id, { key, body })
    return body
  }

  // A speck of the frame in its sheltered finish, drawn once, so the first bed sheltered in snow does not stall a frame
  // compiling that finish.
  private speck(frame: THREE.Mesh) {
    const speck = Object.assign(new THREE.Mesh(frame.geometry, this.frames[1]), { receiveShadow: true, frustumCulled: false })
    speck.scale.setScalar(1e-4)
    speck.onAfterRender = () => {
      this.warmed = true
      speck.removeFromParent()
    }
    return speck
  }

  private crop(plant: BedCrop, foliage: ReturnType<typeof foliageFor>, share: number) {
    const key = JSON.stringify([plant.model, plant.form, plant.look, plant.stage, foliage, share, plantModelFile(plant, plant.stage, foliage), plant.pose])
    this.usedCrops.add(key)
    let crop = this.crops.get(key)
    if (!crop) {
      crop = buildCrop(plant, plant.stage, foliage, share)
      if (plant.pose) pose(crop.parts.values(), plant.pose)
      this.crops.set(key, crop)
    }
    return crop
  }

  private free(body: THREE.Group) {
    body.getObjectByName('bed-crops')?.traverse((child) => {
      if (child instanceof THREE.Mesh) child.geometry.dispose()
    })
  }

  // Frees the beds and crops no build has asked for since the last sweep.
  sweep() {
    for (const [potId, { body }] of this.bodies)
      if (!this.usedBodies.has(potId)) {
        this.free(body)
        this.bodies.delete(potId)
      }
    for (const [key, crop] of this.crops)
      if (!this.usedCrops.has(key)) {
        crop.parts.forEach((geometry) => geometry.dispose())
        this.crops.delete(key)
      }
    this.usedBodies.clear()
    this.usedCrops.clear()
    this.covers.sweep()
  }

  dispose() {
    this.bodies.forEach(({ body }) => this.free(body))
    this.crops.forEach((crop) => crop.parts.forEach((geometry) => geometry.dispose()))
    this.frames.forEach((material) => material.dispose())
    this.covers.dispose()
    this.bodies.clear()
    this.crops.clear()
  }
}
