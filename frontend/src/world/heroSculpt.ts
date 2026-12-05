import * as THREE from 'three'
import { clamp, cone, ellipsoid, roundBox, type SDF, sculpt, smax, smin, smooth, sphere, torusY } from './sculpt'
import type { Outfit } from './types'

const CENTRE = [0, 0.035, -0.012] as const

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

function shell(thickness: (theta: number, phi: number) => number, segments = 220) {
  const geometry = new THREE.SphereGeometry(1, segments, Math.round(segments * 0.78))
  geometry.deleteAttribute('uv')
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

const TORSOS: Record<Outfit, TorsoShape> = {
  everyday: { hem: 0.43, collar: henleyCollar },
  weekend: { hem: 0.2, long: true, collar: bandCollar },
  gardening: { hem: 0.44 },
}
export const SLEEVES: Record<Outfit, number> = { everyday: 0.2, weekend: 0.29, gardening: 0.18 }

export function sculptHero() {
  const parts: Record<string, THREE.BufferGeometry> = {
    face: sculpt(headSDF, [0, -0.06, 0.02], 0.36, 112, 160000),
    brows: sculpt(browSDF, [0, 0.085, 0.2], 0.16, 80, 20000),
  }
  for (const key of ['everyday', 'weekend', 'gardening'] as const) {
    const long = !!TORSOS[key].long
    parts[`torso-${key}`] = sculpt(torsoSDF(TORSOS[key]), [0, long ? 0.5 : 0.62, 0], long ? 0.42 : 0.32, long ? 96 : 88)
    parts[`sleeve-${key}`] = sculpt(sleeveSDF(SLEEVES[key]), [0, -0.13, 0], 0.24, 60)
  }
  parts['over-gardening'] = sculpt(torsoSDF({ hem: 0.4, offset: 0.012, open: true, collar: lapel }), [0, 0.6, 0], 0.33, 88)
  parts.pelvis = sculpt(pelvisSDF, [0, 0.42, 0], 0.2, 54)
  parts.arm = sculpt(armSkinSDF, [0, -0.26, 0.01], 0.17, 60)
  for (const side of [0, -1, 1]) parts[`leg-${side}`] = sculpt(legSDF(side), [0, -0.16, 0], 0.22, 52)
  parts.sneaker = sculpt(sneakerSDF, [0, -0.36, 0.02], 0.14, 46)
  parts.sole = sculpt(soleSDF, [0, -0.4, 0.02], 0.14, 44)
  parts.foot = sculpt(footSDF, [0, -0.36, 0.02], 0.14, 46)
  parts.sandal = sculpt(sandalSDF, [0, -0.38, 0.02], 0.14, 52)
  parts.boot = sculpt(bootSDF, [0, -0.34, 0.02], 0.14, 46)
  parts.hair = shell(hair)
  parts.beard = shell(beard, 200)
  return { parts, anchors: { eyeZ: faceZ(0.083, 0.012), mouthZ: faceZ(0, -0.106) } }
}
