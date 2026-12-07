import { MeshoptSimplifier } from 'meshoptimizer'
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FarmBed, FarmOut, FarmPlant } from '../api/types'
import { geo, TINT } from '../farm/farmModels'
import type { PlannedPot } from '../farm/farmPlan'
import { type Size, turned, yawOf } from '../farm/turns'
import { buildMarker, buildPlant, foliageFor } from '../world'
import { finishMaterial, type Finish, hash, rng } from '../world/plants/kit'
import type { SeasonNow } from '../world/season'
import { bedOfPot, cropSpots } from './layout'

await MeshoptSimplifier.ready

export const FRAME_H = 0.3
const BOARD = 0.09
export const SOIL_Y = FRAME_H - 0.05
const LATH = { w: 0.035, h: 0.022 }
// Each plant fills this share of the room it has, so neighbours just touch, and grows no larger than this.
const FILL = 1.05
const LARGEST = 1.7
// The triangles every crop in one bed may share; each plant is simplified to its share, within these bounds.
export const BED_TRIANGLES = 60_000
const FEWEST = 48
const MOST = 1536
const MARKER_SCALE = 1.25
const HIT = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false })

const CEDAR = [0xa5744a, 0x9b6b43, 0xab7a50]
const POST = 0x7a5233
const SOIL = [0x4b3324, 0x5d412d]
const LATTICE = 0xd8c39a
const WHITE = new THREE.Color(0xffffff)

function coloured(geometry: THREE.BufferGeometry, colorAt: (x: number, z: number) => THREE.Color) {
  geometry.deleteAttribute('uv')
  const position = geometry.attributes.position
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) colorAt(position.getX(i), position.getZ(i)).toArray(colors, i * 3)
  return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, color: number) {
  const fixed = new THREE.Color(color)
  return coloured(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), () => fixed)
}

// Cedar boards round a bed of dark, crumbly soil, with the light wooden lattice of square-foot gardening over it, one
// square to a foot: centred on the bed, its foot at y 0.
function buildFrame(w: number, h: number) {
  const random = rng(hash(`bed:${w}x${h}`))
  const board = () => CEDAR[Math.floor(random() * CEDAR.length)]
  const parts = [
    box(w, FRAME_H, BOARD, 0, 0, -h / 2 + BOARD / 2, board()),
    box(w, FRAME_H, BOARD, 0, 0, h / 2 - BOARD / 2, board()),
    box(BOARD, FRAME_H, h - 2 * BOARD, -w / 2 + BOARD / 2, 0, 0, board()),
    box(BOARD, FRAME_H, h - 2 * BOARD, w / 2 - BOARD / 2, 0, 0, board()),
    ...[-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) => box(0.13, FRAME_H + 0.05, 0.13, (sx * (w - 0.13)) / 2, 0, (sz * (h - 0.13)) / 2, POST)),
    ),
  ]
  const inner = { w: w - 2 * BOARD, h: h - 2 * BOARD }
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
  parts.push(coloured(soil, (x, z) => crumb.copy(dark).lerp(light, 0.5 + 0.5 * Math.sin(x * 23.1) * Math.sin(z * 19.7))))
  const top = SOIL_Y + 0.03
  for (let i = 1; i < w; i++) parts.push(box(LATH.w, LATH.h, inner.h, i - w / 2, top, 0, LATTICE))
  for (let j = 1; j < h; j++) parts.push(box(inner.w, LATH.h, LATH.w, 0, top, j - h / 2, LATTICE))
  return mergeGeometries(parts)
}

// The shop's bed sizes as the farm lays them out, for pictures drawn from a key alone.
const BOUGHT: Record<string, Size> = {
  veg_bed_4x4: { w: 4, h: 4 },
  veg_bed_4x8: { w: 8, h: 4 },
  veg_bed_8x8: { w: 8, h: 8 },
  veg_plot_16x16: { w: 16, h: 16 },
}
export const boughtBed = (key: string): Size | undefined => BOUGHT[key]

export const bedFrame = (w: number, h: number) => geo(`vegetable-bed-${w}x${h}`, () => buildFrame(w, h))

// A bed's frame alone, for the preview carried while it is placed or moved.
export function bedGhost({ w, h }: Size) {
  const group = new THREE.Group()
  const frame = new THREE.Mesh(bedFrame(w, h), TINT)
  frame.castShadow = true
  group.add(frame)
  return group
}

interface Crop {
  parts: Map<Finish, THREE.BufferGeometry>
  width: number
}

// `source` simplified to about `triangles`, keeping its colours where leaf meets fruit or flower.
function simplified(source: THREE.BufferGeometry, triangles: number) {
  const welded = mergeVertices(source, 1e-5)
  const count = welded.attributes.position.count
  const attributes = new Float32Array(count * 6)
  for (let i = 0; i < count; i++) {
    attributes.set([welded.attributes.normal.getX(i), welded.attributes.normal.getY(i), welded.attributes.normal.getZ(i)], i * 6)
    attributes.set([welded.attributes.color.getX(i), welded.attributes.color.getY(i), welded.attributes.color.getZ(i)], i * 6 + 3)
  }
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(welded.index?.array ?? []),
    Float32Array.from(welded.attributes.position.array),
    3,
    attributes,
    6,
    [0.2, 0.2, 0.2, 1, 1, 1],
    null,
    Math.min(triangles * 3, welded.index?.count ?? 0),
    1,
    ['ErrorAbsolute'],
  )
  const [remap, unique] = MeshoptSimplifier.compactMesh(kept)
  const geometry = new THREE.BufferGeometry()
  for (const name of ['position', 'normal', 'color']) {
    const from = welded.getAttribute(name)
    const out = new Float32Array(unique * 3)
    remap.forEach((to, index) => {
      if (to < unique) out.set([from.getX(index), from.getY(index), from.getZ(index)], to * 3)
    })
    geometry.setAttribute(name, new THREE.BufferAttribute(out, 3))
  }
  return geometry.setIndex(new THREE.BufferAttribute(kept, 1))
}

// One plant of a crop at a stage, as one geometry per finish in its own space, simplified to `triangles`.
function buildCrop(plant: FarmPlant, foliage: ReturnType<typeof foliageFor>, triangles: number): Crop {
  const model = buildPlant(plant, plant.stage, foliage)
  model.updateMatrixWorld(true)
  const pieces = new Map<Finish, THREE.BufferGeometry[]>()
  let total = 0
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return
    const [material] = [child.material].flat()
    const finish: Finish = material.userData.finish ?? 'matte'
    const shape = new THREE.BufferGeometry()
    for (const name of ['position', 'normal']) shape.setAttribute(name, child.geometry.getAttribute(name).clone())
    const fill = material instanceof THREE.MeshStandardMaterial && !material.vertexColors ? material.color : null
    const color = child.geometry.getAttribute('color')
    shape.setAttribute('color', fill || !color ? coloured(shape, () => fill ?? WHITE).getAttribute('color') : color.clone())
    shape.setIndex(child.geometry.index?.clone() ?? null)
    pieces.set(finish, [...(pieces.get(finish) ?? []), shape.applyMatrix4(child.matrixWorld)])
    total += (shape.index?.count ?? shape.attributes.position.count) / 3
  })
  const parts = new Map(
    [...pieces].map(([finish, list]) => {
      const merged = mergeGeometries(list.map((piece) => (piece.index ? piece : mergeVertices(piece))))
      return [finish, simplified(merged, Math.max(8, Math.round((triangles * (merged.index?.count ?? 0)) / 3 / total)))]
    }),
  )
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3())
  return { parts, width: Math.max(size.x, size.z, 0.05) }
}

// A power of two, so plantings of a size share their simplified crops.
const shareOf = (plants: number) => 2 ** Math.round(Math.log2(THREE.MathUtils.clamp(BED_TRIANGLES / Math.max(plants, 1), FEWEST, MOST)))

// The farm's vegetable beds, each the model of its pot: frame, soil and lattice, and every planting as rows of its crop
// at the stage it was last confirmed. A bed's crops are merged into one mesh per plant finish, so a bed is a handful of
// draw calls however full. Bodies and crops are kept while the bed and season are unchanged.
export class BedModels {
  private bodies = new Map<number, { key: string; body: THREE.Group }>()
  private crops = new Map<string, Crop>()
  private usedBodies = new Set<number>()
  private usedCrops = new Set<string>()

  // The model for a planned pot that is a bed's, or null for any other pot.
  model({ pot, mark }: PlannedPot, farm: FarmOut, season: SeasonNow) {
    const bed = bedOfPot(farm, pot.id)
    const decoration = bed && farm.decorations.find(({ id }) => id === bed.decoration_id)
    if (!bed || !decoration) return null
    const group = Object.assign(new THREE.Group(), { name: `bed-${pot.id}` })
    const body = this.body(bed, pot.plants, season)
    body.rotation.y = yawOf(decoration.turns)
    group.add(body)
    if (mark) {
      const marker = buildMarker(mark)
      marker.scale.setScalar(MARKER_SCALE)
      marker.position.y = new THREE.Box3().setFromObject(body).max.y + 0.4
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
    const shown = bed.plantings.flatMap((planting) => {
      const plant = plants.find(({ id }) => id === planting.plant_id)
      return plant ? [{ planting, plant, foliage: foliageFor(plant, season) }] : []
    })
    const share = shareOf(shown.reduce((sum, { planting }) => sum + planting.count, 0))
    const key = JSON.stringify([bed.w, bed.h, share, shown.map(({ planting, plant, foliage }) => [planting, plant, foliage])])
    this.usedBodies.add(bed.pot_id)
    const kept = this.bodies.get(bed.pot_id)
    if (kept?.key === key) return kept.body
    if (kept) this.free(kept.body)
    const body = new THREE.Group()
    const frame = new THREE.Mesh(bedFrame(bed.w, bed.h), TINT)
    frame.castShadow = frame.receiveShadow = true
    frame.name = 'bed-frame'
    body.add(frame)
    const lists = new Map<Finish, THREE.BufferGeometry[]>()
    const matrix = new THREE.Matrix4()
    const turn = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    for (const { planting, plant, foliage } of shown) {
      const crop = this.crop(plant, foliage, share)
      for (const { x, z, room, yaw } of cropSpots(planting)) {
        const scale = Math.min((room * FILL) / crop.width, LARGEST)
        matrix.compose(new THREE.Vector3(x - bed.w / 2, 0, z - bed.h / 2), turn.setFromAxisAngle(up, yaw), new THREE.Vector3(scale, scale, scale))
        for (const [finish, geometry] of crop.parts) lists.set(finish, [...(lists.get(finish) ?? []), geometry.clone().applyMatrix4(matrix)])
      }
    }
    const crops = new THREE.Group()
    crops.position.y = SOIL_Y
    crops.name = 'bed-crops'
    for (const [finish, list] of lists) {
      const mesh = new THREE.Mesh(mergeGeometries(list), finishMaterial(finish))
      list.forEach((geometry) => geometry.dispose())
      mesh.receiveShadow = true
      crops.add(mesh)
    }
    body.add(crops)
    this.bodies.set(bed.pot_id, { key, body })
    return body
  }

  private crop(plant: FarmPlant, foliage: ReturnType<typeof foliageFor>, share: number) {
    const key = JSON.stringify([plant.model, plant.form, plant.look, plant.stage, foliage, share])
    this.usedCrops.add(key)
    let crop = this.crops.get(key)
    if (!crop) {
      crop = buildCrop(plant, foliage, share)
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
  }

  dispose() {
    this.bodies.forEach(({ body }) => this.free(body))
    this.crops.forEach((crop) => crop.parts.forEach((geometry) => geometry.dispose()))
    this.bodies.clear()
    this.crops.clear()
  }
}
