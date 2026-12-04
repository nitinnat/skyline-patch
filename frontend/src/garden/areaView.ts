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
import { lightFor } from '../world/light'
import { sunPhase } from '../world/sun'
import {
  type Box,
  cellAt,
  facingYaw,
  fitBox,
  fitCamera,
  floorHeight,
  hitTarget,
  plantSpots,
  type Rect,
  type SceneArea,
  type ScenePot,
  ZOOMS,
} from './sceneModel'

export interface Target {
  potId: number
  left: number
  top: number
  width: number
  height: number
  layer: number
}

const RAIL_HEIGHT = 2.5
const WALL_HEIGHT = 8

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`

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
      tones.push(new THREE.Color((x + y) % 2 ? 0xd8b48c : 0xcda57c).offsetHSL(0, 0, (noise(x, y) - 0.5) * 0.05))
    }
  group.add(kit.many(new THREE.BoxGeometry(0.965, 0.06, 0.965), kit.paint(0xffffff, 0.7), tiles, tones))
  const slab = kit.solid(new THREE.BoxGeometry(width + 0.3, 0.4, depth + 0.3), kit.paint(0xbdb3a4, 0.95), false)
  slab.position.set(0, -0.26, 0.15)
  group.add(slab)

  const metal = kit.paint(0x3c4247, 0.5, { metalness: 0.3 })
  const wood = kit.paint(0x8a5a3b, 0.6)
  const faded = { transparent: true, opacity: 0.32, depthWrite: false }
  const glassMetal = kit.paint(0x3c4247, 0.5, { metalness: 0.3, ...faded })
  const glassWood = kit.paint(0x8a5a3b, 0.6, faded)
  const front = depth / 2 + 0.15
  const side = width / 2 + 0.06
  const runs: [number, number, number, number, THREE.Material, THREE.Material][] = [
    [-side, -depth / 2, -side, front, metal, wood],
    [side, -depth / 2, side, front, metal, wood],
    [-side, front, side, front, glassMetal, glassWood],
  ]
  for (const [x0, z0, x1, z1, bar, rail] of runs) {
    const length = Math.hypot(x1 - x0, z1 - z0)
    const along = (k: number, count: number) =>
      at(x0 + ((x1 - x0) * k) / count, RAIL_HEIGHT / 2, z0 + ((z1 - z0) * k) / count)
    const postCount = Math.max(1, Math.ceil(length / 2.5))
    const barCount = Math.round(length / 0.36)
    const posts = Array.from({ length: postCount + 1 }, (_, k) => along(k, postCount))
    const bars = Array.from({ length: barCount - 1 }, (_, k) => along(k + 1, barCount))
    const turnY = Math.atan2(x1 - x0, z1 - z0)
    for (const [y, size, material] of [
      [RAIL_HEIGHT, 0.12, rail],
      [0.22, 0.06, bar],
    ] as const) {
      const beam = kit.solid(new THREE.BoxGeometry(size * 1.3, size * 0.7, length + 0.12), material)
      beam.position.set((x0 + x1) / 2, y, (z0 + z1) / 2)
      beam.rotation.y = turnY
      group.add(beam)
    }
    group.add(kit.many(new THREE.BoxGeometry(0.1, RAIL_HEIGHT, 0.1), bar, posts))
    group.add(kit.many(new THREE.CylinderGeometry(0.02, 0.02, RAIL_HEIGHT, 6), bar, bars))
  }

  const wall = kit.solid(new THREE.BoxGeometry(width + 40, WALL_HEIGHT, 0.5), kit.paint(0xeee3d1, 0.95), false)
  wall.position.set(0, WALL_HEIGHT / 2 - 0.46, -depth / 2 - 0.25)
  const below = kit.solid(new THREE.BoxGeometry(width + 40, 30, 0.5), kit.paint(0xd6c8b1, 0.95), false)
  below.position.set(0, -15.46, -depth / 2 - 0.25)
  const skirting = kit.solid(new THREE.BoxGeometry(width + 0.12, 0.3, 0.06), kit.paint(0xc9b79c, 0.8), false)
  skirting.position.set(0, 0.15, -depth / 2 + 0.02)
  group.add(wall, below, skirting)
  const doorWidth = Math.min(3, width * 0.45)
  const frame = kit.solid(new THREE.BoxGeometry(doorWidth + 0.3, 7.15, 0.08), kit.paint(0xf7f3ea, 0.6), false)
  frame.position.set(0, 3.57, -depth / 2 + 0.03)
  const glass = kit.solid(
    new THREE.BoxGeometry(doorWidth, 6.9, 0.1),
    kit.paint(0x7f9cae, 0.15, { metalness: 0.2, envMapIntensity: 1.5 }),
    false,
  )
  glass.position.set(0, 3.5, -depth / 2 + 0.03)
  const mullion = kit.solid(new THREE.BoxGeometry(0.1, 6.9, 0.12), kit.paint(0xf7f3ea, 0.6), false)
  mullion.position.set(0, 3.5, -depth / 2 + 0.04)
  group.add(frame, glass, mullion)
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
  const reach = Math.max(width, depth) / 2 + 14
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
  const fenceHalf = width / 2 + 3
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
  const inPot = kind === 'balcony'
  if (inPot) group.add(buildPot(pot.size, pot.id % 3))
  else {
    const patch = buildBedPatch(pot.size)
    patch.position.y = base
    group.add(patch)
  }
  const soil = inPot ? soilHeight(pot.size) : base + 0.04
  const reach = POT_DIMS[pot.size].radius * (inPot ? 0.55 : 0.75)
  const spots = plantSpots(pot.plants.length)
  pot.plants.forEach((plant, i) => {
    const model = buildPlant(plant, plant.stage)
    model.position.set(spots[i][0] * reach * 2, soil, spots[i][1] * reach * 2)
    group.add(model)
  })
  if (pot.sheltered) {
    const cloche = buildCloche(pot.size)
    const bell = new THREE.Box3().setFromObject(cloche)
    const plants = new THREE.Box3().setFromObject(group)
    const spread = Math.max(-plants.min.x, plants.max.x, -plants.min.z, plants.max.z)
    const tall = Math.max(1, (plants.max.y - base + 0.08) / bell.max.y)
    const wide = Math.max(1, (spread * 1.04) / bell.max.x)
    cloche.scale.set(wide, tall, wide)
    cloche.position.y = base
    group.add(cloche)
  }
  const box = new THREE.Box3().setFromObject(group)
  if (pot.mark) {
    const marker = buildMarker(pot.mark)
    marker.scale.setScalar(1.6)
    marker.position.y = box.max.y + 0.45
    group.add(marker)
  }
  return { group, box }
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
  const light = lightFor(sunPhase(place.latitude, place.longitude, new Date()))
  canvas.style.background = `linear-gradient(${hex(light.sky)}, ${hex(light.fog)})`

  const root = new THREE.Group()
  stage.scene.add(root)
  let kit = makeKit()
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.06, 8, 48).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xffd35a, emissive: 0xffb020, emissiveIntensity: 0.6 }),
  )
  const glow = new THREE.MeshBasicMaterial({ color: 0xa8ec6e, transparent: true, opacity: 0.5, depthWrite: false })
  const cellPlane = new THREE.PlaneGeometry(0.88, 0.88).rotateX(-Math.PI / 2)

  let area: SceneArea | null = null
  let framed: Box = fitBox('balcony', 1, 1, 1)
  let boxes = new Map<number, THREE.Box3>()
  let angle = 0
  let zoom = ZOOMS[0]
  let stopTick = () => {}

  const size = () => ({ width: Math.max(canvas.clientWidth, 1), height: Math.max(canvas.clientHeight, 1) })

  const place3d = () => {
    if (!area) return
    const { width, height } = size()
    const camera = stage.camera
    camera.aspect = width / height
    const yaw = facingYaw(area.sun)
    const fit = fitCamera(framed, { fov: camera.fov, aspect: camera.aspect, angle })
    const turnToWorld = (p: [number, number, number]) =>
      new THREE.Vector3(...p).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw)
    camera.position.copy(turnToWorld(fit.position))
    camera.lookAt(turnToWorld(fit.target))
    camera.zoom = zoom
    camera.near = 0.2
    camera.far = fit.distance + 80
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    stage.invalidate()
    onTargets(targets())
  }

  const targets = (): Target[] => {
    const { width, height } = size()
    const camera = stage.camera
    const distance = (box: THREE.Box3) => box.getCenter(new THREE.Vector3()).distanceTo(camera.position)
    const farFirst = [...boxes].sort(([, a], [, b]) => distance(b) - distance(a))
    const layers = new Map(farFirst.map(([potId], layer) => [potId, layer]))
    return [...boxes].map(([potId, box]) => ({
      potId,
      layer: layers.get(potId) ?? 0,
      ...hitTarget(screenRect(box, camera, width, height)),
    }))
  }

  const observer = new ResizeObserver(() => place3d())
  observer.observe(canvas)

  return {
    show(next: SceneArea, pots: ScenePot[], selectedPotId: number | null, highlight: { x: number; y: number }[]) {
      area = next
      stopTick()
      root.clear()
      kit.dispose()
      kit = makeKit()
      const { width_ft: width, depth_ft: depth, kind } = next
      root.rotation.y = facingYaw(next.sun)
      root.add(kind === 'bed' ? bed(kit, width, depth) : balcony(kit, width, depth))
      const base = floorHeight(kind)
      const placed: [number, THREE.Object3D, THREE.Box3][] = []
      let tallest = base + 1.4
      for (const pot of pots) {
        const { group, box } = potModel(pot, kind)
        group.position.set(pot.x + 0.5 - width / 2, 0, pot.y + 0.5 - depth / 2)
        root.add(group)
        placed.push([pot.id, group, box])
        tallest = Math.max(tallest, box.max.y)
        if (pot.id === selectedPotId) {
          const selected = ring.clone()
          selected.scale.setScalar(POT_DIMS[pot.size].radius * 1.45)
          selected.position.set(group.position.x, base + 0.02, group.position.z)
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
      root.updateMatrixWorld(true)
      boxes = new Map(placed.map(([id, group, box]) => [id, box.clone().applyMatrix4(group.matrixWorld)]))
      framed = fitBox(kind, width, depth, tallest)
      const frame = new THREE.Box3(new THREE.Vector3(...framed.min), new THREE.Vector3(...framed.max))
      stage.frame(frame.applyMatrix4(root.matrixWorld))
      if (pots.some((pot) => pot.mark)) stopTick = stage.onTick(() => {})
      place3d()
    },
    view(nextAngle: number, nextZoom: number) {
      angle = nextAngle
      zoom = nextZoom
      place3d()
    },
    cellAt(clientX: number, clientY: number) {
      if (!area) return null
      const rect = canvas.getBoundingClientRect()
      const raycaster = new THREE.Raycaster()
      raycaster.setFromCamera(
        new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1),
        stage.camera,
      )
      const inverse = root.matrixWorld.clone().invert()
      const ray = raycaster.ray.clone().applyMatrix4(inverse)
      const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorHeight(area.kind))
      const hit = ray.intersectPlane(floor, new THREE.Vector3())
      return hit && cellAt(hit.x, hit.z, area.width_ft, area.depth_ft)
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
      stage.dispose()
    },
  }
}

export type AreaView = NonNullable<ReturnType<typeof mountArea>>
