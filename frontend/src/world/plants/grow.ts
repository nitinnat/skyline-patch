import * as THREE from 'three'
import { FOLIAGE } from '../palette'
import type { Ctx } from './recipe'
import { type Builder, dirFrom, type Finish, leaf, type LeafSpec, orient, palmLeaf, type PalmSpec, pointOn, stem, tangentOn, v3 } from './kit'
import { cotyledons, seedlingStem } from './parts'

export type Path = THREE.Vector3[]

export interface BranchSpec {
  height: number
  spread: number
  lean?: number
  wobble?: number
  base?: number
  yaw?: number
  rise?: number
}

export function branches(c: Ctx, n: number, { height, spread, lean = 0.6, wobble = 0.08, base = 0.02, yaw = 0, rise = 0.9 }: BranchSpec): Path[] {
  return Array.from({ length: n }, (_, k) => {
    const a = yaw + (k / n) * Math.PI * 2 + (c.rand() - 0.5) * 0.8
    const h = height * (0.7 + c.rand() * 0.3) * (k === 0 && n > 2 ? 1.08 : 1)
    const r = spread * 0.5 * (n === 1 ? 0.1 : 0.5 + c.rand() * 0.5)
    const out = v3(Math.sin(a), 0, Math.cos(a))
    return [0, 0.25, 0.5, 0.75, 1].map((t) =>
      out
        .clone()
        .multiplyScalar(base + r * t ** lean)
        .add(v3((c.rand() - 0.5) * wobble * t, h * t ** rise, (c.rand() - 0.5) * wobble * t)),
    )
  })
}

export function drawPaths(b: Builder, paths: Path[], r0: number, r1: number, color: string, sides = 5) {
  for (const p of paths) stem(b, p, r0, r1, color, sides)
}

export interface AlongSpec {
  count: number
  from?: number
  to?: number
  opposite?: boolean
  pitch?: number
  forward?: number
  roll?: number
  size: (t: number) => number
  twist?: number
}

export function along(c: Ctx, path: Path, spec: AlongSpec, place: Place) {
  const { count, from = 0.15, to = 1, opposite = false, pitch = 0.4, forward = 0.35, size, twist = 2.4 } = spec
  const curve = new THREE.CatmullRomCurve3(path)
  const normal = new THREE.Vector3()
  const binormal = new THREE.Vector3()
  for (let k = 0; k < count; k++) {
    const t = count === 1 ? to : Math.min(to, from + ((to - from) * k) / (count - 1))
    const p = curve.getPointAt(t)
    const tangent = curve.getTangentAt(t)
    normal.set(0, 1, 0).cross(tangent)
    if (normal.lengthSq() < 1e-4) normal.set(1, 0, 0)
    normal.normalize()
    binormal.crossVectors(tangent, normal).normalize()
    const sides = opposite ? [0, Math.PI] : [0]
    for (const s of sides) {
      const phi = (opposite ? (k % 2) * (Math.PI / 2) : k * twist) + s + (c.rand() - 0.5) * 0.4
      const dir = normal
        .clone()
        .multiplyScalar(Math.cos(phi))
        .addScaledVector(binormal, Math.sin(phi))
        .addScaledVector(tangent, forward)
      dir.y += pitch
      place(p, dir.normalize(), size(t), t, k)
    }
  }
}

export type Place = (origin: THREE.Vector3, dir: THREE.Vector3, size: number, t: number, k: number) => void

export const leafAt =
  (b: Builder, spec: LeafSpec, finish: Finish = 'matte'): Place =>
  (origin, dir, size) =>
    b.add(leaf(spec), orient(origin, dir, 0, size), finish)

export const palmAt =
  (b: Builder, spec: PalmSpec, finish: Finish = 'matte'): Place =>
  (origin, dir, size) =>
    b.add(palmLeaf(spec), orient(origin, dir, 0, size), finish)

export function sprout(
  b: Builder,
  place: Place,
  { height = 0.15, size = 0.07, cotyledon = '#86c35a', leaves = 2, pitch = 0.75 }: { height?: number; size?: number; cotyledon?: string; leaves?: number; pitch?: number } = {},
) {
  const top = seedlingStem(b, height)
  cotyledons(b, top.clone().add(v3(0, -0.015, 0)), size * 0.85, cotyledon)
  for (let k = 0; k < leaves; k++) place(top, dirFrom((k * Math.PI * 2) / leaves + 0.8, pitch), size, 1, k)
  return top
}

export const tipOf = (path: Path) => path[path.length - 1]
export const upOf = (path: Path) => tangentOn(path, 1)
export { pointOn }

export function tones(c: Ctx) {
  if (c.foliage === 'autumn') return [0, 1, 2].map(() => FOLIAGE.autumn[Math.floor(c.rand() * FOLIAGE.autumn.length)])
  const base = new THREE.Color(c.leaf)
  return [0, -0.05, 0.05].map((d) => `#${base.clone().offsetHSL((c.rand() - 0.5) * 0.01, 0, d).getHexString()}`)
}
