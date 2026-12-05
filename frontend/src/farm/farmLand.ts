import * as THREE from 'three'
import type { FarmOut } from '../api/types'
import { treeLook, type WorldLook } from '../world/palette'
import { buildBedPatch, buildCloche, buildMarker, buildPlant, buildPot, foliageFor, POT_DIMS, setPlantSway, soilHeight } from '../world'
import type { SeasonNow } from '../world/season'
import { buildingModel, FENCE, gate, type Glow, paint, part, TREE } from './farmModels'
import { type FarmPlan, footprintScale, type PlannedPot, plantSpots, type Tree } from './farmPlan'
import { RIM } from './follow'
import { meadowGround } from './meadow'
import { buildDecal, buildScenery, saleMarker } from './wildLand'

const MARKER_SCALE = 1.25
const HIT = new THREE.CylinderGeometry(0.45, 0.45, 1.4, 8)
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false })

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
function signMaker(boards: THREE.MeshStandardMaterial[]) {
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

// Trees in a few instanced meshes, coloured for the season. The woods off the map are `light`: coarser crowns, which
// read the same from the distance the camera keeps from them, and no shadow, since the sun's shadow camera covers only
// the map. The trees along the map's outer edge cast none either: it would fall in the woods past them.
function forest(land: THREE.Group, planned: Tree[], look: WorldLook, light: boolean, shadow = !light) {
  const bark = paint(look.bark)
  const trunks = instanced(TREE.trunk(light), bark, planned.length, shadow)
  planned.forEach(({ x, z, scale: size, turn }, i) => trunks.setMatrixAt(i, placed(x, 0, z, size, turn)))
  land.add(trunks)
  const meshes = [trunks]
  const trees = planned.map((tree) => ({ ...tree, ...treeLook(look.mix, tree, noise(tree.x * 3, tree.z * 7) * 0.35) }))
  const bare = trees.filter((tree) => tree.bare)
  if (bare.length) {
    const limbs = instanced(TREE.bare(), bark, bare.length, shadow)
    bare.forEach(({ x, z, scale: size, turn }, i) => limbs.setMatrixAt(i, placed(x, 0, z, size, turn)))
    land.add(limbs)
    meshes.push(limbs)
  }
  for (const pine of [false, true]) {
    const leafy = trees.filter((tree) => tree.pine === pine && !tree.bare)
    const layers = pine ? TREE.pine(light) : TREE.round(light)
    layers.forEach((layer, k) => {
      const mesh = instanced(layer, new THREE.MeshStandardMaterial({ roughness: 0.85 }), leafy.length, shadow)
      leafy.forEach(({ x, z, scale: size, turn, crown }, i) => {
        mesh.setMatrixAt(i, placed(x, 0, z, size, turn))
        mesh.setColorAt(i, crown(k, shade))
      })
      land.add(mesh)
      meshes.push(mesh)
    })
  }
  return { trees, meshes }
}

// The ground, trees, fences, gates and buildings, coloured for the season. Everything built here belongs to this land
// alone, except the shared geometries and paints from farmModels, so disposeOwned(land) frees it whole.
export function buildLand(plan: FarmPlan, farm: FarmOut, glow: Glow, look: WorldLook) {
  const land = new THREE.Group()
  const boards: THREE.MeshStandardMaterial[] = []
  const sign = signMaker(boards)
  const { width, depth } = plan
  part(land, new THREE.BoxGeometry(width, 1.2, depth), paint(look.earth, 1), width / 2, -0.61, depth / 2)
  part(land, new THREE.BoxGeometry(width - 4, 1.4, depth - 4), paint(look.bedrock, 1), width / 2, -1.8, depth / 2, false)
  const { right, bottom } = plan.world
  const floor = new THREE.PlaneGeometry(right + 2 * RIM, bottom + 2 * RIM).rotateX(-Math.PI / 2)
  part(land, floor, paint(look.grass[0].getHex(), 1), right / 2, -0.03, bottom / 2, false)

  const tile = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const flagstone = new THREE.BoxGeometry(0.9, 0.05, 0.9)
  const heights = { path: 0.008, yard: 0.025, soil: 0.012 }
  land.add(meadowGround(width, depth, plan.ground.grass, farm.layout.rows, look))
  const beyond = plan.wilds.flatMap(({ ground }) => ground)
  if (beyond.length) {
    const right = Math.max(...beyond.map(({ x }) => x)) + 1
    const bottom = Math.max(...beyond.map(({ y }) => y)) + 1
    land.add(meadowGround(right, bottom, beyond, farm.layout.rows, look))
  }
  for (const kind of ['path', 'yard', 'soil'] as const) {
    const tiles = plan.ground[kind]
    const material = new THREE.MeshStandardMaterial({ roughness: 1 })
    const mesh = instanced(kind === 'yard' ? flagstone : tile, material, tiles.length, false)
    const [from, to] = look.ground[kind]
    tiles.forEach(({ x, y }, i) => {
      mesh.setMatrixAt(i, placed(x + 0.5, heights[kind], y + 0.5))
      mesh.setColorAt(i, shade.copy(from).lerp(to, noise(x, y)))
    })
    land.add(mesh)
  }
  const grout = instanced(tile, paint(look.grout, 1), plan.ground.yard.length, false)
  plan.ground.yard.forEach(({ x, y }, i) => grout.setMatrixAt(i, placed(x + 0.5, 0.006, y + 0.5)))
  land.add(grout)
  for (const yard of farm.layout.yards.filter(({ kind }) => kind === 'bed')) {
    const edge = paint(0x8f6238)
    const long = new THREE.BoxGeometry(yard.w + 0.12, 0.12, 0.08)
    const short = new THREE.BoxGeometry(0.08, 0.12, yard.h)
    for (const z of [yard.y - 0.03, yard.y + yard.h + 0.03]) part(land, long, edge, yard.x + yard.w / 2, 0.06, z)
    for (const x of [yard.x - 0.03, yard.x + yard.w + 0.03]) part(land, short, edge, x, 0.06, yard.y + yard.h / 2)
  }

  const edge = ({ x, z }: Tree) => x < 1 || z < 1 || x > width - 1 || z > depth - 1
  const inner = forest(land, plan.trees.filter((tree) => !edge(tree)), look, false)
  const outer = forest(land, plan.trees.filter(edge), look, false, false)
  const woods = forest(land, plan.woods, look, true)
  const trees = [...inner.trees, ...outer.trees]
  land.add(buildScenery(plan, look))
  const wild = new Map(
    plan.wilds.map((planned) => {
      const marker = saleMarker(planned, sign)
      const decal = buildDecal(planned, look)
      land.add(marker.group, decal)
      return [planned.land.key, { ...marker, decal }]
    }),
  )

  const posts = instanced(FENCE.post(), FENCE.material(), plan.posts.length)
  plan.posts.forEach(({ x, y }, i) => posts.setMatrixAt(i, placed(x + 0.5, 0.39, y + 0.5)))
  const rails = instanced(FENCE.rail(), FENCE.material(), plan.rails.length * 2)
  plan.rails.forEach(({ x, z, along }, i) =>
    [0.3, 0.58].forEach((y, k) => rails.setMatrixAt(i * 2 + k, placed(x, y, z, 1, along === 'x' ? 0 : Math.PI / 2))),
  )
  land.add(posts, rails)

  for (const { x, z, name, side } of plan.gates) {
    const arch = gate(name, sign, side)
    arch.position.set(x, 0, z)
    land.add(arch)
  }
  const buildings: THREE.Object3D[] = []
  for (const building of plan.buildings) {
    const model = buildingModel(building, glow, sign)
    model.position.set(building.x, 0, building.z)
    const { x, y } = farm.layout[building.name]
    model.userData.tile = { x, y }
    land.add(model)
    buildings.push(model)
  }
  return { land, buildings, boards, trees, wild, forest: [inner, outer, woods].flatMap(({ meshes }) => meshes) }
}

export function potModel({ pot, bed, mark }: PlannedPot, season: SeasonNow) {
  const group = new THREE.Group()
  const { pot: [sx, sy, sz], plant: grown } = footprintScale(pot)
  const vessel = bed ? buildBedPatch(pot.size) : buildPot(pot.size, pot.id)
  const across = POT_DIMS[pot.size].radius * 2.5
  if (bed) vessel.scale.set((pot.w * 0.96) / across, 1, (pot.h * 0.96) / across)
  else vessel.scale.set(sx, sy, sz)
  group.add(vessel)
  const base = bed ? 0.03 : soilHeight(pot.size) * sy
  const spread = bed ? 0.42 : POT_DIMS[pot.size].radius * 1.1
  const spots = plantSpots(pot.plants.length)
  const leaves = new THREE.Box3()
  pot.plants.forEach((plant, i) => {
    const model = buildPlant(plant, plant.stage, foliageFor(plant, season))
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
    const lip = POT_DIMS[pot.size].radius * 1.12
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
