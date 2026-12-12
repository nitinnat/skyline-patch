import * as THREE from 'three'
import type { FarmOut, Yard } from '../api/types'
import { treeLook, type WorldLook } from '../world/palette'
import { hash, rng } from '../world/plants/kit'
import { buildBedPatch, buildCloche, buildMarker, buildPlant, buildPot, foliageFor, POT_DIMS, setPlantSway, soilHeight } from '../world'
import { plantModelFiles } from '../world/plantModels'
import type { SeasonNow } from '../world/season'
import { keep } from '../world/shared'
import { cottage, type HomeLook } from './cottage'
import { buildingModel, FENCE, gate, type Glow, outlineOf, paint, part, RAILING, TREE } from './farmModels'
import {
  type FarmPlan,
  footprintScale,
  type PlannedBuilding,
  type PlannedPot,
  plantSpots,
  type Rail,
  type Tree,
} from './farmPlan'
import { RIM } from './follow'
import { meadowGround } from './meadow'
import { shadowChild, shadowTwin } from './slim'
import { buildDecal, buildScenery, saleMarker } from './wildLand'

const MARKER_SCALE = 1.25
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

// Painted boards for names: a pale board with dark, bold lettering, and the face lit from within as the evening
// glow rises, so it reads by day and by night.
export function signMaker(boards: THREE.MeshStandardMaterial[]) {
  return (text: string, w: number, h: number) => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = Math.round((512 * h) / w)
    const context = canvas.getContext('2d')
    if (context) {
      context.fillStyle = '#fbf3e1'
      context.fillRect(0, 0, canvas.width, canvas.height)
      let size = Math.round(canvas.height * 0.68)
      context.font = `800 ${size}px system-ui, sans-serif`
      while (context.measureText(text).width > canvas.width * 0.9 && size > 12) {
        size -= 2
        context.font = `800 ${size}px system-ui, sans-serif`
      }
      context.fillStyle = '#2b1d14'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(text, canvas.width / 2, canvas.height * 0.54)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    const board = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.9,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: 0.12,
    })
    boards.push(board)
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), board)
  }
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

// Trees in a few instanced meshes, coloured for the season. The woods off the map are `light`: coarser crowns, which
// read the same from the distance the camera keeps from them, and no shadow, since the sun's shadow camera covers only
// the map.
function forest(land: THREE.Group, planned: Tree[], look: WorldLook, light: boolean) {
  const shadow = !light
  const bark = paint(look.bark)
  const trunks = instanced(TREE.trunk(light), bark, planned.length, shadow)
  trunks.name = `${light ? 'woods' : 'tree'}-trunk`
  planned.forEach(({ x, z, scale: size, turn }, i) => trunks.setMatrixAt(i, placed(x, 0, z, size, turn)))
  land.add(trunks)
  const meshes = [trunks]
  const trees = planned.map((tree) => ({ ...tree, ...treeLook(look.mix, tree, noise(tree.x * 3, tree.z * 7) * 0.35) }))
  const bare = trees.filter((tree) => tree.bare)
  if (bare.length) {
    const limbs = instanced(TREE.bare(), bark, bare.length, shadow)
    limbs.name = `${light ? 'woods' : 'tree'}-limbs`
    bare.forEach(({ x, z, scale: size, turn }, i) => limbs.setMatrixAt(i, placed(x, 0, z, size, turn)))
    land.add(limbs)
    meshes.push(limbs)
  }
  for (const pine of [false, true]) {
    const leafy = trees.filter((tree) => tree.pine === pine && !tree.bare)
    const layers = pine ? TREE.pine(light) : TREE.round(light)
    layers.forEach((layer, k) => {
      const mesh = instanced(layer, new THREE.MeshStandardMaterial({ roughness: 0.85 }), leafy.length, shadow)
      mesh.name = `${light ? 'woods' : 'tree'}-${pine ? 'pine' : 'crown'}-${k}`
      leafy.forEach(({ x, z, scale: size, turn, crown }, i) => {
        mesh.setMatrixAt(i, placed(x, 0, z, size, turn))
        mesh.setColorAt(i, crown(k, shade))
      })
      land.add(mesh)
      if (shadow) land.add(shadowTwin(mesh, outlineOf(layer)))
      meshes.push(mesh)
    })
  }
  return { trees, meshes }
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
  const { width, depth } = plan
  part(land, new THREE.BoxGeometry(width, 1.2, depth), paint(look.earth, 1), width / 2, -0.61, depth / 2)
  part(land, new THREE.BoxGeometry(width - 4, 1.4, depth - 4), paint(look.bedrock, 1), width / 2, -1.8, depth / 2, false)
  const { right, bottom } = plan.world
  const floor = new THREE.PlaneGeometry(right + 2 * RIM, bottom + 2 * RIM).rotateX(-Math.PI / 2)
  part(land, floor, paint(look.grass[0].getHex(), 1), right / 2, -0.03, bottom / 2, false)

  const tile = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const heights = { path: 0.008, soil: 0.012 }
  land.add(meadowGround(width, depth, plan.ground.grass, farm.layout.rows, look))
  const beyond = plan.wilds.flatMap(({ ground }) => ground)
  if (beyond.length) {
    const right = Math.max(...beyond.map(({ x }) => x)) + 1
    const bottom = Math.max(...beyond.map(({ y }) => y)) + 1
    land.add(meadowGround(right, bottom, beyond, farm.layout.rows, look))
  }
  // The walkway round each yard is laid like the paths, so the decking shows the balcony's own size.
  for (const kind of ['path', 'soil'] as const) {
    const tiles = kind === 'path' ? [...plan.ground.path, ...plan.ground.yard] : plan.ground.soil
    const material = new THREE.MeshStandardMaterial({ roughness: 1 })
    const mesh = instanced(tile, material, tiles.length, false)
    mesh.name = `ground-${kind}`
    const [from, to] = look.ground[kind]
    tiles.forEach(({ x, y }, i) => {
      mesh.setMatrixAt(i, placed(x + 0.5, heights[kind], y + 0.5))
      mesh.setColorAt(i, shade.copy(from).lerp(to, noise(x, y)))
    })
    land.add(mesh)
  }
  const balconies = farm.layout.yards.filter(({ kind }) => kind !== 'bed')
  land.add(decking(balconies, look))
  for (const yard of farm.layout.yards.filter(({ kind }) => kind === 'bed')) {
    const edge = paint(0x8f6238)
    const long = new THREE.BoxGeometry(yard.w + 0.12, 0.12, 0.08)
    const short = new THREE.BoxGeometry(0.08, 0.12, yard.h)
    for (const z of [yard.y - 0.03, yard.y + yard.h + 0.03]) part(land, long, edge, yard.x + yard.w / 2, 0.06, z)
    for (const x of [yard.x - 0.03, yard.x + yard.w + 0.03]) part(land, short, edge, x, 0.06, yard.y + yard.h / 2)
  }

  const { trees, meshes } = forest(land, plan.trees, look, false)
  const woods = forest(land, plan.woods, look, true)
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
  const posts = instanced(FENCE.post(), FENCE.material(), fence.posts.length)
  posts.name = 'fence-post'
  fence.posts.forEach(({ x, y }, i) => posts.setMatrixAt(i, placed(x + 0.5, 0.39, y + 0.5)))
  const rails = instanced(FENCE.rail(), FENCE.material(), fence.rails.length * 2)
  rails.name = 'fence'
  fence.rails.forEach(({ x, z, along }, i) =>
    [0.3, 0.58].forEach((y, k) => rails.setMatrixAt(i * 2 + k, placed(x, y, z, 1, turned(along)))),
  )
  const newels = instanced(RAILING.post(), FENCE.material(), railing.posts.length)
  newels.name = 'railing-post'
  railing.posts.forEach(({ x, y }, i) => newels.setMatrixAt(i, placed(x + 0.5, 0.4, y + 0.5)))
  const spans = instanced(RAILING.span(), RAILING.material, railing.rails.length)
  spans.name = 'railing'
  railing.rails.forEach(({ x, z, along }, i) => spans.setMatrixAt(i, placed(x, 0, z, 1, turned(along))))
  const fences = [posts, rails, newels, spans].filter(({ count }) => count)
  land.add(...fences, ...fences.map((mesh) => shadowTwin(mesh, outlineOf(mesh.geometry))))

  for (const { x, z, name, side } of plan.gates) {
    const arch = gate(name, sign, side)
    arch.position.set(x, 0, z)
    land.add(arch)
  }
  const buildings = plan.buildings.map((building) =>
    standBuilding(building.name === 'cottage' ? cottage(building, glow, home) : buildingModel(building, glow, sign), building, farm),
  )
  land.add(...buildings)
  return { land, buildings, boards, trees, wild, forest: [...meshes, ...woods.meshes] }
}

// Keeps each pot's contact shadow on the floor under it, wherever it is lifted or settling to.
export function groundShadows(shadows: THREE.InstancedMesh, pots: THREE.Object3D[]) {
  pots.forEach(({ position, userData: { rest, shadow } }, i) => {
    at.set(position.x, rest + 0.004, position.z)
    shadows.setMatrixAt(i, matrix.compose(at, turnQuaternion.identity(), scale.set(shadow.w, 1, shadow.d)))
  })
  shadows.instanceMatrix.needsUpdate = true
}

// Whether a pot is drawn from the plant model in the file at `url`, so the farm is drawn again once it has loaded.
export const drawnFrom = (pots: PlannedPot[], season: SeasonNow, url: string) =>
  pots.some(({ pot }) => pot.plants.some((plant) => plantModelFiles(plant, plant.stage, foliageFor(plant, season)).includes(url)))

export function potModel({ pot, bed, mark }: PlannedPot, season: SeasonNow) {
  const group = Object.assign(new THREE.Group(), { name: `pot-${pot.id}` })
  const { radius } = POT_DIMS[pot.size]
  const fill = Math.min(POT_FILL, 0.46 / (radius * 1.1))
  const { pot: footprint, plant: grown } = footprintScale(pot)
  const [sx, sy, sz] = footprint.map((share) => share * fill)
  const vessel = bed ? buildBedPatch(pot.size) : buildPot(pot.size, pot.id)
  const across = radius * 2.5
  if (bed) vessel.scale.set((pot.w * 0.96) / across, 1, (pot.h * 0.96) / across)
  else {
    vessel.name = 'vessel'
    vessel.scale.set(sx, sy, sz)
    group.userData.shadow = { w: radius * 3 * sx, d: radius * 3 * sz }
  }
  group.add(vessel)
  const base = bed ? 0.03 : soilHeight(pot.size) * sy
  const spread = bed ? 0.42 : radius * 1.1
  const spots = plantSpots(pot.plants.length)
  const leaves = new THREE.Box3()
  pot.plants.forEach((plant, i) => {
    const model = buildPlant(plant, plant.stage, foliageFor(plant, season))
    model.name = `plant-${plant.catalogue_key}`
    const casters: THREE.Mesh[] = []
    model.traverse((part) => part instanceof THREE.Mesh && part.castShadow && casters.push(part))
    casters.forEach((mesh) => shadowChild(mesh, outlineOf(mesh.geometry)))
    model.scale.setScalar(grown)
    const [dx, dz] = spots[i]
    model.position.set(dx * spread * (bed ? pot.w : sx), base, dz * spread * (bed ? pot.h : sz))
    if (pot.sheltered) setPlantSway(model, false)
    model.userData.plantId = plant.id
    model.userData.stage = plant.stage
    group.add(model)
    leaves.expandByObject(model)
  })
  if (pot.sheltered) {
    const cloche = buildCloche(pot.size)
    const bell = new THREE.Box3().setFromObject(cloche)
    const lip = radius * 1.12
    const rim = bed ? [pot.w * 0.48, pot.h * 0.48] : [lip * sx, lip * sz]
    const core = (low: number, high: number) => Math.max(-low, high) * 0.72
    const reach = leaves.isEmpty() ? [0, 0] : [core(leaves.min.x, leaves.max.x), core(leaves.min.z, leaves.max.z)]
    const top = leaves.isEmpty() ? base + 0.3 : leaves.max.y
    cloche.scale.set(
      Math.max(rim[0], reach[0]) / bell.max.x,
      (top + 0.08) / bell.max.y,
      Math.max(rim[1], reach[1]) / bell.max.z,
    )
    group.add(cloche)
  }
  if (mark) {
    const marker = buildMarker(mark)
    marker.scale.setScalar(MARKER_SCALE)
    marker.position.y = new THREE.Box3().setFromObject(group).max.y + 0.4
    group.add(marker)
    group.userData.marker = marker
  }
  part(group, HIT, HIDDEN, 0, 0.7, 0, false).scale.set(pot.w, 1, pot.h)
  group.userData.potId = pot.id
  return group
}
