import * as THREE from 'three'
import { advance, type AnimState, blendPose, initialAnim, play, type Pose, weights } from './heroAnim'
import {
  clamp,
  cone,
  ellipsoid,
  roundBox,
  type SDF,
  sculpt,
  smax,
  smin,
  smooth,
  sphere,
  torusY,
} from './sculpt'
import type { Outfit } from './types'

const mats = new Map<string, THREE.MeshPhysicalMaterial>()
const mat = (color: number, roughness = 0.8, sheen = 0) => {
  const id = `${color}-${roughness}-${sheen}`
  let found = mats.get(id)
  if (!found) {
    found = new THREE.MeshPhysicalMaterial({
      color,
      roughness,
      metalness: 0,
      envMapIntensity: 0.5,
      sheen,
      sheenRoughness: 0.8,
      sheenColor: 0xffffff,
      side: THREE.DoubleSide,
    })
    mats.set(id, found)
  }
  return found
}
const place = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geometry, material)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}
const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

const SKIN = 0xb47e57
const HAIR = 0x1a1412
const BEARD = 0x231a16

function headSDF(x: number, y: number, z: number) {
  let d = ellipsoid(x, y, z, 0, 0.035, -0.012, 0.236, 0.25, 0.24)
  d = smin(d, ellipsoid(x, y, z, 0, -0.06, 0.03, 0.19, 0.15, 0.19), 0.09)
  d = smin(d, ellipsoid(x, y, z, 0, -0.165, 0.095, 0.08, 0.055, 0.072), 0.07)
  for (const s of [-1, 1]) {
    d = smin(d, ellipsoid(x, y, z, s * 0.115, -0.035, 0.16, 0.07, 0.05, 0.055), 0.06)
    d = smax(d, -sphere(x, y, z, s * 0.083, 0.012, 0.262, 0.042), 0.035)
    let ear = ellipsoid(x, y, z, s * 0.232, -0.012, -0.015, 0.03, 0.055, 0.038)
    ear = smax(ear, -sphere(x, y, z, s * 0.256, -0.014, -0.004, 0.021), 0.012)
    d = smin(d, ear, 0.02)
  }
  d = smin(d, cone(x, y, z, 0, 0.012, 0.232, 0, -0.05, 0.262, 0.013, 0.022), 0.03)
  for (const s of [-1, 1]) d = smin(d, sphere(x, y, z, s * 0.02, -0.055, 0.243, 0.014), 0.018)
  d = smax(d, -cone(x, y, z, -0.026, -0.103, 0.24, 0.026, -0.103, 0.24, 0.004, 0.004), 0.008)
  d = smin(d, ellipsoid(x, y, z, 0, -0.116, 0.224, 0.02, 0.007, 0.008), 0.01)
  d = smin(d, cone(x, y, z, 0, -0.16, -0.025, 0, -0.34, -0.025, 0.058, 0.064), 0.05)
  return d
}

function surfaceAlong(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) {
  let lo = 0
  let hi = 0.45
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2
    if (headSDF(ox + dx * mid, oy + dy * mid, oz + dz * mid) < 0) lo = mid
    else hi = mid
  }
  return lo
}
const faceZ = (x: number, y: number) => surfaceAlong(x, y, 0, 0, 0, 1)

const table = (points: [number, number][], v: number) => {
  for (let i = 1; i < points.length; i++)
    if (v <= points[i][0]) {
      const [x0, y0] = points[i - 1]
      const [x1, y1] = points[i]
      return y0 + ((y1 - y0) * (v - x0)) / (x1 - x0)
    }
  return points[points.length - 1][1]
}

const CENTRE = [0, 0.035, -0.012] as const
function shell(thickness: (theta: number, phi: number) => number, segments = 220) {
  const geometry = new THREE.SphereGeometry(1, segments, Math.round(segments * 0.78))
  const pos = geometry.attributes.position
  const u = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    u.fromBufferAttribute(pos, i).normalize()
    const theta = Math.acos(clamp(u.y, -1, 1))
    const phi = Math.atan2(u.x, u.z)
    const r = surfaceAlong(CENTRE[0], CENTRE[1], CENTRE[2], u.x, u.y, u.z) + thickness(theta, phi) - 0.003
    pos.setXYZ(i, CENTRE[0] + u.x * r, CENTRE[1] + u.y * r, CENTRE[2] + u.z * r)
  }
  geometry.computeVertexNormals()
  return geometry
}

const HAIRLINE: [number, number][] = [
  [0, 0.93],
  [0.42, 0.86],
  [0.8, 0.98],
  [1.06, 1.1],
  [1.13, 1.56],
  [1.24, 1.56],
  [1.31, 1.33],
  [1.85, 1.38],
  [2.35, 1.82],
  [Math.PI, 1.95],
]
function hair(theta: number, phi: number) {
  const a = Math.abs(phi)
  const line = table(HAIRLINE, a)
  const inside = smooth(line, line - (0.08 + 0.1 * smooth(0.55, 1.0, a)), theta)
  if (inside <= 0) return 0
  const sides = Math.max(
    smooth(0.52, 0.86, Math.abs(Math.sin(phi)) * Math.sin(theta)) * smooth(0.75, 1.2, theta),
    smooth(1.25, 1.62, theta) * Math.max(0, -Math.cos(phi)),
  )
  const top = 0.05 + 0.045 * Math.exp(-((phi + 0.35) ** 2) / 0.35 - (theta - 0.62) ** 2 / 0.2)
  let t = top + (0.011 - top) * sides
  t += 0.006 * Math.sin(8 * phi - 5.5 * theta + 0.6) * (1 - sides) * smooth(0.1, 0.4, theta)
  t -= 0.018 * Math.exp(-((phi - 0.52) ** 2) / 0.0022) * smooth(0.12, 0.4, theta) * (1 - smooth(0.82, 0.95, theta))
  return inside * t
}

const BEARDLINE: [number, number][] = [
  [0, 2.24],
  [0.22, 2.2],
  [0.5, 2.08],
  [0.8, 1.93],
  [1.05, 1.72],
  [1.18, 1.56],
  [1.28, 1.5],
]
function beard(theta: number, phi: number) {
  const a = Math.abs(phi)
  if (a > 1.32) return 0
  const line = table(BEARDLINE, a)
  const full = smooth(line, line + 0.06, theta) * smooth(1.32, 1.2, a) * smooth(2.78, 2.62, theta)
  const tash = smooth(1.95, 1.98, theta) * smooth(2.05, 2.02, theta) * smooth(0.3, 0.24, a)
  return Math.max(full, tash) * (0.008 + 0.003 * smooth(0.9, 0.2, a))
}

function browSDF(x: number, y: number, z: number) {
  let d = 1
  for (const s of [-1, 1]) {
    const pts = [
      [0.035, 0.078],
      [0.082, 0.094],
      [0.128, 0.08],
    ].map(([px, py]) => [s * px, py, faceZ(s * px, py) - 0.002])
    const zc = pts[1][2]
    const zz = zc + (z - zc) * 1.8
    d = Math.min(
      d,
      cone(x, y, zz, pts[0][0], pts[0][1], pts[0][2], pts[1][0], pts[1][1], pts[1][2], 0.012, 0.011),
      cone(x, y, zz, pts[1][0], pts[1][1], pts[1][2], pts[2][0], pts[2][1], pts[2][2], 0.011, 0.006),
    )
  }
  return d
}

function buildHeadParts() {
  return {
    face: sculpt(headSDF, [0, -0.06, 0.02], 0.36, 112, 160000),
    hair: shell(hair),
    beard: shell(beard, 200),
    brows: sculpt(browSDF, [0, 0.085, 0.2], 0.16, 80, 20000),
  }
}

function eyes(head: THREE.Object3D) {
  const out: THREE.Group[] = []
  for (const s of [-1, 1]) {
    const x = s * 0.083
    const y = 0.012
    const eye = group(head, x, y, faceZ(x, y) - 0.012)
    eye.rotation.y = s * 0.22
    place(eye, cached('eye-ball', () => new THREE.SphereGeometry(1, 32, 20)), mat(0xf3eee7, 0.25)).scale.set(0.034, 0.028, 0.02)
    place(eye, cached('eye-ball', () => new THREE.SphereGeometry(1, 32, 20)), mat(0x3b2416, 0.2), 0, -0.001, 0.012).scale.set(
      0.019,
      0.02,
      0.012,
    )
    place(eye, cached('eye-pupil', () => new THREE.SphereGeometry(1, 24, 16)), mat(0x0d0907, 0.15), 0, -0.001, 0.019).scale.set(
      0.009,
      0.0095,
      0.006,
    )
    place(eye, cached('eye-glint', () => new THREE.SphereGeometry(0.0045, 12, 8)), mat(0xffffff, 0.05), -0.006, 0.007, 0.024)
    const lash = place(
      eye,
      cached('eye-lash', () => new THREE.TorusGeometry(0.031, 0.0045, 8, 32, Math.PI * 0.92)),
      mat(0x161110, 0.6),
      0,
      -0.001,
      0.009,
    )
    lash.rotation.z = Math.PI * 0.04
    out.push(eye)
  }
  return out
}

function mouth(head: THREE.Object3D) {
  const y = -0.106
  const m = place(head, cached('mouth', () => new THREE.TorusGeometry(0.036, 0.0045, 8, 28, 1.75)), mat(0x5a2e24, 0.6), 0, y + 0.033, faceZ(0, y) - 0.005)
  m.rotation.set(-0.22, 0, -Math.PI / 2 - 0.875)
  m.castShadow = false
}

interface TorsoShape {
  hem: number
  long?: boolean
  offset?: number
  open?: boolean
  collar?: SDF
}

function torsoSDF(o: TorsoShape): SDF {
  return (x, y, z) => {
    let d = ellipsoid(x, y, z, 0, 0.69, 0, 0.185, 0.17, 0.125)
    d = smin(d, ellipsoid(x, y, z, 0, 0.545, 0.006, 0.172, 0.16, 0.125), 0.1)
    d = smin(d, cone(x, y, z, -0.16, 0.785, 0, 0.16, 0.785, 0, 0.068, 0.068), 0.08)
    if (o.long) d = smin(d, ellipsoid(x, y, z, 0, 0.36, 0, 0.18, 0.25, 0.132), 0.08)
    if (o.offset) d -= o.offset
    d = smax(d, -cone(x, y, z, 0, 0.8, -0.02, 0, 1.0, -0.02, 0.058, 0.058), 0.012)
    d = smax(d, o.hem - y, 0.012)
    if (o.collar) d = smin(d, o.collar(x, y, z), 0.012)
    if (o.open) d = smax(d, -roundBox(x, y, z, 0, 0.6, 0.2, 0.05, 0.32, 0.12, 0.01), 0.006)
    return d
  }
}
const henleyCollar: SDF = (x, y, z) =>
  Math.min(torusY(x, y, z, 0, 0.855, -0.012, 0.064, 0.016, 1.1), roundBox(x, y, z, 0, 0.775, 0.112, 0.02, 0.06, 0.012, 0.006))
const bandCollar: SDF = (x, y, z) =>
  Math.min(torusY(x, y, z, 0, 0.86, -0.012, 0.066, 0.017, 1.1), torusY(x, y, z, 0, 0.885, -0.014, 0.064, 0.015, 1.1))
const lapel: SDF = (x, y, z) =>
  Math.min(
    ...[-1, 1].map((s) => roundBox(x, y, z, s * 0.065, 0.79, 0.1, 0.028, 0.045, 0.012, 0.01)),
    torusY(x, y, z, 0, 0.858, -0.014, 0.07, 0.016, 1.15),
  )

const pelvisSDF: SDF = (x, y, z) => {
  let d = ellipsoid(x, y, z, 0, 0.45, 0, 0.165, 0.1, 0.122)
  for (const s of [-1, 1]) d = smin(d, cone(x, y, z, s * 0.082, 0.43, 0, s * 0.085, 0.33, 0, 0.08, 0.077), 0.04)
  return d
}
const legSDF =
  (cargo: number): SDF =>
  (x, y, z) => {
    let d = cone(x, y, z, 0, 0.02, 0, 0, -0.33, 0, 0.079, 0.064)
    d = smin(d, torusY(x, y, z, 0, -0.33, 0, 0.062, 0.011), 0.01)
    if (cargo) d = smin(d, roundBox(x, y, z, 0.068 * cargo, -0.12, 0, 0.022, 0.05, 0.045, 0.012), 0.012)
    return d
  }
const sleeveSDF =
  (len: number): SDF =>
  (x, y, z) => {
    const d = smin(sphere(x, y, z, 0, 0, 0, 0.075), cone(x, y, z, 0, -0.01, 0, 0, -len, 0, 0.072, 0.06), 0.04)
    return smin(d, torusY(x, y, z, 0, -len, 0, 0.058, 0.017), 0.012)
  }
const armSkinSDF: SDF = (x, y, z) => {
  let d = cone(x, y, z, 0, -0.12, 0, 0, -0.3, 0, 0.049, 0.042)
  d = smin(d, ellipsoid(x, y, z, 0, -0.35, 0.004, 0.034, 0.05, 0.042), 0.03)
  d = smin(d, ellipsoid(x, y, z, 0, -0.395, 0.01, 0.03, 0.035, 0.038), 0.02)
  d = smin(d, cone(x, y, z, 0, -0.335, 0.03, 0, -0.375, 0.052, 0.015, 0.013), 0.014)
  return d
}
const sneakerSDF: SDF = (x, y, z) => {
  let d = ellipsoid(x, y, z, 0, -0.372, 0.04, 0.056, 0.048, 0.1)
  d = smin(d, ellipsoid(x, y, z, 0, -0.36, -0.03, 0.052, 0.058, 0.06), 0.04)
  return smax(d, -0.404 - y, 0.006)
}
const soleSDF: SDF = (x, y, z) => roundBox(x, y, z, 0, -0.407, 0.022, 0.058, 0.016, 0.118, 0.014)
const bootSDF: SDF = (x, y, z) => {
  let d = ellipsoid(x, y, z, 0, -0.37, 0.04, 0.058, 0.052, 0.1)
  d = smin(d, cone(x, y, z, 0, -0.38, -0.02, 0, -0.27, -0.01, 0.062, 0.066), 0.04)
  return smax(d, -0.404 - y, 0.006)
}
const sandalSDF: SDF = (x, y, z) =>
  Math.min(
    roundBox(x, y, z, 0, -0.41, 0.02, 0.055, 0.012, 0.115, 0.01),
    torusY(x, y, z, 0, -0.39, 0.065, 0.042, 0.009, 0.6),
    torusY(x, y, z, 0, -0.375, -0.005, 0.047, 0.009, 0.75),
  )
const footSDF: SDF = (x, y, z) =>
  smin(ellipsoid(x, y, z, 0, -0.388, 0.04, 0.045, 0.026, 0.092), cone(x, y, z, 0, -0.38, -0.02, 0, -0.3, -0.01, 0.042, 0.046), 0.03)

const geo = new Map<string, THREE.BufferGeometry>()
function cached(key: string, make: () => THREE.BufferGeometry) {
  let found = geo.get(key)
  if (!found) {
    found = make()
    geo.set(key, found)
  }
  return found
}
let headParts: ReturnType<typeof buildHeadParts> | undefined

const shoes = {
  sneakers: (hip: THREE.Object3D) => {
    place(hip, cached('sneaker', () => sculpt(sneakerSDF, [0, -0.36, 0.02], 0.14, 56)), mat(0xf2f0eb, 0.6))
    place(hip, cached('sole', () => sculpt(soleSDF, [0, -0.4, 0.02], 0.14, 56)), mat(0xd3cdc3, 0.85))
  },
  sandals: (hip: THREE.Object3D) => {
    place(hip, cached('foot', () => sculpt(footSDF, [0, -0.36, 0.02], 0.14, 56)), mat(SKIN, 0.55, 0.15))
    place(hip, cached('sandal', () => sculpt(sandalSDF, [0, -0.38, 0.02], 0.14, 64)), mat(0x744b2d, 0.6))
  },
  boots: (hip: THREE.Object3D) => {
    place(hip, cached('boot', () => sculpt(bootSDF, [0, -0.34, 0.02], 0.14, 56)), mat(0x6e482d, 0.7))
    place(hip, cached('sole', () => sculpt(soleSDF, [0, -0.4, 0.02], 0.14, 56)), mat(0x2f241d, 0.9))
  },
}

interface OutfitSpec {
  top: number
  pants: number
  sleeve: number
  sleeveColor?: number
  feet: (hip: THREE.Object3D) => void
  cargo?: boolean
  torso: TorsoShape
  over?: TorsoShape
  overColor?: number
  buttons?: { count: number; y: number; z: number; step: number; tilt: number; size: number; color: number }
}

const OUTFITS: Record<Outfit, OutfitSpec> = {
  everyday: {
    top: 0x6b7550,
    pants: 0x2e3a55,
    sleeve: 0.2,
    feet: shoes.sneakers,
    torso: { hem: 0.43, collar: henleyCollar },
    buttons: { count: 3, y: 0.81, z: 0.126, step: 0.032, tilt: 0.002, size: 0.009, color: 0xe3dccb },
  },
  weekend: {
    top: 0x34497a,
    pants: 0xc9b48d,
    sleeve: 0.29,
    feet: shoes.sandals,
    torso: { hem: 0.2, long: true, collar: bandCollar },
    buttons: { count: 4, y: 0.82, z: 0.124, step: 0.04, tilt: 0.003, size: 0.008, color: 0xe8dcc1 },
  },
  gardening: {
    top: 0x9b9d9f,
    pants: 0x5d5a47,
    sleeve: 0.18,
    sleeveColor: 0x8a4334,
    feet: shoes.boots,
    cargo: true,
    torso: { hem: 0.44 },
    over: { hem: 0.4, offset: 0.012, open: true, collar: lapel },
    overColor: 0x8a4334,
  },
}

function character(key: Outfit) {
  const o = OUTFITS[key]
  const root = new THREE.Group()
  const body = group(root)
  const long = !!o.torso.long
  place(body, cached(`torso-${key}`, () => sculpt(torsoSDF(o.torso), [0, long ? 0.5 : 0.62, 0], long ? 0.42 : 0.32, long ? 104 : 96)), mat(o.top, 0.92, 0.4))
  const over = o.over
  if (over) place(body, cached(`over-${key}`, () => sculpt(torsoSDF(over), [0, 0.6, 0], 0.33, 96)), mat(o.overColor ?? o.top, 0.95, 0.5))
  if (o.buttons) {
    const { count, y, z, step, tilt, size, color } = o.buttons
    for (let k = 0; k < count; k++)
      place(body, cached(`button-${size}`, () => new THREE.SphereGeometry(size, 12, 8)), mat(color, 0.3), 0, y - k * step, z - k * tilt)
  }
  place(body, cached('pelvis', () => sculpt(pelvisSDF, [0, 0.42, 0], 0.2, 64)), mat(o.pants, 0.95, 0.3))

  const neck = group(body, 0, 0.86, 0)
  const head = group(neck, 0, 0.27, 0)
  const parts = (headParts ??= buildHeadParts())
  place(head, parts.face, mat(SKIN, 0.55, 0.15))
  place(head, parts.hair, mat(HAIR, 0.42))
  const beardMesh = place(head, parts.beard, mat(BEARD, 0.9))
  place(head, parts.brows, mat(HAIR, 0.7))
  const eyeGroups = eyes(head)
  mouth(head)

  const arms = [-1, 1].map((s) => {
    const shoulder = group(body, s * 0.205, 0.775, 0)
    shoulder.rotation.z = s * 0.1
    place(shoulder, cached(`sleeve-${o.sleeve}`, () => sculpt(sleeveSDF(o.sleeve), [0, -0.13, 0], 0.24, 76)), mat(o.sleeveColor ?? o.top, 0.92, 0.4))
    place(shoulder, cached('arm', () => sculpt(armSkinSDF, [0, -0.26, 0.01], 0.17, 72)), mat(SKIN, 0.55, 0.15))
    return { shoulder, hand: group(shoulder, 0, -0.39, 0.03) }
  })
  const watch = place(arms[1].shoulder, cached('watch', () => new THREE.TorusGeometry(0.046, 0.009, 10, 32)), mat(0x2b2724, 0.35), 0, -0.29, 0)
  watch.rotation.x = Math.PI / 2
  place(arms[1].shoulder, cached('watch-face', () => new THREE.CylinderGeometry(0.018, 0.018, 0.008, 24)), mat(0xd9d4cb, 0.2), 0.045, -0.29, 0).rotation.z =
    Math.PI / 2

  const legs = [-1, 1].map((s) => {
    const hip = group(root, s * 0.085, 0.41, 0)
    const side = o.cargo ? s : 0
    place(hip, cached(`leg-${side}`, () => sculpt(legSDF(side), [0, -0.16, 0], 0.22, 64)), mat(o.pants, 0.95, 0.3))
    o.feet(hip)
    return hip
  })

  const can = group(arms[0].hand, 0, -0.02, 0.06)
  place(can, cached('can-body', () => new THREE.CylinderGeometry(0.07, 0.078, 0.15, 32)), mat(0x5d8f7b, 0.35), 0, -0.07, 0.02)
  place(can, cached('can-handle', () => new THREE.TorusGeometry(0.055, 0.011, 10, 28, Math.PI)), mat(0x4c7a68, 0.35), 0, 0.02, 0.02)
  place(can, cached('can-spout', () => new THREE.CylinderGeometry(0.009, 0.018, 0.2, 14)), mat(0x5d8f7b, 0.35), 0, -0.05, 0.13).rotation.x = 1.05

  return { root, body, neck, arms, legs, eyes: eyeGroups, beard: beardMesh, can }
}

const dropGeo = new THREE.SphereGeometry(0.011, 8, 6)
const dropMat = new THREE.MeshStandardMaterial({ color: 0x9ad3ff, roughness: 0.2, transparent: true, opacity: 0.85 })

export interface HeroOptions {
  outfit: Outfit
  beard: boolean
}

export function buildHero({ outfit, beard }: HeroOptions) {
  const rig = character(outfit)
  const { root, body, neck, arms, legs, can } = rig
  rig.beard.visible = beard
  let state: AnimState = initialAnim()
  let t = 0
  let blinkAt = 1 + Math.random() * 3
  const drops: { mesh: THREE.Mesh; v: THREE.Vector3 }[] = []
  const spout = new THREE.Vector3()

  return {
    object: root,
    play(pose: Pose) {
      state = play(state, pose)
    },
    update(dt: number) {
      t += dt
      state = advance(state, dt)
      const mix = weights(state)
      const j = blendPose(mix, t)
      body.position.y = j.bodyY
      body.rotation.x = j.bodyX
      neck.rotation.set(j.neckX, j.neckY, j.neckZ)
      legs[0].rotation.x = j.legL
      legs[1].rotation.x = j.legR
      arms[0].shoulder.rotation.x = j.armLX
      arms[0].shoulder.rotation.z = j.armLZ
      arms[1].shoulder.rotation.x = j.armRX
      can.rotation.x = j.canX
      can.visible = (mix.wave ?? 0) < 0.5

      const since = t - blinkAt
      if (since > 0.13) blinkAt = t + 2.5 + Math.random() * 3
      for (const eye of rig.eyes) eye.scale.y = since > 0 && since < 0.13 ? 0.1 : 1

      if ((mix.water ?? 0) > 0.7 && Math.random() < dt * 25) {
        const mesh = new THREE.Mesh(dropGeo, dropMat)
        root.updateMatrixWorld()
        can.localToWorld(spout.set(0, -0.12, 0.23))
        root.worldToLocal(mesh.position.copy(spout))
        root.add(mesh)
        drops.push({ mesh, v: new THREE.Vector3(0, -0.2, 0.5) })
      }
      for (let i = drops.length - 1; i >= 0; i--) {
        const drop = drops[i]
        drop.v.y -= 3 * dt
        drop.mesh.position.addScaledVector(drop.v, dt)
        if (drop.mesh.position.y < 0.01) {
          root.remove(drop.mesh)
          drops.splice(i, 1)
        }
      }
    },
  }
}

export type Hero = ReturnType<typeof buildHero>
