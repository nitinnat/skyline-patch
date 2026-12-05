import * as THREE from 'three'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'

export type SDF = (x: number, y: number, z: number) => number
export type Vec3 = [number, number, number]

export const len3 = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z)
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const smooth = (e0: number, e1: number, v: number) => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
export const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)

export function ellipsoid(px: number, py: number, pz: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) {
  const x = px - cx
  const y = py - cy
  const z = pz - cz
  const k0 = len3(x / rx, y / ry, z / rz)
  const k1 = len3(x / (rx * rx), y / (ry * ry), z / (rz * rz))
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1
}

export function cone(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r1: number,
  r2: number,
) {
  const pax = px - ax
  const pay = py - ay
  const paz = pz - az
  const bax = bx - ax
  const bay = by - ay
  const baz = bz - az
  const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1)
  return len3(pax - bax * h, pay - bay * h, paz - baz * h) - (r1 + (r2 - r1) * h)
}

export const sphere = (px: number, py: number, pz: number, cx: number, cy: number, cz: number, r: number) =>
  len3(px - cx, py - cy, pz - cz) - r

export function torusY(px: number, py: number, pz: number, cx: number, cy: number, cz: number, R: number, r: number, sz = 1) {
  const q = Math.sqrt((px - cx) ** 2 + ((pz - cz) / sz) ** 2) - R
  return Math.sqrt(q * q + (py - cy) ** 2) - r
}

export function roundBox(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number,
  r: number,
) {
  const qx = Math.abs(px - cx) - hx + r
  const qy = Math.abs(py - cy) - hy + r
  const qz = Math.abs(pz - cz) - hz + r
  return len3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r
}

const dummy = new THREE.MeshBasicMaterial()

export function sculpt(sdf: SDF, [cx, cy, cz]: Vec3, half: number, res: number, maxPoly = 120000) {
  const mc = new MarchingCubes(res, dummy, false, false, maxPoly)
  mc.isolation = 0
  const field = mc.field
  const hs = res / 2
  for (let z = 0; z < res; z++) {
    const pz = cz + ((z - hs) / hs) * half
    for (let y = 0; y < res; y++) {
      const py = cy + ((y - hs) / hs) * half
      for (let x = 0; x < res; x++) field[x + y * res + z * res * res] = -sdf(cx + ((x - hs) / hs) * half, py, pz)
    }
  }
  mc.update()
  const n = mc.count
  const pos = mc.positionArray.slice(0, n * 3)
  const nor = mc.normalArray.slice(0, n * 3)
  for (let i = 0; i < n; i++) {
    pos[i * 3] = pos[i * 3] * half + cx
    pos[i * 3 + 1] = pos[i * 3 + 1] * half + cy
    pos[i * 3 + 2] = pos[i * 3 + 2] * half + cz
    const l = len3(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1
    nor[i * 3] /= l
    nor[i * 3 + 1] /= l
    nor[i * 3 + 2] /= l
  }
  mc.geometry.dispose()
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  return g
}
