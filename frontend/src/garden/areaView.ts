import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  buildBedPatch,
  buildCloche,
  buildMarker,
  buildPlant,
  buildPot,
  createStage,
  NoWebGL,
  POT_DIMS,
  soilHeight,
  type Stage,
} from '../world'
import { sunPhase } from '../world/sun'
import {
  type Cell,
  cellAt,
  cornersOf,
  facingYaw,
  fits,
  type Footprint,
  footprintCentre,
  footprintOf,
  fitCamera,
  FENCE_BACK,
  FOV,
  framePoints,
  floorHeight,
  MARKER_SCALE,
  plantScale,
  plantSpots,
  type Point,
  potScale,
  potUnder,
  RAIL_HEIGHT,
  type Rect,
  rectFrom,
  type SceneArea,
  type ScenePot,
  skyFor,
  snapMove,
  type Spring,
  springStep,
  VIEW_ANGLE,
  WALL_HEIGHT,
} from './sceneModel'

export interface Target {
  potId: number
  left: number
  top: number
  width: number
  height: number
  layer: number
}

const STOREY = 10

export function screenRect(box: THREE.Box3, camera: THREE.Camera, width: number, height: number): Rect {
  const corner = new THREE.Vector3()
  const rect = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (let k = 0; k < 8; k++) {
    corner.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(camera)
    const x = ((corner.x + 1) / 2) * width
    const y = ((1 - corner.y) / 2) * height
    rect.left = Math.min(rect.left, x)
    rect.right = Math.max(rect.right, x)
    rect.top = Math.min(rect.top, y)
    rect.bottom = Math.max(rect.bottom, y)
  }
  return rect
}

function makeKit() {
  const made: { dispose(): void }[] = []
  const keep = <T extends { dispose(): void }>(thing: T) => {
    made.push(thing)
    return thing
  }
  const paint = (color: number, roughness = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) =>
    keep(new THREE.MeshStandardMaterial({ color, roughness, ...extra }))
  const solid = (geometry: THREE.BufferGeometry, material: THREE.Material, cast = true) => {
    const mesh = new THREE.Mesh(keep(geometry), material)
    mesh.castShadow = cast
    mesh.receiveShadow = true
    return mesh
  }
  const many = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    places: THREE.Matrix4[],
    colors?: THREE.Color[],
  ) => {
    const mesh = keep(new THREE.InstancedMesh(keep(geometry), material, Math.max(places.length, 1)))
    mesh.count = places.length
    places.forEach((place, i) => mesh.setMatrixAt(i, place))
    colors?.forEach((color, i) => mesh.setColorAt(i, color))
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }
  return { keep, paint, solid, many, dispose: () => made.splice(0).forEach((thing) => thing.dispose()) }
}

type Kit = ReturnType<typeof makeKit>

const at = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz))

const noise = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

function balcony(kit: Kit, width: number, depth: number) {
  const group = new THREE.Group()
  const tiles: THREE.Matrix4[] = []
  const tones: THREE.Color[] = []
  for (let y = 0; y < depth; y++)
    for (let x = 0; x < width; x++) {
      tiles.push(at(x + 0.5 - width / 2, -0.03, y + 0.5 - depth / 2))
      tones.push(new THREE.Color((x + y) % 2 ? 0xf1dfc3 : 0xe6cfae).offsetHSL(0, 0, (noise(x, y) - 0.5) * 0.04))
    }
  group.add(kit.many(new THREE.BoxGeometry(0.965, 0.06, 0.965), kit.paint(0xffffff, 0.75), tiles, tones))
  const base = kit.paint(0xcdb593, 0.9)
  const slab = kit.solid(new THREE.BoxGeometry(width + 0.3, 0.55, depth + 0.3), base, false)
  slab.position.set(0, -0.335, 0.15)
  const lip = kit.solid(new THREE.BoxGeometry(width + 0.3, 0.12, 0.16), base)
  lip.position.set(0, 0.0, depth / 2 + 0.22)
  group.add(slab, lip)

  const metal = kit.paint(0x3a3f45, 0.45, { metalness: 0.35 })
  const side = width / 2 + 0.08
  for (const x of [-side, side]) {
    const length = depth + 0.3
    const along = (k: number, count: number) => at(x, RAIL_HEIGHT / 2, -depth / 2 + (length * k) / count)
    const postCount = Math.max(1, Math.ceil(length / 2.5))
    const barCount = Math.round(length / 0.4)
    const posts = Array.from({ length: postCount + 1 }, (_, k) => along(k, postCount))
    const bars = Array.from({ length: barCount - 1 }, (_, k) => along(k + 1, barCount))
    group.add(kit.many(new THREE.BoxGeometry(0.09, RAIL_HEIGHT, 0.09), metal, posts))
    group.add(kit.many(new THREE.CylinderGeometry(0.018, 0.018, RAIL_HEIGHT, 6), metal, bars))
    for (const [y, thick] of [
      [RAIL_HEIGHT, 0.08],
      [0.2, 0.05],
    ]) {
      const rail = kit.solid(new THREE.BoxGeometry(thick, thick, length + 0.05), metal)
      rail.position.set(x, y, -depth / 2 + length / 2)
      group.add(rail)
    }
  }

  const back = -depth / 2
  const span = width + 44
  const top = WALL_HEIGHT - 0.6
  const bottom = -STOREY * 2.2
  const facade = new THREE.PlaneGeometry(span, top - bottom, 1, 12)
  const tint = new THREE.Color()
  const colours: number[] = []
  const position = facade.attributes.position
  for (let i = 0; i < position.count; i++) {
    const height = position.getY(i) + (top - bottom) / 2 + bottom
    const low = Math.min(1, Math.max(0, -height / (STOREY * 2)))
    tint.set(0xecdcbd).lerp(new THREE.Color(0xd9cab0), low)
    colours.push(tint.r, tint.g, tint.b)
  }
  facade.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  const wall = kit.solid(facade, kit.paint(0xffffff, 0.95, { vertexColors: true }), false)
  wall.position.set(0, (top + bottom) / 2, back)
  const trim = kit.paint(0xf4e8d2, 0.8)
  const coping = kit.solid(new THREE.BoxGeometry(span, 0.32, 0.95), kit.paint(0xc4553b, 0.7))
  coping.position.set(0, WALL_HEIGHT - 0.44, back + 0.3)
  const band = kit.solid(new THREE.BoxGeometry(span, 0.12, 0.1), trim, false)
  band.position.set(0, WALL_HEIGHT - 0.85, back + 0.05)
  group.add(wall, coping, band)
  for (const level of [0, -STOREY]) {
    const floorBand = kit.solid(new THREE.BoxGeometry(span, 0.5, 0.14), kit.paint(0xd8c4a3, 0.9), false)
    floorBand.position.set(0, level - 0.36, back + 0.07)
    group.add(floorBand)
  }

  const frameWood = kit.paint(0x5b3b28, 0.6)
  const glass = kit.paint(0xb9d3df, 0.12, { metalness: 0.15, envMapIntensity: 1.6 })
  const opening = (x: number, y: number, w: number, h: number, sill: boolean) => {
    const frame = kit.solid(new THREE.BoxGeometry(w + 0.24, h + 0.24, 0.1), frameWood, false)
    frame.position.set(x, y, back + 0.02)
    const pane = kit.solid(new THREE.BoxGeometry(w, h, 0.12), glass, false)
    pane.position.set(x, y, back + 0.03)
    const bar = kit.solid(new THREE.BoxGeometry(0.07, h, 0.14), frameWood, false)
    bar.position.set(x, y, back + 0.04)
    group.add(frame, pane, bar)
    if (!sill) return
    const ledge = kit.solid(new THREE.BoxGeometry(w + 0.5, 0.1, 0.32), trim)
    ledge.position.set(x, y - h / 2 - 0.17, back + 0.12)
    group.add(ledge)
  }
  const doorWidth = Math.min(2.6, width * 0.35)
  const doorX = width >= 6 ? -width / 4 : 0
  opening(doorX, 3.3, doorWidth, 6.6, false)
  if (width >= 6) opening(width / 4, 4.3, Math.min(3, width * 0.3), 2.6, true)
  for (const x of [-1, 1].map((side) => side * (width / 2 + 3.6))) {
    opening(x, 4.3, 2.8, 3, true)
    opening(x, 4.3 - STOREY, 2.8, 3, true)
  }
  for (const x of width >= 6 ? [-width / 4, width / 4] : [0]) opening(x, 4.3 - STOREY, 2.8, 3, true)
  return group
}

function picket() {
  const board = new THREE.BoxGeometry(0.26, 2, 0.06).translate(0, 1, 0)
  const tip = new THREE.ConeGeometry(0.185, 0.22, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.33).translate(0, 2.11, 0)
  const merged = mergeGeometries([board.toNonIndexed(), tip.toNonIndexed()])
  board.dispose()
  tip.dispose()
  merged.computeVertexNormals()
  return merged
}

function bed(kit: Kit, width: number, depth: number) {
  const group = new THREE.Group()
  const reach = Math.max(width, depth) / 2 + 70
  const grassGeometry = new THREE.CircleGeometry(reach, 48, 0, Math.PI * 2).rotateX(-Math.PI / 2)
  const tint = new THREE.Color()
  const grassColors: number[] = []
  const position = grassGeometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)]
    tint.set(0x7fb05a).offsetHSL((noise(x, z) - 0.5) * 0.03, 0, (noise(z, x) - 0.5) * 0.08)
    grassColors.push(tint.r, tint.g, tint.b)
  }
  grassGeometry.setAttribute('color', new THREE.Float32BufferAttribute(grassColors, 3))
  group.add(kit.solid(grassGeometry, kit.paint(0xffffff, 1, { vertexColors: true }), false))

  const top = floorHeight('bed')
  const soilGeometry = new THREE.PlaneGeometry(width, depth, width * 4, depth * 4).rotateX(-Math.PI / 2)
  const soilPosition = soilGeometry.attributes.position
  const soilColors: number[] = []
  for (let i = 0; i < soilPosition.count; i++) {
    const x = soilPosition.getX(i)
    const z = soilPosition.getZ(i)
    const edge = Math.min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z))
    soilPosition.setY(i, edge < 0.05 ? -0.02 : (noise(x * 3, z * 3) - 0.5) * 0.05)
    const cell = (Math.floor(x + width / 2) + Math.floor(z + depth / 2)) % 2
    tint.set(cell ? 0x5c412d : 0x543a28).offsetHSL(0, 0, (noise(z * 5, x * 5) - 0.5) * 0.04)
    soilColors.push(tint.r, tint.g, tint.b)
  }
  soilGeometry.setAttribute('color', new THREE.Float32BufferAttribute(soilColors, 3))
  soilGeometry.computeVertexNormals()
  const soil = kit.solid(soilGeometry, kit.paint(0xffffff, 1, { vertexColors: true, flatShading: true }), false)
  soil.position.y = top
  const fill = kit.solid(new THREE.BoxGeometry(width, top, depth), kit.paint(0x4a3324, 1), false)
  fill.position.y = top / 2 - 0.01
  group.add(soil, fill)

  const plank = kit.paint(0x9c6b42, 0.75)
  const post = kit.paint(0x7a5030, 0.8)
  const board = 0.14
  const borderHeight = top + 0.14
  for (const [x, z, long, across] of [
    [0, -depth / 2 - board / 2, width + board * 2, board],
    [0, depth / 2 + board / 2, width + board * 2, board],
    [-width / 2 - board / 2, 0, board, depth],
    [width / 2 + board / 2, 0, board, depth],
  ]) {
    const side = kit.solid(new THREE.BoxGeometry(long, borderHeight, across), plank)
    side.position.set(x, borderHeight / 2, z)
    group.add(side)
  }
  const corners = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) => at(sx * (width / 2 + board / 2), (borderHeight + 0.08) / 2, sz * (depth / 2 + board / 2))),
  )
  group.add(kit.many(new THREE.BoxGeometry(0.22, borderHeight + 0.08, 0.22), post, corners))

  const fenceZ = -depth / 2 - FENCE_BACK
  const fenceHalf = width / 2 + 12
  const pickets: THREE.Matrix4[] = []
  for (let x = -fenceHalf; x <= fenceHalf + 0.01; x += 0.45)
    pickets.push(at(x, 0, fenceZ, 1, 0.75 + 0.06 * Math.cos(x * 0.9), 1))
  const white = kit.paint(0xf1ebde, 0.7)
  group.add(kit.many(picket(), white, pickets))
  for (const y of [0.45, 1.25]) {
    const rail = kit.solid(new THREE.BoxGeometry(fenceHalf * 2 + 0.3, 0.12, 0.06), white)
    rail.position.set(0, y, fenceZ - 0.06)
    group.add(rail)
  }
  return group
}

function potModel(pot: ScenePot, kind: SceneArea['kind']) {
  const group = new THREE.Group()
  const base = floorHeight(kind)
  const footprint = footprintOf(pot)
  const inPot = kind === 'balcony'
  const [sx, sy, sz] = potScale(pot.size, footprint)
  const vessel = inPot ? buildPot(pot.size, pot.id % 3) : buildBedPatch(pot.size)
  if (inPot) vessel.scale.set(sx, sy, sz)
  else {
    const across = POT_DIMS[pot.size].radius * 2.5
    vessel.scale.set((footprint.w * 0.96) / across, 1, (footprint.h * 0.96) / across)
  }
  vessel.position.y = base
  group.add(vessel)
  const soil = inPot ? soilHeight(pot.size) * sy : base + 0.04
  const reach = inPot ? POT_DIMS[pot.size].radius * 1.1 : 0.42
  const spots = plantSpots(pot.plants.length)
  const leaves = new THREE.Box3()
  pot.plants.forEach((plant, i) => {
    const model = buildPlant(plant, plant.stage)
    model.scale.setScalar(plantScale(footprint))
    const [dx, dz] = spots[i]
    model.position.set(dx * reach * (inPot ? sx : footprint.w), soil, dz * reach * (inPot ? sz : footprint.h))
    group.add(model)
    leaves.expandByObject(model)
  })
  if (pot.sheltered) {
    const cloche = buildCloche(pot.size)
    const bell = new THREE.Box3().setFromObject(cloche)
    const lip = POT_DIMS[pot.size].radius * 1.12
    const rim = inPot ? [lip * sx, lip * sz] : [footprint.w * 0.48, footprint.h * 0.48]
    const reachOf = (low: number, high: number) => Math.max(-low, high) * 0.72
    const spread = leaves.isEmpty() ? [0, 0] : [reachOf(leaves.min.x, leaves.max.x), reachOf(leaves.min.z, leaves.max.z)]
    const top = leaves.isEmpty() ? soil + 0.3 : leaves.max.y
    cloche.scale.set(
      Math.max(rim[0], spread[0]) / bell.max.x,
      (top - base + 0.08) / bell.max.y,
      Math.max(rim[1], spread[1]) / bell.max.z,
    )
    cloche.position.y = base
    group.add(cloche)
  }
  const box = new THREE.Box3().setFromObject(group)
  if (pot.mark) {
    const marker = buildMarker(pot.mark)
    marker.scale.setScalar(MARKER_SCALE)
    marker.position.y = box.max.y + 0.4
    group.add(marker)
  }
  return { group, box }
}

function gridLines(width: number, depth: number, y: number) {
  const points: number[] = []
  for (let x = 0; x <= width; x++) points.push(x - width / 2, y, -depth / 2, x - width / 2, y, depth / 2)
  for (let z = 0; z <= depth; z++) points.push(-width / 2, y, z - depth / 2, width / 2, y, z - depth / 2)
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
}

const LEGAL = 0x8fdc5a
const ILLEGAL = 0xf0705a

function blobShadow() {
  const size = 64
  const paper = document.createElement('canvas')
  paper.width = paper.height = size
  const ink = paper.getContext('2d')
  if (ink) {
    const fade = ink.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    fade.addColorStop(0, 'rgba(40, 30, 20, 0.45)')
    fade.addColorStop(1, 'rgba(40, 30, 20, 0)')
    ink.fillStyle = fade
    ink.fillRect(0, 0, size, size)
  }
  const texture = new THREE.CanvasTexture(paper)
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  )
  mesh.renderOrder = 2
  return { mesh, texture }
}

const LIFT = 0.32

interface Held {
  potId: number
  start: Footprint
  grab: [number, number]
  rect: Footprint
  legal: boolean
  last: [number, number, number]
  velocity: [number, number]
}

interface Settling {
  group: THREE.Object3D
  x: Spring
  z: Spring
  y: Spring
  to: [number, number]
}

export function mountArea(
  canvas: HTMLCanvasElement,
  place: { latitude: number; longitude: number },
  onTargets: (targets: Target[]) => void,
) {
  let stage: Stage
  try {
    stage = createStage(canvas, place)
  } catch (error) {
    if (error instanceof NoWebGL) return null
    throw error
  }
  canvas.style.background = skyFor(sunPhase(place.latitude, place.longitude, new Date()))

  const root = new THREE.Group()
  stage.scene.add(root)
  let kit = makeKit()
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.06, 8, 48).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xffd35a, emissive: 0xffb020, emissiveIntensity: 0.6 }),
  )
  const glow = new THREE.MeshBasicMaterial({ color: 0xa8ec6e, transparent: true, opacity: 0.5, depthWrite: false })
  const cellPlane = new THREE.PlaneGeometry(0.88, 0.88).rotateX(-Math.PI / 2)
  const lines = new THREE.LineBasicMaterial({ color: 0x3b2a1a, transparent: true, opacity: 0.45 })
  const shade = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false })
  const marquee = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shade)
  marquee.renderOrder = 3
  const shadow = blobShadow()

  let area: SceneArea | null = null
  let pots: ScenePot[] = []
  let framed: Point[] = []
  let boxes = new Map<number, THREE.Box3>()
  let footprints = new Map<number, THREE.Box3>()
  let groups = new Map<number, THREE.Object3D>()
  let held: Held | null = null
  let hovered: number | null = null
  const settling = new Map<number, Settling>()
  let stopMarkers = () => {}
  let stopSprings = () => {}

  const size = () => ({ width: Math.max(canvas.clientWidth, 1), height: Math.max(canvas.clientHeight, 1) })
  const camera = stage.camera

  const targets = (): Target[] => {
    const { width, height } = size()
    const shown = footprints
    const distance = (box: THREE.Box3) => box.getCenter(new THREE.Vector3()).distanceTo(camera.position)
    const farFirst = [...shown].sort(([, a], [, b]) => distance(b) - distance(a))
    const layers = new Map(farFirst.map(([potId], layer) => [potId, layer]))
    return [...shown].map(([potId, box]) => {
      const { left, top, right, bottom } = screenRect(box, camera, width, height)
      return { potId, layer: layers.get(potId) ?? 0, left, top, width: right - left, height: bottom - top }
    })
  }

  const place3d = () => {
    if (!area) return
    const { width, height } = size()
    camera.aspect = width / height
    camera.fov = FOV
    const view = fitCamera(framed, { fov: FOV, aspect: camera.aspect, angle: VIEW_ANGLE })
    const yaw = facingYaw(area.sun)
    const toWorld = (p: Point) => new THREE.Vector3(...p).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw)
    camera.position.copy(toWorld(view.position))
    camera.lookAt(toWorld(view.target))
    camera.zoom = 1
    camera.near = 0.1
    camera.far = view.distance + 120
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    stage.invalidate()
    onTargets(targets())
  }

  const observer = new ResizeObserver(() => place3d())
  observer.observe(canvas)

  const floorPoint = (clientX: number, clientY: number) => {
    if (!area) return null
    const rect = canvas.getBoundingClientRect()
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(
      new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1),
      camera,
    )
    const ray = raycaster.ray.clone().applyMatrix4(root.matrixWorld.clone().invert())
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorHeight(area.kind))
    const hit = ray.intersectPlane(floor, new THREE.Vector3())
    return hit && ([hit.x, hit.z] as const)
  }

  const homeOf = (rect: Footprint): [number, number] =>
    area ? footprintCentre(rect, area.width_ft, area.depth_ft) : [0, 0]

  const mark = (rect: Footprint | null, legal = true) => {
    marquee.visible = Boolean(rect)
    if (rect && area) {
      shade.color.setHex(legal ? LEGAL : ILLEGAL)
      marquee.scale.set(rect.w - 0.06, 1, rect.h - 0.06)
      const [x, z] = homeOf(rect)
      marquee.position.set(x, floorHeight(area.kind) + 0.02, z)
    }
    stage.invalidate()
  }

  const placeShadow = (group: THREE.Object3D, rect: Footprint, lift: number) => {
    if (!area) return
    shadow.mesh.visible = lift > 0.01
    const spread = Math.max(rect.w, rect.h) * (1 + lift)
    shadow.mesh.scale.set(spread, 1, spread)
    shadow.mesh.position.set(group.position.x, floorHeight(area.kind) + 0.015, group.position.z)
  }

  const springs = (dt: number) => {
    for (const [potId, motion] of settling) {
      motion.x = springStep(motion.x, motion.to[0], dt)
      motion.z = springStep(motion.z, motion.to[1], dt)
      motion.y = springStep(motion.y, 0, dt)
      motion.group.position.set(motion.x.value, motion.y.value, motion.z.value)
      const rect = pots.find(({ id }) => id === potId)
      if (rect) placeShadow(motion.group, footprintOf(rect), motion.y.value)
      const resting = [motion.x, motion.z, motion.y].every(
        (spring, i) => Math.abs(spring.velocity) < 0.01 && Math.abs(spring.value - [motion.to[0], motion.to[1], 0][i]) < 0.002,
      )
      if (resting) {
        motion.group.position.set(motion.to[0], 0, motion.to[1])
        settling.delete(potId)
        shadow.mesh.visible = false
      }
    }
    if (!settling.size) {
      stopSprings()
      stopSprings = () => {}
    }
  }

  const settle = (potId: number, to: [number, number], velocity: [number, number]) => {
    const group = groups.get(potId)
    if (!group) return
    const { x, y, z } = group.position
    settling.set(potId, {
      group,
      x: { value: x, velocity: velocity[0] },
      z: { value: z, velocity: velocity[1] },
      y: { value: y, velocity: 0 },
      to,
    })
    if (settling.size === 1) stopSprings = stage.onTick(springs)
  }

  return {
    show(next: SceneArea, nextPots: ScenePot[], selectedPotId: number | null, highlight: Cell[], editing: boolean) {
      area = next
      pots = nextPots
      held = null
      hovered = null
      settling.clear()
      stopSprings()
      stopSprings = () => {}
      stopMarkers()
      root.clear()
      kit.dispose()
      kit = makeKit()
      const { width_ft: width, depth_ft: depth, kind } = next
      root.rotation.y = facingYaw(next.sun)
      root.add(kind === 'bed' ? bed(kit, width, depth) : balcony(kit, width, depth))
      const base = floorHeight(kind)
      const placed: [number, THREE.Object3D, THREE.Box3][] = []
      framed = framePoints(next)
      groups = new Map()
      for (const pot of nextPots) {
        const { group, box } = potModel(pot, kind)
        const [x, z] = footprintCentre(footprintOf(pot), width, depth)
        group.position.set(x, 0, z)
        root.add(group)
        groups.set(pot.id, group)
        placed.push([pot.id, group, box])
        const local = box.clone().translate(group.position)
        framed.push(...cornersOf({ min: local.min.toArray(), max: local.max.toArray() }))
        if (pot.mark) framed.push([x, local.max.y + 0.7, z])
        if (pot.id === selectedPotId) {
          const selected = ring.clone()
          const { w, h } = footprintOf(pot)
          selected.scale.set(w * 0.5, 1, h * 0.5)
          selected.position.set(x, base + 0.02, z)
          root.add(selected)
        }
      }
      if (highlight.length) {
        const cells = kit.many(
          cellPlane.clone(),
          glow,
          highlight.map(({ x, y }) => at(x + 0.5 - width / 2, base + 0.012, y + 0.5 - depth / 2)),
        )
        cells.castShadow = false
        root.add(cells)
      }
      if (editing) {
        const lift = base + (kind === 'bed' ? 0.04 : 0.006)
        root.add(new THREE.LineSegments(kit.keep(gridLines(width, depth, lift)), lines))
      }
      marquee.visible = false
      shadow.mesh.visible = false
      root.add(marquee, shadow.mesh)
      root.updateMatrixWorld(true)
      boxes = new Map(placed.map(([id, group, box]) => [id, box.clone().applyMatrix4(group.matrixWorld)]))
      footprints = new Map(
        nextPots.map((pot) => {
          const { x, y, w, h } = footprintOf(pot)
          const floor = new THREE.Box3(
            new THREE.Vector3(x - width / 2, base, y - depth / 2),
            new THREE.Vector3(x + w - width / 2, base + 0.6, y + h - depth / 2),
          )
          return [pot.id, floor.applyMatrix4(root.matrixWorld)]
        }),
      )
      const frame = new THREE.Box3().setFromPoints(framed.map((point) => new THREE.Vector3(...point)))
      stage.frame(frame.applyMatrix4(root.matrixWorld))
      stopMarkers = nextPots.some((pot) => pot.mark) ? stage.onTick(() => {}) : () => {}
      place3d()
    },
    cellAt(clientX: number, clientY: number, clamp = false) {
      const point = floorPoint(clientX, clientY)
      return point && area && cellAt(point[0], point[1], area.width_ft, area.depth_ft, clamp)
    },
    pick(clientX: number, clientY: number) {
      const hit = stage.pick(clientX, clientY, [...groups.values()])
      const id = [...groups].find(([, group]) => group === hit)?.[0] ?? null
      const point = floorPoint(clientX, clientY)
      const cell = point && area && cellAt(point[0], point[1], area.width_ft, area.depth_ft)
      return potUnder(id, cell, pots)
    },
    hover(potId: number | null) {
      if (potId === hovered) return
      for (const id of [hovered, potId]) {
        const group = id === null ? undefined : groups.get(id)
        if (group && !settling.has(id ?? -1) && held?.potId !== id) group.position.y = id === potId ? 0.07 : 0
      }
      hovered = potId
      stage.invalidate()
    },
    select(from: Cell, clientX: number, clientY: number) {
      const point = floorPoint(clientX, clientY)
      if (!point || !area) return null
      const rect = rectFrom(from, cellAt(point[0], point[1], area.width_ft, area.depth_ft, true) ?? from)
      const legal = fits(rect, area, pots)
      mark(rect, legal)
      return { rect, legal }
    },
    clearMark() {
      mark(null)
    },
    grab(potId: number, clientX: number, clientY: number) {
      const pot = pots.find(({ id }) => id === potId)
      const group = groups.get(potId)
      const point = floorPoint(clientX, clientY)
      if (!pot || !group || !point) return false
      settling.delete(potId)
      const start = footprintOf(pot)
      held = {
        potId,
        start,
        grab: [point[0] - group.position.x, point[1] - group.position.z],
        rect: start,
        legal: true,
        last: [group.position.x, group.position.z, performance.now()],
        velocity: [0, 0],
      }
      group.position.y = LIFT
      group.scale.setScalar(1.04)
      placeShadow(group, start, LIFT)
      mark(start, true)
      return true
    },
    drag(clientX: number, clientY: number) {
      const point = floorPoint(clientX, clientY)
      const group = held && groups.get(held.potId)
      if (!held || !group || !point || !area) return
      const x = point[0] - held.grab[0]
      const z = point[1] - held.grab[1]
      const now = performance.now()
      const dt = Math.max((now - held.last[2]) / 1000, 0.001)
      held.velocity = [(x - held.last[0]) / dt, (z - held.last[1]) / dt]
      held.last = [x, z, now]
      group.position.set(x, LIFT, z)
      const [hx, hz] = homeOf(held.start)
      held.rect = snapMove(held.start, x - hx, z - hz)
      held.legal = fits(held.rect, area, pots, held.potId)
      placeShadow(group, held.start, LIFT)
      mark(held.rect, held.legal)
    },
    drop(commit: boolean) {
      if (!held) return null
      const { potId, rect, start, legal, velocity } = held
      held = null
      const group = groups.get(potId)
      group?.scale.setScalar(1)
      mark(null)
      const moved = commit && legal && (rect.x !== start.x || rect.y !== start.y)
      settle(potId, homeOf(moved ? rect : start), velocity)
      return moved ? rect : null
    },
    revert(potId: number) {
      const pot = pots.find(({ id }) => id === potId)
      if (pot) settle(potId, homeOf(footprintOf(pot)), [0, 0])
    },
    cover(on: boolean) {
      if (!on) return stage.pause(false)
      stage.invalidate()
      requestAnimationFrame(() => stage.pause(true))
    },
    dispose() {
      observer.disconnect()
      stopMarkers()
      stopSprings()
      kit.dispose()
      ring.geometry.dispose()
      ring.material.dispose()
      glow.dispose()
      cellPlane.dispose()
      lines.dispose()
      shade.dispose()
      marquee.geometry.dispose()
      shadow.texture.dispose()
      shadow.mesh.geometry.dispose()
      shadow.mesh.material.dispose()
      stage.dispose()
    },
  }
}

export type AreaView = NonNullable<ReturnType<typeof mountArea>>
