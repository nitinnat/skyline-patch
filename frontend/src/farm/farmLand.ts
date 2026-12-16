import * as THREE from 'three'
import type { FarmOut, FarmPlant, Yard } from '../api/types'
import type { WorldLook } from '../world/palette'
import { hash, rng } from '../world/plants/kit'
import { bellWidth, buildBedPatch, buildCloche, buildMarker, buildPlant, foliageFor, POT_DIMS, shelterPlant, soilHeight } from '../world'
import { modelArrived } from '../world/plantModels'
import type { SeasonNow } from '../world/season'
import { keep } from '../world/shared'
import { authoredBuilding } from './buildingModels'
import { cottage, type HomeLook } from './cottage'
import { buildingModel, FENCE, gate, type Glow, outlineOf, paint, part, RAILING, TINT } from './farmModels'
import { potVessel } from './potModels'
import {
  type FarmPlan,
  footprintScale,
  type PlannedBuilding,
  type PlannedPot,
  plantSpots,
  type Rail,
} from './farmPlan'
import { RIM } from './follow'
import { buildFleece, gatherUnder } from './fleece'
import type { Point } from './grid'
import { signMaker } from './lettering'
import { meadowGround } from './meadow'
import { shadowChild, shadowTwin } from './slim'
import { buildDecal, buildScenery, saleMarker } from './wildLand'
import { plantTrees } from './woods'
import { authoredGate, balconyFloor, yardKit } from './yardModels'

const POT_FILL = 1.22
const HIT = keep(new THREE.CylinderGeometry(0.45, 0.45, 1.4, 8))
const HIDDEN = keep(new THREE.MeshBasicMaterial({ visible: false }))

const matrix = new THREE.Matrix4()
const turnQuaternion = new THREE.Quaternion()
const up = new THREE.Vector3(0, 1, 0)
const at = new THREE.Vector3()
const scale = new THREE.Vector3()
export const placed = (x: number, y: number, z: number, size = 1, turn = 0) =>
  matrix.compose(at.set(x, y, z), turnQuaternion.setFromAxisAngle(up, turn), scale.setScalar(size))

const shade = new THREE.Color()
const noise = (x: number, y: number) => {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return n - Math.floor(n)
}

export function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, count: number, shadow = true) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(count, 1))
  mesh.count = count
  mesh.castShadow = shadow
  mesh.receiveShadow = true
  return mesh
}

const TILE = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2))

// Flat squares of ground `height` up on `tiles`, each its own shade between the pair.
export function groundTiles(name: string, tiles: Point[], height: number, [from, to]: [THREE.Color, THREE.Color], material: THREE.Material) {
  const mesh = instanced(TILE, material, tiles.length, false)
  mesh.name = `ground-${name}`
  tiles.forEach(({ x, y }, i) => {
    mesh.setMatrixAt(i, placed(x + 0.5, height, y + 0.5))
    mesh.setColorAt(i, shade.copy(from).lerp(to, noise(x, y)))
  })
  return mesh
}

const LIP = 0.06

// Decking over each balcony at its real size: warm boards two to a cell, laid in staggered lengths, each a little
// different in colour, over a dark frame that shows in the seams and as a thin edge.
function decking(yards: Yard[], look: WorldLook) {
  const boards: { x: number; z: number; length: number; width: number; tone: number }[] = []
  const box = new THREE.BoxGeometry(1, 1, 1)
  const slab = (x: number, y: number, z: number, length: number, height: number, width: number) =>
    matrix.compose(at.set(x, y, z), turnQuaternion.identity(), scale.set(length, height, width))
  const frame = instanced(box, paint(look.seam, 0.9), yards.length, false)
  yards.forEach((yard, i) => {
    const [left, right, top, depth] = [yard.x - LIP, yard.x + yard.w + LIP, yard.y - LIP, yard.h + 2 * LIP]
    frame.setMatrixAt(i, slab((left + right) / 2, 0.015, top + depth / 2, right - left, 0.03, depth))
    const rows = yard.h * 2
    for (let row = 0; row < rows; row++) {
      const random = rng(hash(`deck:${yard.area_id}:${row}`))
      const z = top + ((row + 0.5) * depth) / rows
      for (let from = left - random() * 2.5; from < right; ) {
        const to = Math.min(right, from + 2.5 + random() * 2)
        const start = Math.max(left, from)
        boards.push({ x: (start + to) / 2, z, length: to - start - 0.03, width: depth / rows - 0.05, tone: random() })
        from = to
      }
    }
  })
  const planks = instanced(box, new THREE.MeshStandardMaterial({ roughness: 0.75 }), boards.length, false)
  const [light, warm] = look.deck
  boards.forEach(({ x, z, length, width, tone }, i) => {
    planks.setMatrixAt(i, slab(x, 0.04, z, length, 0.025, width))
    planks.setColorAt(i, shade.copy(light).lerp(warm, tone))
  })
  planks.name = 'decking'
  return new THREE.Group().add(frame, planks)
}

// The ground, trees, fences, gates and buildings, coloured for the season. Everything built here belongs to this land
// alone, except the shared geometries and paints from farmModels, so disposeOwned(land) frees it whole.
export function standBuilding(model: THREE.Object3D, building: PlannedBuilding, farm: FarmOut) {
  model.name = building.name
  model.position.set(building.x, 0, building.z)
  const { x, y } = farm.layout[building.name]
  model.userData.tile = { x, y }
  return model
}

export function buildLand(plan: FarmPlan, farm: FarmOut, glow: Glow, look: WorldLook, home: HomeLook) {
  const land = Object.assign(new THREE.Group(), { name: 'land' })
  const boards: THREE.MeshStandardMaterial[] = []
  const sign = signMaker(boards)
  const kit = yardKit()
  const { width, depth } = plan
  part(land, new THREE.BoxGeometry(width, 1.2, depth), paint(look.earth, 1), width / 2, -0.61, depth / 2)
  part(land, new THREE.BoxGeometry(width - 4, 1.4, depth - 4), paint(look.bedrock, 1), width / 2, -1.8, depth / 2, false)
  const { right, bottom } = plan.world
  const floor = new THREE.PlaneGeometry(right + 2 * RIM, bottom + 2 * RIM).rotateX(-Math.PI / 2)
  part(land, floor, paint(look.grass[0].getHex(), 1), right / 2, -0.03, bottom / 2, false)

  land.add(meadowGround(width, depth, plan.ground.grass, farm.layout.rows, look))
  const beyond = plan.wilds.flatMap(({ ground }) => ground)
  if (beyond.length) {
    const right = Math.max(...beyond.map(({ x }) => x)) + 1
    const bottom = Math.max(...beyond.map(({ y }) => y)) + 1
    land.add(meadowGround(right, bottom, beyond, farm.layout.rows, look))
  }
  // Without the authored walkway, the one round each yard is laid like the path, so the decking shows the balcony's
  // own size.
  if (!kit) land.add(groundTiles('yard', plan.ground.yard, 0.008, look.ground.path, new THREE.MeshStandardMaterial({ roughness: 1 })))
  land.add(groundTiles('soil', plan.ground.soil, 0.012, look.ground.soil, new THREE.MeshStandardMaterial({ roughness: 1 })))
  const balconies = farm.layout.yards.filter(({ kind }) => kind !== 'bed')
  if (!kit) land.add(decking(balconies, look))
  else if (balconies.length) land.add(balconyFloor(kit, balconies, ({ x, y }) => farm.layout.rows[y]?.[x] === 'p'))
  for (const yard of farm.layout.yards.filter(({ kind }) => kind === 'bed')) {
    const edge = paint(0x8f6238)
    const long = new THREE.BoxGeometry(yard.w + 0.12, 0.12, 0.08)
    const short = new THREE.BoxGeometry(0.08, 0.12, yard.h)
    for (const z of [yard.y - 0.03, yard.y + yard.h + 0.03]) part(land, long, edge, yard.x + yard.w / 2, 0.06, z)
    for (const x of [yard.x - 0.03, yard.x + yard.w + 0.03]) part(land, short, edge, x, 0.06, yard.y + yard.h / 2)
  }

  const { trees, meshes: forest } = plantTrees(land, plan, look)
  land.add(buildScenery(plan, look))
  const wild = new Map(
    plan.wilds.map((planned) => {
      const marker = saleMarker(planned, sign)
      const decal = buildDecal(planned, look)
      land.add(marker.group, decal)
      return [planned.land.key, { ...marker, decal }]
    }),
  )

  // Balconies have a railing on their fence line; bed yards keep the garden fence.
  const railed = ({ x, y }: { x: number; y: number }) =>
    balconies.some((yard) => x >= yard.x - 2 && x <= yard.x + yard.w + 1 && y >= yard.y - 2 && y <= yard.y + yard.h + 1)
  const spanOf = ({ x, z }: Rail) => ({ x: Math.floor(x - 0.5), y: Math.floor(z - 0.5) })
  const turned = (along: Rail['along']) => (along === 'x' ? 0 : Math.PI / 2)
  const railing = { posts: plan.posts.filter(railed), rails: plan.rails.filter((rail) => railed(spanOf(rail))) }
  const fence = {
    posts: plan.posts.filter((post) => !railing.posts.includes(post)),
    rails: plan.rails.filter((rail) => !railing.rails.includes(rail)),
  }
  const garden = kit
    ? { post: kit.fencePost, paint: TINT, foot: 0, rail: kit.fenceRail, heights: [0] }
    : { post: FENCE.post(), paint: FENCE.material(), foot: 0.39, rail: FENCE.rail(), heights: [0.3, 0.58] }
  const posts = instanced(garden.post, garden.paint, fence.posts.length)
  posts.name = 'fence-post'
  fence.posts.forEach(({ x, y }, i) => posts.setMatrixAt(i, placed(x + 0.5, garden.foot, y + 0.5)))
  const rails = instanced(garden.rail, garden.paint, fence.rails.length * garden.heights.length)
  rails.name = 'fence'
  fence.rails.forEach(({ x, z, along }, i) =>
    garden.heights.forEach((y, k) => rails.setMatrixAt(i * garden.heights.length + k, placed(x, y, z, 1, turned(along)))),
  )
  const rail = kit
    ? { post: kit.post, postPaint: TINT, foot: 0, span: kit.span, spanPaint: TINT }
    : { post: RAILING.post(), postPaint: FENCE.material(), foot: 0.4, span: RAILING.span(), spanPaint: RAILING.material }
  const newels = instanced(rail.post, rail.postPaint, railing.posts.length)
  newels.name = 'railing-post'
  railing.posts.forEach(({ x, y }, i) => newels.setMatrixAt(i, placed(x + 0.5, rail.foot, y + 0.5)))
  const spans = instanced(rail.span, rail.spanPaint, railing.rails.length)
  spans.name = 'railing'
  railing.rails.forEach(({ x, z, along }, i) => spans.setMatrixAt(i, placed(x, 0, z, 1, turned(along))))
  const fences = [posts, rails, newels, spans].filter(({ count }) => count)
  land.add(...fences, ...fences.map((mesh) => shadowTwin(mesh, outlineOf(mesh.geometry))))

  for (const { x, z, name, side } of plan.gates) {
    const arch = kit ? authoredGate(kit, name, sign, side) : gate(name, sign, side)
    arch.position.set(x, 0, z)
    land.add(arch)
  }
  const buildings = plan.buildings.map((building) =>
    standBuilding(
      building.name === 'cottage' ? cottage(building, glow, home) : (authoredBuilding(building.name, glow, sign) ?? buildingModel(building, glow, sign)),
      building,
      farm,
    ),
  )
  land.add(...buildings)
  return { land, buildings, boards, trees, wild, forest }
}

// Keeps each pot's contact shadow on the floor under it, wherever it is lifted or settling to.
export function groundShadows(shadows: THREE.InstancedMesh, pots: THREE.Object3D[]) {
  pots.forEach(({ position, userData: { rest, shadow } }, i) => {
    at.set(position.x, rest + 0.004, position.z)
    shadows.setMatrixAt(i, matrix.compose(at, turnQuaternion.identity(), scale.set(shadow.w, 1, shadow.d)))
  })
  shadows.instanceMatrix.needsUpdate = true
}

// Whether the plant model file at `url`, now settled, gave a plant in one of the pots its model, so they are drawn again.
export const drawnFrom = (pots: Pick<PlannedPot, 'pot'>[], season: SeasonNow, url: string) =>
  pots.some(({ pot }) => pot.plants.some((plant) => modelArrived(plant, plant.stage, foliageFor(plant, season), url)))

// A lone trailing vine in a long pot has its runners trained along it: until a model lays them that way, it stands in as
// a cutting for each square of the pot's length, each turned its own way. Every other plant is drawn once, as it is.
// `reach` is how far from the middle the soil runs, in the plant's own scale.
function planted(plant: FarmPlant, season: SeasonNow, { w, h }: { w: number; h: number }, lone: boolean, reach: number) {
  const foliage = foliageFor(plant, season)
  const count = lone && plant.form === 'trailing_vine' ? Math.round(Math.max(w, h) / Math.min(w, h)) : 1
  if (count < 2) return buildPlant(plant, plant.stage, foliage)
  const row = new THREE.Group()
  for (let k = 0; k < count; k++) {
    const copy = buildPlant(plant, plant.stage, foliage)
    const along = ((2 * k + 1) / count - 1) * reach
    copy.position.set(w > h ? along : 0, 0, w > h ? 0 : along)
    copy.rotation.y = k * 2.4
    row.add(copy)
  }
  return row
}

function eachPoint(root: THREE.Object3D, visit: (point: THREE.Vector3) => void) {
  const point = new THREE.Vector3()
  root.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return
    const position = mesh.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) visit(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld))
  })
}

// The half widths of the ellipse, in the proportions of `vessel`'s box, that holds every point of it: a trough's corners
// stand outside the ellipse through its sides.
function holding(vessel: THREE.Object3D) {
  const { max } = new THREE.Box3().setFromObject(vessel)
  let reach = 0
  eachPoint(vessel, ({ x, z }) => (reach = Math.max(reach, Math.hypot(x / max.x, z / max.z))))
  return [max.x * reach, max.z * reach]
}

const RISES = [0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9]
const FACETED = 0.96
const CLEAR = 0.015
const EDGE = 0.02
const FLEECE_ROOM = 0.04

// The bell, at least `rim` wide and in its proportions, that holds every point of `plants` under its glass, `top` being
// the highest of them: of the heights that do, the one that takes the least glass.
function bellOver(rim: number[], plants: THREE.Object3D[], top: number) {
  const points: number[][] = []
  for (const plant of plants) eachPoint(plant, ({ x, y, z }) => points.push([Math.hypot(x / rim[0], z / rim[1]), y]))
  const fits = RISES.map((rise) => {
    const high = top / rise
    const grow = points.reduce((most, [out, y]) => Math.max(most, out / (bellWidth(y / high) * FACETED)), 1)
    return { across: [rim[0] * grow, rim[1] * grow] as [number, number], high }
  })
  return fits.reduce((best, fit) => (fit.across[0] * fit.high < best.across[0] * best.high ? fit : best))
}

export function potModel({ pot, bed, mark }: PlannedPot, season: SeasonNow) {
  const group = Object.assign(new THREE.Group(), { name: `pot-${pot.id}` })
  const { radius } = POT_DIMS[pot.size]
  const fill = Math.min(POT_FILL, 0.46 / (radius * 1.1))
  const { pot: footprint, plant: grown } = footprintScale(pot)
  const [sx, sy, sz] = footprint.map((share) => share * fill)
  const vessel = bed ? buildBedPatch(pot.size, pot.sheltered) : potVessel(pot.size, pot.id, pot.sheltered, [sx, sy, sz])
  const across = radius * 2.5
  if (bed) vessel.scale.set((pot.w * 0.96) / across, 1, (pot.h * 0.96) / across)
  else {
    vessel.name = 'vessel'
    group.userData.shadow = { w: radius * 3 * sx, d: radius * 3 * sz }
  }
  group.add(vessel)
  const base = bed ? 0.03 : soilHeight(pot.size) * sy
  const spread = bed ? 0.42 : radius * 1.1
  const spots = plantSpots(pot.plants.length)
  const leaves = new THREE.Box3()
  const reach = (spread * (bed ? Math.max(pot.w, pot.h) : Math.max(sx, sz))) / grown
  const plants = pot.plants.map((plant, i) => {
    const model = planted(plant, season, pot, pot.plants.length === 1, reach)
    model.name = `plant-${plant.catalogue_key}`
    const casters: THREE.Mesh[] = []
    model.traverse((part) => part instanceof THREE.Mesh && part.castShadow && casters.push(part))
    casters.forEach((mesh) => shadowChild(mesh, outlineOf(mesh.geometry)))
    model.scale.setScalar(grown)
    const [dx, dz] = spots[i]
    model.position.set(dx * spread * (bed ? pot.w : sx), base, dz * spread * (bed ? pot.h : sz))
    if (pot.sheltered) shelterPlant(model, true)
    model.userData.plantId = plant.id
    model.userData.stage = plant.stage
    group.add(model)
    leaves.expandByObject(model)
    return model
  })
  if (pot.sheltered) {
    const inside = [pot.w / 2 - EDGE, pot.h / 2 - EDGE]
    const top = leaves.isEmpty() ? base + 0.3 : leaves.max.y
    const bell = bed ? null : bellOver(holding(vessel).map((half) => half + CLEAR), plants, top)
    if (bell && bell.across.every((half, i) => half <= inside[i])) group.add(buildCloche(pot.size, bell.across, bell.high))
    else {
      const { max } = new THREE.Box3().setFromObject(vessel)
      const fleece = { tie: bed ? inside : [max.x * 1.04, max.z * 1.04], round: pot.w === pot.h, tieAt: max.y - 0.03, half: inside, top: top + FLEECE_ROOM }
      gatherUnder(fleece, plants)
      group.add(buildFleece(fleece))
    }
  }
  if (mark) {
    const whole = new THREE.Box3().setFromObject(group)
    const marker = buildMarker(mark, leaves.isEmpty() ? whole : leaves, whole.max.y)
    group.add(marker)
    group.userData.marker = marker
  }
  part(group, HIT, HIDDEN, 0, 0.7, 0, false).scale.set(pot.w, 1, pot.h)
  group.userData.potId = pot.id
  return group
}
