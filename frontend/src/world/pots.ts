import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { PotSize as Size, QuestKind } from '../api/types'
import { leaf } from './plants/kit'
import { Bounded, hold, keep } from './shared'
import type { Glaze } from './types'

export const POT_DIMS: Record<Size, { radius: number; height: number }> = {
  S: { radius: 0.24, height: 0.3 },
  M: { radius: 0.31, height: 0.4 },
  L: { radius: 0.4, height: 0.5 },
}

export const GLAZES: Glaze[] = ['terracotta', 'indigo', 'cream']
export const glazeOf = (glaze: number) => GLAZES[((Math.round(glaze) % 3) + 3) % 3]

const GLAZE_LOOK: Record<Glaze, { body: number; rim: number; roughness: number }> = {
  terracotta: { body: 0xc06a42, rim: 0xcf7a50, roughness: 0.85 },
  indigo: { body: 0x3d5f92, rim: 0x5677a8, roughness: 0.28 },
  cream: { body: 0xe6d9bd, rim: 0xf1e7d2, roughness: 0.32 },
}

export const soilHeight = (size: Size) => POT_DIMS[size].height * 0.92

const materials = new Map<string, THREE.Material>()
function material(key: string, make: () => THREE.Material) {
  let found = materials.get(key)
  if (!found) {
    found = keep(make())
    materials.set(key, found)
  }
  return found
}
const standard = (color: number, roughness: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  material(`${color}-${roughness}-${JSON.stringify(extra)}`, () =>
    new THREE.MeshStandardMaterial({ color, roughness, ...extra, userData: { ...extra.userData } }),
  )

const geometries = new Map<string, THREE.BufferGeometry>()
function geometry(key: string, make: () => THREE.BufferGeometry) {
  let found = geometries.get(key)
  if (!found) {
    found = keep(make())
    geometries.set(key, found)
  }
  return found
}

const lathe = (points: [number, number][], segments = 48) =>
  new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  )

function potBody(size: Size) {
  return geometry(`pot-${size}`, () => {
    const { radius: r, height: h } = POT_DIMS[size]
    return lathe([
      [0.001, 0],
      [r * 0.7, 0],
      [r * 0.74, h * 0.04],
      [r * 0.92, h * 0.78],
      [r * 0.96, h * 0.8],
      [r * 1.06, h * 0.82],
      [r * 1.1, h * 0.88],
      [r * 1.08, h * 0.98],
      [r * 1.02, h],
      [r * 0.95, h * 0.99],
      [r * 0.9, h * 0.9],
    ])
  })
}

function rimBand(size: Size) {
  return geometry(`rim-${size}`, () => {
    const { radius: r, height: h } = POT_DIMS[size]
    return lathe([
      [r * 1.065, h * 0.815],
      [r * 1.105, h * 0.88],
      [r * 1.085, h * 0.985],
      [r * 1.025, h * 1.003],
    ])
  })
}

function soil(size: Size) {
  return geometry(`soil-${size}`, () => {
    const { radius: r } = POT_DIMS[size]
    const g = new THREE.CircleGeometry(r * 0.91, 40, 0, Math.PI * 2).rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      pos.setY(i, 0.006 * Math.sin(x * 61) * Math.cos(z * 47) + 0.01 * (1 - Math.hypot(x, z) / r))
    }
    g.computeVertexNormals()
    return g
  })
}

const mesh = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true) => {
  const out = new THREE.Mesh(g, m)
  out.castShadow = shadow
  out.receiveShadow = true
  return out
}

// A sheltered pot, under a cloche, is drawn in its own finishes, which snow never dusts.
export function buildPot(size: Size, glaze: number, sheltered = false) {
  const look = GLAZE_LOOK[glazeOf(glaze)]
  const cover = { userData: { sheltered } }
  const group = new THREE.Group()
  group.add(mesh(potBody(size), standard(look.body, look.roughness, cover)))
  group.add(mesh(rimBand(size), standard(look.rim, look.roughness, cover)))
  const ground = mesh(soil(size), standard(0x4a3426, 1, cover))
  ground.name = 'soil'
  ground.position.y = soilHeight(size) - 0.015
  group.add(ground)
  return group
}

export function buildBedPatch(size: Size, sheltered = false) {
  const { radius } = POT_DIMS[size]
  const g = geometry(`mound-${size}`, () =>
    lathe(
      [
        [0.001, 0.05],
        [radius * 0.6, 0.042],
        [radius * 1.05, 0.016],
        [radius * 1.25, 0],
      ],
      32,
    ),
  )
  return mesh(g, standard(0x5a3f2c, 1, { userData: { sheltered } }), false)
}

const glass = () =>
  material(
    'glass',
    () =>
      new THREE.MeshPhysicalMaterial({
        color: 0xe8f6ff,
        roughness: 0.04,
        metalness: 0,
        transparent: true,
        opacity: 0.3,
        envMapIntensity: 1.4,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
  )

const rim = () =>
  material(
    'glass-rim',
    () => new THREE.MeshStandardMaterial({ color: 0xf4fbff, roughness: 0.2, transparent: true, opacity: 0.75, depthWrite: false }),
  )

const CLOCHE: Record<Size, number> = { S: 0.8, M: 1.05, L: 1.35 }
const SHOULDER = 0.55
const CROWN = 0.95

// How wide the bell is `rise` of the way up to its crown, as a share of its width at the rim.
export function bellWidth(rise: number) {
  const dome = (rise * CROWN - SHOULDER) / (CROWN - SHOULDER)
  return dome <= 0 ? 1 : dome >= 1 ? 0 : Math.cos(Math.asin(dome)) ** 0.8
}

// A glass bell `across` wide in x and z at the rim and `high` tall to its crown.
export function buildCloche(size: Size, across?: [number, number], high = CLOCHE[size] * CROWN) {
  const radius = POT_DIMS[size].radius * 1.22
  const height = CLOCHE[size]
  const group = new THREE.Group()
  group.name = 'cloche'
  const [wide, deep] = across ?? [radius, radius]
  group.scale.set(wide / radius, high / (height * CROWN), deep / radius)
  const bell = geometry(`cloche-${radius.toFixed(3)}-${height.toFixed(3)}`, () => {
    const points: [number, number][] = [[radius, 0]]
    for (let i = 1; i <= 14; i++) {
      const a = (i / 14) * (Math.PI / 2)
      points.push([radius * Math.cos(a) ** 0.8, height * SHOULDER + height * (CROWN - SHOULDER) * Math.sin(a)])
    }
    points.push([0.001, height * CROWN])
    return lathe(points, 48)
  })
  const dome = mesh(bell, glass(), false)
  dome.renderOrder = 2
  group.add(dome)
  const wall = mesh(
    geometry(`cloche-wall-${radius.toFixed(3)}-${height.toFixed(3)}`, () => new THREE.CylinderGeometry(radius, radius, height * SHOULDER, 48, 1, true).translate(0, (height * SHOULDER) / 2, 0)),
    glass(),
    false,
  )
  wall.renderOrder = 2
  group.add(wall)
  const knob = mesh(geometry('cloche-knob', () => new THREE.SphereGeometry(0.045, 16, 12)), rim(), false)
  knob.position.y = height * CROWN + 0.035
  knob.renderOrder = 2
  group.add(knob)
  const lip = mesh(geometry(`cloche-lip-${radius.toFixed(3)}`, () => new THREE.TorusGeometry(radius, 0.02, 8, 48).rotateX(Math.PI / 2)), rim(), false)
  lip.renderOrder = 2
  group.add(lip)
  return group
}

const FRAME_BAR = 0.025
const frameParts = new Bounded<THREE.BufferGeometry[]>(32, (parts) => parts.forEach((part) => part.dispose()))

// A section of a glass cold frame over `span` of the ground, given as its x then z range, `top` high, with a wall on
// each side `walled` marks as low then high for x then z. The other sides are left open for the next section to carry on.
export function buildColdFrame([[x0, x1], [z0, z1]]: number[][], top: number, walled: boolean[][]) {
  const key = `${[x0, x1, z0, z1, top].map((value) => value.toFixed(3))}-${walled.flat()}`
  const parts = frameParts.get(key, () => {
    const [wide, deep, x, z] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2]
    const bar = ([sx, sy, sz]: number[], [bx, by, bz]: number[]) => new THREE.BoxGeometry(sx, sy, sz).translate(bx, by, bz)
    const [xs, zs] = [[x0, x1], [z0, z1]].map(([low, high]) => [low + FRAME_BAR / 2, high - FRAME_BAR / 2])
    const sides = walled.flatMap((ends, axis) =>
      ends.map((shut, end) => {
        const [sx, sz] = axis ? [x, zs[end]] : [xs[end], z]
        const length = axis ? wide : deep
        const run = (y: number) => bar(axis ? [length, FRAME_BAR, FRAME_BAR] : [FRAME_BAR, FRAME_BAR, length], [sx, y, sz])
        const [px, pz] = axis ? [x, [z0, z1][end]] : [[x0, x1][end], z]
        const pane = () => new THREE.PlaneGeometry(length, top).rotateY(axis ? 0 : Math.PI / 2).translate(px, top / 2, pz)
        const corners = axis ? [[xs[0], sz], [xs[1], sz]] : [[sx, zs[0]], [sx, zs[1]]]
        return { shut, run, pane, corners }
      }),
    )
    const shut = sides.filter((side) => side.shut)
    const posts = new Map(shut.flatMap(({ corners }) => corners.map(([px, pz]) => [`${px},${pz}`, [px, pz]])))
    const panes = [new THREE.PlaneGeometry(wide, deep).rotateX(-Math.PI / 2).translate(x, top, z), ...shut.map(({ pane }) => pane())]
    const bars = [
      ...sides.map(({ run }) => run(top - FRAME_BAR / 2)),
      ...shut.map(({ run }) => run(FRAME_BAR / 2)),
      ...[...posts.values()].map(([px, pz]) => bar([FRAME_BAR, top, FRAME_BAR], [px, top / 2, pz])),
    ]
    return [panes, bars].map((pieces) => {
      const merged = keep(mergeGeometries(pieces))
      pieces.forEach((piece) => piece.dispose())
      return merged
    })
  })
  const group = new THREE.Group()
  group.name = 'cloche'
  parts.forEach((part, i) => {
    const piece = mesh(part, i ? standard(0xe9ede4, 0.55) : glass(), false)
    piece.renderOrder = 2
    hold(piece, parts)
    group.add(piece)
  })
  return group
}

const glowing = (color: number, emissive: number, roughness = 0.3, extra: THREE.MeshStandardMaterialParameters = {}) =>
  standard(color, roughness, { emissive, emissiveIntensity: 0.35, ...extra })

function drop() {
  const g = geometry('marker-drop', () => {
    const r = 0.12
    const touch = Math.PI / 6
    const points: [number, number][] = []
    for (let i = 0; i <= 20; i++) {
      const a = -Math.PI / 2 + (i / 20) * (touch + Math.PI / 2)
      points.push([Math.max(0.0005, r * Math.cos(a)), r * Math.sin(a)])
    }
    const tip = r / Math.sin(touch)
    for (let i = 1; i <= 6; i++) {
      const k = i / 6
      const [x0, y0] = points[20]
      points.push([Math.max(0.0005, x0 * (1 - k)), y0 + (tip - y0) * k])
    }
    return lathe(points, 40).translate(0, -0.02, 0)
  })
  const out = new THREE.Group()
  out.add(mesh(g, glowing(0x3fa2ff, 0x1b6fd1, 0.15), false))
  return out
}

function gem() {
  const g = geometry('marker-gem', () => {
    const geo = lathe(
      [
        [0.0005, -0.2],
        [0.17, 0.02],
        [0.14, 0.09],
        [0.0005, 0.12],
      ],
      8,
    ).toNonIndexed()
    geo.computeVertexNormals()
    return geo
  })
  const out = new THREE.Group()
  out.add(mesh(g, glowing(0xb36cff, 0x6a2fc0, 0.2, { flatShading: true }), false))
  return out
}

function shield() {
  const g = geometry('marker-shield', () => {
    const s = new THREE.Shape()
    s.moveTo(0, 0.2)
    s.quadraticCurveTo(0.09, 0.2, 0.16, 0.16)
    s.quadraticCurveTo(0.17, -0.06, 0, -0.2)
    s.quadraticCurveTo(-0.17, -0.06, -0.16, 0.16)
    s.quadraticCurveTo(-0.09, 0.2, 0, 0.2)
    return new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 4, curveSegments: 16 }).translate(0, 0, -0.02)
  })
  const band = geometry('marker-shield-band', () => new THREE.BoxGeometry(0.05, 0.3, 0.1))
  const out = new THREE.Group()
  out.add(mesh(g, glowing(0x4f7fd8, 0x2a4fa0, 0.35), false))
  out.add(mesh(band, glowing(0xf0c34a, 0x8a6000, 0.35), false))
  return out
}

function sunMark() {
  const out = new THREE.Group()
  const m = glowing(0xffc53d, 0xd08a00, 0.35)
  const disc = mesh(geometry('marker-sun', () => new THREE.SphereGeometry(0.11, 24, 16).scale(1, 1, 0.45)), m, false)
  out.add(disc)
  const ray = geometry('marker-ray', () => new THREE.ConeGeometry(0.035, 0.09, 10).scale(1, 1, 0.5))
  for (let k = 0; k < 8; k++) {
    const r = mesh(ray, m, false)
    const a = (k / 8) * Math.PI * 2
    r.position.set(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0)
    r.rotation.z = a - Math.PI / 2
    out.add(r)
  }
  return out
}

function leafMark(color: string, emissive: number, size: number) {
  const out = new THREE.Group()
  const g = geometry(`marker-leaf-${color}-${size}`, () =>
    leaf({ color, profile: 'ovate', aspect: 0.6, fold: 0.3, curl: -0.1, vein: 0.15, stalk: 0.12, segs: [12, 6] }).clone().translate(0, 0, -0.5).scale(size, size, size),
  )
  const m = standard(0xffffff, 0.5, { vertexColors: true, side: THREE.DoubleSide, emissive, emissiveIntensity: 0.25 })
  const piece = mesh(g, m, false)
  piece.rotation.set(-1.2, 0, 0.4)
  out.add(piece)
  return out
}

const MAKERS: Record<QuestKind | 'rest' | 'milestone', () => THREE.Group> = {
  water: drop,
  look_in: gem,
  protect: shield,
  bring_out: sunMark,
  rest: () => leafMark('#7cc45a', 0x2a5a1a, 0.28),
  milestone: () => leafMark('#f2c14e', 0x9a6a00, 0.4),
}

const MARKER_FULL = 1
// The least a marker is drawn at, so it still reads over a seedling at the closest zoom: about 28 px tall on a laptop
// and 21 on a phone. Over a plant that small it covers nothing.
const MARKER_LEAST = 0.6
const MARKER_GAP = 0.12
const BOB = 0.06

// A quest marker floating just over `top`, for what fills `under`. At the closest zoom it is no more than a third as
// tall and as deep as that, or half its full size if that is more; as the view draws back it grows to its full size.
// A scene with no `zoom` shows it full.
export function buildMarker(kind: QuestKind | 'rest' | 'milestone', under?: THREE.Box3, top = under?.max.y ?? 0) {
  const holder = new THREE.Group()
  const pivot = MAKERS[kind]()
  holder.add(pivot)
  holder.position.y = top
  const own = new THREE.Box3().setFromObject(pivot)
  const size = own.getSize(new THREE.Vector3())
  const room = under?.getSize(new THREE.Vector3())
  holder.userData.closest = room ? Math.max(MARKER_LEAST, Math.min(room.y / size.y, room.z / Math.hypot(size.x, size.z)) / 3) : MARKER_FULL
  holder.userData.bottom = own.min.y
  sizeMarker(holder, Infinity)
  const phase = Math.random() * 6
  const glows: { material: THREE.MeshStandardMaterial; base: number }[] = []
  pivot.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) glows.push({ material: o.material, base: Number((o.material.userData.baseGlow ??= o.material.emissiveIntensity)) })
  })
  const first = pivot.children[0]
  if (first instanceof THREE.Mesh)
    first.onBeforeRender = (_renderer, scene) => {
      const t = performance.now() / 1000
      sizeMarker(holder, Number(scene.userData.zoom ?? Infinity), BOB * (1 + Math.sin(t * 2.2 + phase)))
      pivot.rotation.y = t * 1.4 + phase
      pivot.updateMatrixWorld(true)
      const night = Number(scene.userData.glow ?? 0)
      for (const { material, base } of glows) material.emissiveIntensity = base + 1.3 * night
    }
  return holder
}

// Sizes a marker for the view: `zoom` is the camera's distance over its closest, and `bob` how far it has risen.
export function sizeMarker(marker: THREE.Object3D, zoom: number, bob = 0) {
  const [pivot] = marker.children
  const scale = Math.min(MARKER_FULL, Number(marker.userData.closest) * zoom)
  pivot.scale.setScalar(scale)
  pivot.position.y = scale * (MARKER_GAP - Number(marker.userData.bottom) + bob)
}
