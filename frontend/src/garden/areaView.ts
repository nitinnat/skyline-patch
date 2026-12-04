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
  clampOrbit,
  cornersOf,
  facingYaw,
  type Footprint,
  footprintCentre,
  footprintOf,
  fitCamera,
  FOV,
  floorHeight,
  HOME,
  hitTarget,
  MARKER_SCALE,
  type Orbit,
  orbitCamera,
  panBy,
  plantScale,
  plantSpots,
  type Point,
  potScale,
  type Rect,
  type SceneArea,
  type ScenePot,
  skyFor,
} from './sceneModel'

export interface Target {
  potId: number
  left: number
  top: number
  width: number
  height: number
  layer: number
}

const RAIL_HEIGHT = 2.6
const WALL_HEIGHT = 8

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
  const wallWidth = width + 0.6
  const wall = kit.solid(new THREE.BoxGeometry(wallWidth, WALL_HEIGHT, 0.5), kit.paint(0xead8b8, 0.95), false)
  wall.position.set(0, WALL_HEIGHT / 2 - 0.6, back - 0.25)
  const plinth = kit.solid(new THREE.BoxGeometry(wallWidth + 0.04, 0.5, 0.54), kit.paint(0xd2b48c, 0.9), false)
  plinth.position.set(0, -0.35, back - 0.25)
  const coping = kit.solid(new THREE.BoxGeometry(wallWidth + 0.5, 0.32, 0.95), kit.paint(0xc4553b, 0.7))
  coping.position.set(0, WALL_HEIGHT - 0.44, back - 0.2)
  const band = kit.solid(new THREE.BoxGeometry(wallWidth + 0.1, 0.12, 0.58), kit.paint(0xf4e8d2, 0.8), false)
  band.position.set(0, WALL_HEIGHT - 0.85, back - 0.25)
  group.add(wall, plinth, coping, band)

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
    const ledge = kit.solid(new THREE.BoxGeometry(w + 0.5, 0.1, 0.32), kit.paint(0xf4e8d2, 0.8))
    ledge.position.set(x, y - h / 2 - 0.17, back + 0.12)
    group.add(ledge)
  }
  const doorWidth = Math.min(2.6, width * 0.35)
  const doorX = width >= 6 ? -width / 4 : 0
  opening(doorX, 3.3, doorWidth, 6.6, false)
  if (width >= 6) opening(width / 4, 4.3, Math.min(3, width * 0.3), 2.6, true)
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

  const fenceZ = -depth / 2 - 1.6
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
  pot.plants.forEach((plant, i) => {
    const model = buildPlant(plant, plant.stage)
    model.scale.setScalar(plantScale(footprint))
    const [dx, dz] = spots[i]
    model.position.set(dx * reach * (inPot ? sx : footprint.w), soil, dz * reach * (inPot ? sz : footprint.h))
    group.add(model)
  })
  if (pot.sheltered) {
    const cloche = buildCloche(pot.size)
    const bell = new THREE.Box3().setFromObject(cloche)
    const plants = new THREE.Box3().setFromObject(group)
    const tall = Math.max(1, (plants.max.y - base + 0.08) / bell.max.y)
    const wideX = Math.max(1, (Math.max(-plants.min.x, plants.max.x) * 1.04) / bell.max.x)
    const wideZ = Math.max(1, (Math.max(-plants.min.z, plants.max.z) * 1.04) / bell.max.z)
    cloche.scale.set(wideX, tall, wideZ)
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
  const shade = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false })
  const marquee = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shade)
  marquee.renderOrder = 3

  let area: SceneArea | null = null
  let areaKey = ''
  let framed: Point[] = []
  let fit = fitCamera([[0, 0, 0], [1, 1, 1]], { fov: FOV, aspect: 1, angle: 0 })
  let boxes = new Map<number, THREE.Box3>()
  let footprints = new Map<number, THREE.Box3>()
  let editingNow = false
  let groups = new Map<number, { group: THREE.Object3D; home: THREE.Vector3 }>()
  let orbit = HOME
  let stopTick = () => {}

  const size = () => ({ width: Math.max(canvas.clientWidth, 1), height: Math.max(canvas.clientHeight, 1) })
  const camera = stage.camera

  const targets = (): Target[] => {
    const { width, height } = size()
    const distance = (box: THREE.Box3) => box.getCenter(new THREE.Vector3()).distanceTo(camera.position)
    const shown = editingNow ? footprints : boxes
    const farFirst = [...shown].sort(([, a], [, b]) => distance(b) - distance(a))
    const layers = new Map(farFirst.map(([potId], layer) => [potId, layer]))
    return [...shown].map(([potId, box]) => ({
      potId,
      layer: layers.get(potId) ?? 0,
      ...hitTarget(screenRect(box, camera, width, height)),
    }))
  }

  const place3d = () => {
    if (!area) return
    const { width, height } = size()
    camera.aspect = width / height
    camera.fov = FOV
    fit = fitCamera(framed, { fov: FOV, aspect: camera.aspect, angle: 0 })
    orbit = clampOrbit(orbit, area.width_ft, area.depth_ft, fit)
    const view = orbitCamera(fit, orbit)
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

  const steer = (next: Orbit) => {
    orbit = next
    place3d()
  }

  const observer = new ResizeObserver(() => place3d())
  observer.observe(canvas)

  const atFloor = (rect: Footprint, mesh: THREE.Object3D, lift: number) => {
    if (!area) return
    const [x, z] = footprintCentre(rect, area.width_ft, area.depth_ft)
    mesh.position.set(x, floorHeight(area.kind) + lift, z)
  }

  return {
    show(
      next: SceneArea,
      pots: ScenePot[],
      selectedPotId: number | null,
      highlight: Cell[],
      editing: boolean,
    ) {
      const key = `${next.kind}:${next.width_ft}:${next.depth_ft}:${next.sun}`
      if (key !== areaKey) orbit = HOME
      areaKey = key
      area = next
      editingNow = editing
      stopTick()
      root.clear()
      kit.dispose()
      kit = makeKit()
      const { width_ft: width, depth_ft: depth, kind } = next
      root.rotation.y = facingYaw(next.sun)
      root.add(kind === 'bed' ? bed(kit, width, depth) : balcony(kit, width, depth))
      const base = floorHeight(kind)
      const placed: [number, THREE.Object3D, THREE.Box3][] = []
      const [below, above] = kind === 'balcony' ? [-0.3, RAIL_HEIGHT] : [0, 1]
      framed = [-1, 1].flatMap((side): Point[] => [
        [(side * width) / 2, base, -depth / 2],
        [(side * width) / 2, base + below, depth / 2],
        [(side * width) / 2, base + above, depth / 2],
      ])
      groups = new Map()
      for (const pot of pots) {
        const { group, box } = potModel(pot, kind)
        const [x, z] = footprintCentre(footprintOf(pot), width, depth)
        group.position.set(x, 0, z)
        root.add(group)
        groups.set(pot.id, { group, home: group.position.clone() })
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
      if (editing) root.add(new THREE.LineSegments(kit.keep(gridLines(width, depth, base + (kind === 'bed' ? 0.04 : 0.006))), lines))
      marquee.visible = false
      root.add(marquee)
      root.updateMatrixWorld(true)
      boxes = new Map(placed.map(([id, group, box]) => [id, box.clone().applyMatrix4(group.matrixWorld)]))
      footprints = new Map(
        pots.map((pot) => {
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
      if (pots.some((pot) => pot.mark)) stopTick = stage.onTick(() => {})
      place3d()
    },
    orbit(dx: number, dy: number) {
      const { width, height } = size()
      steer({ ...orbit, angle: orbit.angle - (dx / width) * Math.PI, tilt: orbit.tilt - (dy / height) * 1.6 })
    },
    turn(radians: number) {
      steer({ ...orbit, angle: orbit.angle - radians })
    },
    pan(dx: number, dy: number) {
      const { height } = size()
      const feetPerPixel = (2 * orbitCamera(fit, orbit).distance * Math.tan((FOV * Math.PI) / 360)) / height
      steer(panBy(orbit, dx, dy, feetPerPixel))
    },
    zoomBy(factor: number) {
      steer({ ...orbit, zoom: orbit.zoom * factor })
    },
    reset() {
      steer(HOME)
    },
    cellAt(clientX: number, clientY: number, clamp = false) {
      if (!area) return null
      const rect = canvas.getBoundingClientRect()
      const raycaster = new THREE.Raycaster()
      raycaster.setFromCamera(
        new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1),
        camera,
      )
      const inverse = root.matrixWorld.clone().invert()
      const ray = raycaster.ray.clone().applyMatrix4(inverse)
      const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorHeight(area.kind))
      const hit = ray.intersectPlane(floor, new THREE.Vector3())
      return hit && cellAt(hit.x, hit.z, area.width_ft, area.depth_ft, clamp)
    },
    mark(rect: Footprint | null, legal = true) {
      marquee.visible = Boolean(rect)
      if (rect) {
        shade.color.setHex(legal ? LEGAL : ILLEGAL)
        marquee.scale.set(rect.w - 0.06, 1, rect.h - 0.06)
        atFloor(rect, marquee, 0.02)
      }
      stage.invalidate()
    },
    lift(potId: number, rect: Footprint | null) {
      const found = groups.get(potId)
      if (!found || !area) return
      if (!rect) found.group.position.copy(found.home)
      else {
        const [x, z] = footprintCentre(rect, area.width_ft, area.depth_ft)
        found.group.position.set(x, 0.15, z)
      }
      stage.invalidate()
    },
    cover(on: boolean) {
      if (!on) return stage.pause(false)
      stage.invalidate()
      requestAnimationFrame(() => stage.pause(true))
    },
    dispose() {
      observer.disconnect()
      stopTick()
      kit.dispose()
      ring.geometry.dispose()
      ring.material.dispose()
      glow.dispose()
      cellPlane.dispose()
      lines.dispose()
      shade.dispose()
      marquee.geometry.dispose()
      stage.dispose()
    },
  }
}

export type AreaView = NonNullable<ReturnType<typeof mountArea>>
