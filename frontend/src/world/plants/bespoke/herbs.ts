import type * as THREE from 'three'
import { along, type BranchSpec, branches, drawPaths, leafAt, sprout, tipOf, tones, upOf } from '../grow'
import { at, blob, type Builder, cylGeo, dirFrom, facing, leaf, type LeafSpec, orient, palmLeaf, type PalmSpec, stem, v3 } from '../kit'
import { cluster, compoundLeaf, podFruit, spike, starFlower } from '../parts'
import type { Ctx, Recipe } from '../recipe'
import { countFor } from '../stage'

function herbBush(b: Builder, c: Ctx, n: number, stemColor: string, spec: Partial<BranchSpec> = {}) {
  const paths = branches(c, n, { height: c.H * 0.92, spread: c.W * 0.8, lean: 0.6, base: 0.01, ...spec })
  drawPaths(b, paths, 0.009, 0.004, stemColor)
  return paths
}

const tipSpikes = (b: Builder, paths: THREE.Vector3[][], color: string, size: number, whorls = 9, floret = 0.12, stalk = '#5d7a3a') => {
  for (const path of paths) spike(b, facing(tipOf(path), upOf(path).setY(1.5).normalize()), { color, size }, whorls, floret, stalk)
}

export const tulsi: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.56, teeth: 8, tooth: 0.12, fold: 0.28, curl: 0.12, vein: 0.14, segs: [10, 4] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, spec(c.leaf)))
  stem(b, [v3(0, 0, 0), v3(0.005, c.H * 0.12, 0)], 0.02, 0.016, '#6a5040', 6)
  const paths = herbBush(b, c, 7, '#6a5545').map((p) => p.map((q) => q.add(v3(0, c.H * 0.08, 0))))
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(8, c.density, c.style.leafiness), opposite: true, size: (t) => c.W * 0.26 * (1 - 0.35 * t), pitch: 0.15, forward: 0.2, from: 0.15 }, leafAt(b, spec(leafTones[i % 3])))
  if (c.bloom) tipSpikes(b, paths, c.flower, c.H * 0.28, 11, 0.09, '#6a4a5a')
}

export const basil: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.66, fold: 0.06, cup: 0.22, curl: -0.02, vein: 0.16, tip: 0.07, segs: [10, 6] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, spec(c.leaf), 'waxy'), { size: 0.075 })
  const paths = herbBush(b, c, 6, '#6a9a45', { lean: 0.7, rise: 1 })
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries()) {
    along(c, path, { count: countFor(5, c.density, c.style.leafiness), opposite: true, size: (t) => c.W * 0.44 * (1 - 0.4 * t), pitch: 0.1, forward: 0.15, from: 0.15 }, leafAt(b, spec(leafTones[i % 3]), 'waxy'))
    if (!c.bloom) for (let k = 0; k < 4; k++) b.add(leaf(spec(leafTones[2])), orient(tipOf(path), dirFrom(k * 1.57 + i, 1.0), 0, c.W * 0.16), 'waxy')
  }
  if (c.bloom) tipSpikes(b, paths, c.flower, c.H * 0.25, 7, 0.14)
}

export const mint: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.62, teeth: 9, tooth: 0.14, fold: 0.22, curl: 0.08, wave: 0.03, waves: 6, vein: 0.2, segs: [10, 5] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, spec(c.leaf)), { size: 0.06 })
  const paths = herbBush(b, c, 12, '#6a7a45', { spread: c.W, lean: 0.45, rise: 1.2, height: c.H * 0.8 })
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(7, c.density, c.style.leafiness), opposite: true, size: (t) => c.W * 0.24 * (1 - 0.3 * t), pitch: 0.15, forward: 0.15, from: 0.1 }, leafAt(b, spec(leafTones[i % 3])))
  if (c.bloom) tipSpikes(b, paths.slice(0, 6), c.flower, c.H * 0.22, 6, 0.16)
}

export const coriander: Recipe = (b, c) => {
  const lobe = (color: string): PalmSpec => ({ color, outline: 'scallop', lobes: 7, depth: 0.22, cup: 0.08, curl: 0.05, segs: [6, 20] })
  const sprig = (origin: THREE.Vector3, dir: THREE.Vector3, size: number, color: string) => {
    for (const [yaw, s] of [
      [0, 1],
      [-0.9, 0.8],
      [0.9, 0.8],
    ])
      b.add(palmLeaf(lobe(color)), orient(origin, dir.clone().applyAxisAngle(v3(0, 1, 0), yaw), 0, size * s))
  }
  if (c.stage === 'seedling') {
    const top = sprout(b, () => {}, { leaves: 0, size: 0.1, cotyledon: '#8fc860' })
    sprig(top, dirFrom(1.4, 0.6), 0.04, c.leaf)
    return
  }
  const leafTones = tones(c.leaf, c)
  const rosette = c.bloom ? 0.6 : 1
  const count = countFor(14, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const yaw = k * 2.4
    const reach = c.W * 0.42 * rosette * (0.6 + c.rand() * 0.4)
    const end = dirFrom(yaw, 0).multiplyScalar(reach).setY(c.H * 0.55 * rosette * (0.6 + c.rand() * 0.5))
    stem(b, [v3(0, 0, 0), dirFrom(yaw, 0).multiplyScalar(reach * 0.25).setY(end.y * 0.6), end], 0.005, 0.003, '#7aa850', 4)
    sprig(end, dirFrom(yaw, 0.25), c.W * 0.2 * rosette, leafTones[k % 3])
  }
  if (!c.bloom) return
  const tall = herbBush(b, c, 4, '#86a85a', { lean: 0.9, spread: c.W * 0.5 })
  for (const path of tall) {
    along(c, path, { count: 5, from: 0.3, to: 0.85, size: () => c.W * 0.1, pitch: 0.4 }, leafAt(b, { color: c.leaf, profile: 'needle', aspect: 0.08, curl: 0.1, segs: [5, 1] }))
    cluster(b, facing(tipOf(path), v3(0, 1, 0)), { color: c.flower, size: 0.09, petals: 5 }, 10, 0.25)
  }
}

export const spinach: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'obovate', aspect: 0.6, fold: 0.25, cup: 0.05, curl: 0.25, wave: 0.02, waves: 4, vein: 0.2, stalk: 0.32, segs: [14, 6] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, { ...spec(c.leaf), stalk: 0.2 }, 'waxy'), { size: 0.08, cotyledon: '#7fbf55' })
  const leafTones = tones(c.leaf, c)
  const count = countFor(c.bloom ? 16 : 13, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const inner = k / count
    b.add(leaf(spec(leafTones[k % 3])), orient(v3(0, 0.01, 0), dirFrom(k * 2.4, 0.75 + inner * 0.5), 0, Math.max(c.H, c.W * 0.5) * (0.95 - inner * 0.4)), 'waxy')
  }
}

export const fenugreek: Recipe = (b, c) => {
  const leaflet = (color: string): LeafSpec => ({ color, profile: 'obovate', aspect: 0.75, fold: 0.15, curl: 0.04, segs: [6, 3] })
  const tri = (origin: THREE.Vector3, dir: THREE.Vector3, size: number, color: string) =>
    compoundLeaf(b, orient(origin, dir), { length: size * 0.3, pairs: 1, leaflet: leaflet(color), size, droop: 0.05, spread: 0.9, grow: 0 })
  if (c.stage === 'seedling') return void sprout(b, (o, d, s) => tri(o, d, s * 0.6, c.leaf), { size: 0.07, height: 0.12 })
  const paths = herbBush(b, c, 9, '#7aa050', { lean: 0.9, spread: c.W * 0.6, rise: 1 })
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(6, c.density, c.style.leafiness), size: () => c.W * 0.12, pitch: 0.3, forward: 0.4, from: 0.2 }, (p, d, s, t, k) => {
      tri(p, d, s, leafTones[(i + k) % 3])
      if (!c.bloom || t < 0.4) return
      if (k % 2) starFlower(b, facing(p.clone().addScaledVector(d, 0.01), d), { color: c.flower, size: 0.018, petals: 5, reflex: -0.1 })
      else podFruit(b, facing(p, d.clone().setY(1.2).normalize()).multiply(at(v3(), 1, 0, Math.PI)), c.fruit(0.5), 0.12, 0.008, 0.3, 1, 5)
    })
}

export const rosemary: Recipe = (b, c) => {
  const needle = (color: string): LeafSpec => ({ color, profile: 'needle', aspect: 0.16, fold: 0.6, curl: -0.08, vein: 0.3, tip: 0.04, segs: [5, 2] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, needle(c.leaf)), { size: 0.05, leaves: 6, pitch: 0.9 })
  const paths = herbBush(b, c, 11, '#5f6a4a', { lean: 1.2, spread: c.W * 0.75, rise: 1 })
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(60, c.density, c.style.leafiness), from: 0.08, size: (t) => 0.11 * (1 - 0.35 * t), pitch: 0.5, forward: 0.5, twist: 2.4 }, leafAt(b, needle(leafTones[i % 3])))
  if (!c.bloom) return
  for (const path of paths)
    along(c, path, { count: 5, from: 0.5, to: 0.95, size: () => 0.015, pitch: 0.2 }, (p, d) => blob(b, p.clone().addScaledVector(d, 0.02), v3(0.014, 0.012, 0.014), c.flower, 'petal', 8))
}

export const thyme: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'elliptic', aspect: 0.5, fold: 0.3, curl: 0.04, segs: [5, 2] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, spec(c.leaf)), { size: 0.04, leaves: 4 })
  const paths = branches(c, 24, { height: c.H * 0.9, spread: c.W * 1.1, lean: 0.3, base: 0.01, rise: 1.6, wobble: 0.05 })
  drawPaths(b, paths, 0.005, 0.003, '#7a6650')
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(16, c.density, c.style.leafiness), opposite: true, from: 0.15, size: () => 0.05, pitch: 0.3, forward: 0.25 }, leafAt(b, spec(leafTones[i % 3])))
  if (!c.bloom) return
  for (const path of paths) {
    const tip = tipOf(path)
    for (let k = 0; k < 6; k++) blob(b, tip.clone().add(dirFrom(k * 1.6, 0.6).multiplyScalar(0.016)), v3(0.014, 0.014, 0.014), c.flower, 'petal', 6)
  }
}

export const oregano: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.75, fold: 0.2, curl: 0.06, vein: 0.15, segs: [8, 4] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, spec(c.leaf)), { size: 0.05 })
  const paths = branches(c, 14, { height: c.H * 0.6, spread: c.W, lean: 0.4, base: 0.01, rise: 1.3 })
  drawPaths(b, paths, 0.006, 0.003, '#7a5a4a')
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(8, c.density, c.style.leafiness), opposite: true, from: 0.1, size: () => c.W * 0.15, pitch: 0.2, forward: 0.2 }, leafAt(b, spec(leafTones[i % 3])))
  if (!c.bloom) return
  const tall = herbBush(b, c, 4, '#7a5a4a', { lean: 0.9, spread: c.W * 0.5 })
  for (const path of tall) cluster(b, facing(tipOf(path), v3(0, 1, 0)), { color: c.flower, size: 0.08, petals: 4 }, 12, 0.22)
}

export const lemongrass: Recipe = (b, c) => {
  const blade = (color: string): LeafSpec => ({ color, profile: 'linear', aspect: 0.055, fold: 0.6, curl: 0.55, vein: 0.12, tip: 0.1, segs: [16, 2] })
  const count = c.stage === 'seedling' ? 5 : countFor(26, c.density, c.style.leafiness)
  const H = c.stage === 'seedling' ? 0.3 : c.H
  const leafTones = tones(c.leaf, c)
  for (let k = 0; k < count; k++) {
    const yaw = k * 2.4
    const r = 0.012 + 0.04 * Math.sqrt(k / count) * (c.stage === 'seedling' ? 0.4 : 1)
    const base = dirFrom(yaw, 0).multiplyScalar(r)
    b.add(cylGeo(8), at(base, v3(0.016, H * 0.18, 0.016), 0, Math.cos(yaw) * 0.05, Math.sin(yaw) * 0.05), 'waxy', '#d8d0a0')
    b.add(leaf(blade(leafTones[k % 3])), orient(base.clone().setY(H * 0.15), dirFrom(yaw, 1.25 - (k % 4) * 0.08), 0, H * (0.9 + c.rand() * 0.3)))
  }
}
