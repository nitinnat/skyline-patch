import * as THREE from 'three'
import { along, branches, drawPaths, leafAt, palmAt, sprout, tipOf, tones, upOf } from '../grow'
import { at, blob, type Builder, coneGeo, dirFrom, facing, leaf, type LeafSpec, orient, palmLeaf, revolve, stem, v3 } from '../kit'
import { cluster, compoundLeaf, flatFlower, pom, radialPetals, recolor, rose as roseBloom, sepals, spike, starFlower, trumpet } from '../parts'
import type { Ctx, Recipe } from '../recipe'
import { countFor } from '../stage'

function shrub(b: Builder, c: Ctx, n: number, color: string, spec: { lean?: number; spread?: number; rise?: number; height?: number } = {}) {
  const paths = branches(c, n, { height: c.H * (spec.height ?? 0.95), spread: c.W * (spec.spread ?? 0.85), lean: spec.lean ?? 0.6, base: 0.01, rise: spec.rise ?? 0.9 })
  drawPaths(b, paths, 0.012, 0.005, color)
  return paths
}

const outward = (path: THREE.Vector3[]) => upOf(path).add(tipOf(path).clone().setY(0).multiplyScalar(0.8)).normalize()

export const hibiscus: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.62, teeth: 7, tooth: 0.1, fold: 0.15, curl: 0.12, vein: 0.12, segs: [10, 5] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, spec(c.leaf), 'gloss'), { size: 0.08 })
  const paths = shrub(b, c, 8, '#6a5a40', { lean: 0.5 })
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(12, c.density, c.style.leafiness), from: 0.1, size: () => c.W * 0.27, pitch: 0.15, forward: 0.25 }, leafAt(b, spec(leafTones[i % 3]), 'gloss'))
  if (!c.bloom) return
  for (const [i, path] of paths.entries()) {
    if (i % 4 === 3) continue
    const dir = outward(path)
    const m = facing(tipOf(path).clone().addScaledVector(dir, 0.02), dir, 1, i)
    radialPetals(b, m, { color: c.flower, profile: 'obovate', aspect: 1.05, fold: 0.05, cup: 0.12, curl: 0.06, wave: 0.03, waves: 3, vein: 0.06, tip: 0.04, segs: [8, 6] }, 5, 0.2, 0.4, i)
    blob(b, v3(0, 0.01, 0).applyMatrix4(m), v3(0.035, 0.015, 0.035), new THREE.Color(c.flower).offsetHSL(0, 0, -0.18), 'petal', 8)
    const tip = v3(0, 0.2, 0).applyMatrix4(m)
    stem(b, [v3(0, 0, 0).applyMatrix4(m), tip], 0.006, 0.004, new THREE.Color(c.flower).offsetHSL(0, -0.1, 0.1).getStyle(), 5)
    blob(b, tip, v3(0.014, 0.014, 0.014), '#f2d040', 'petal', 6)
  }
}

export const jasmine: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.58, fold: 0.18, curl: 0.08, vein: 0.1, segs: [8, 4] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, spec(c.leaf), 'gloss'), { size: 0.07 })
  const paths = shrub(b, c, 9, '#6a6a45', { lean: 0.5 })
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(9, c.density, c.style.leafiness), opposite: true, from: 0.1, size: () => c.W * 0.2, pitch: 0.15, forward: 0.25 }, leafAt(b, spec(leafTones[i % 3]), 'gloss'))
  if (!c.bloom) return
  for (const [i, path] of paths.entries()) {
    const tip = tipOf(path)
    for (let k = 0; k < 4; k++) {
      const dir = dirFrom(k * 1.6 + i, 0.9)
      const p = tip.clone().addScaledVector(dir, 0.05)
      if (k === 3) {
        blob(b, p, v3(0.016, 0.03, 0.016), '#f6f2e8', 'petal', 8)
        continue
      }
      const m = facing(p, dir, 1, k)
      starFlower(b, m, { color: c.flower, size: 0.06, petals: 7, reflex: 0.05, pitch: 0.2 })
      radialPetals(b, m, { color: c.flower, profile: 'elliptic', aspect: 0.5, cup: 0.3, fold: 0, curl: -0.05, segs: [5, 3] }, 5, 0.04, 0.8, 0.3)
    }
  }
}

export const rose: Recipe = (b, c) => {
  const leaflet = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.62, teeth: 9, tooth: 0.12, fold: 0.22, curl: 0.08, vein: 0.1, segs: [8, 4] })
  const compound = (origin: THREE.Vector3, dir: THREE.Vector3, size: number, color: string) =>
    compoundLeaf(b, orient(origin, dir), { length: size * 1.4, pairs: 2, leaflet: leaflet(color), size, droop: 0.2, spread: 1.0, grow: 0.2, rachis: '#6a7a40' })
  if (c.stage === 'seedling') return void sprout(b, (o, d, s) => compound(o, d, s * 0.5, c.leaf), { size: 0.08 })
  const paths = shrub(b, c, 6, '#5a6a35', { lean: 0.7, spread: 0.75, rise: 1 })
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries()) {
    along(c, path, { count: countFor(8, c.density, c.style.leafiness), from: 0.15, size: () => c.W * 0.14, pitch: 0.2, forward: 0.3 }, (p, d, s, _t, k) => {
      compound(p, d, s, leafTones[(i + k) % 3])
      b.add(coneGeo(5), facing(p, d.clone().multiplyScalar(-1).setY(0.3), v3(0.008, 0.025, 0.008)), 'matte', '#8a5a3a')
    })
    if (!c.bloom) continue
    const dir = outward(path)
    if (i % 4 === 3) {
      const bud = tipOf(path).clone().addScaledVector(dir, 0.03)
      blob(b, bud, v3(0.025, 0.04, 0.025), c.flower, 'petal', 10)
      sepals(b, facing(bud.clone().addScaledVector(dir, -0.025), dir), 0.045, '#4f7a35', 5, -0.3)
    } else roseBloom(b, facing(tipOf(path).clone().addScaledVector(dir, 0.02), dir), { color: c.flower, size: 0.16 })
  }
}

export const marigold: Recipe = (b, c) => {
  const leaflet = (color: string): LeafSpec => ({ color, profile: 'lance', aspect: 0.3, teeth: 5, tooth: 0.2, fold: 0.2, curl: 0.05, segs: [6, 2] })
  const fern = (origin: THREE.Vector3, dir: THREE.Vector3, size: number, color: string) =>
    compoundLeaf(b, orient(origin, dir), { length: size, pairs: 6, leaflet: leaflet(color), size: size * 0.28, droop: 0.2, spread: 1.0, grow: 0.1 })
  if (c.stage === 'seedling') return void sprout(b, (o, d, s) => fern(o, d, s, c.leaf), { size: 0.08 })
  const paths = shrub(b, c, 7, '#5a7a3a', { height: 0.85 })
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(6, c.density, c.style.leafiness), opposite: true, from: 0.1, size: () => c.W * 0.3, pitch: 0.1, forward: 0.3 }, (p, d, s) => fern(p, d, s, leafTones[i % 3]))
  if (!c.bloom) return
  for (const [i, path] of paths.entries()) {
    const top = tipOf(path).clone().add(v3(0, 0.04, 0))
    stem(b, [tipOf(path), top], 0.008, 0.008, '#5a7a3a', 5)
    pom(b, facing(top, outward(path).setY(2).normalize(), 1, i), { color: c.flower, size: 0.11 }, 0.12)
  }
}

export const petunia: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.6, fold: 0.12, curl: 0.15, vein: 0.12, segs: [8, 4] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, spec(c.leaf)), { size: 0.07 })
  const paths = branches(c, 12, { height: c.H * 0.8, spread: c.W * 1.15, lean: 0.35, base: 0.02, rise: 1.8 })
  drawPaths(b, paths, 0.008, 0.004, '#6a8a45')
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(7, c.density, c.style.leafiness), from: 0.1, size: () => c.W * 0.22, pitch: 0.15, forward: 0.2 }, leafAt(b, spec(leafTones[i % 3])))
  if (!c.bloom) return
  const vein = new THREE.Color(c.flower).offsetHSL(0, 0, -0.15)
  for (const [i, path] of paths.entries()) {
    const dir = outward(path).setY(0.9).normalize()
    trumpet(b, facing(tipOf(path), dir, 1, i), { color: c.flower, size: 0.13, center: vein.getStyle() }, 1.15)
    if (i % 2) {
      const mid = path[2]
      trumpet(b, facing(mid, mid.clone().setY(0).normalize().setY(0.7).normalize(), 1, i), { color: c.flower, size: 0.11, center: vein.getStyle() }, 1.15)
    }
  }
}

export const geranium: Recipe = (b, c) => {
  const zone = new THREE.Color(c.leaf).offsetHSL(0.02, 0.05, -0.12)
  const zoned = recolor(palmLeaf({ color: c.leaf, outline: 'scallop', lobes: 9, depth: 0.08, cup: 0.18, curl: 0.06, segs: [10, 30] }), (p, col) => {
    const r = Math.hypot(p.x, p.z)
    col.lerp(zone, Math.max(0, 1 - Math.abs(r - 0.55) * 9) * 0.8)
  })
  if (c.stage === 'seedling') return void sprout(b, (o, d, s) => b.add(zoned, orient(o, d, 0, s)), { size: 0.07 })
  const count = countFor(14, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const yaw = k * 2.4
    const out = dirFrom(yaw, 0)
    const reach = c.W * (0.18 + 0.25 * c.rand())
    const end = out.clone().multiplyScalar(reach).setY(c.H * (0.3 + c.rand() * 0.35))
    stem(b, [v3(0, 0, 0), out.clone().multiplyScalar(reach * 0.4).setY(end.y * 0.9), end], 0.007, 0.005, '#6a8a45', 4)
    b.add(zoned, orient(end, dirFrom(yaw, 0.15), 0, c.W * (0.22 + c.rand() * 0.06)))
  }
  if (!c.bloom) return
  for (let k = 0; k < 4; k++) {
    const out = dirFrom(k * 1.7 + 0.4, 0)
    const top = out.clone().multiplyScalar(c.W * 0.18).setY(c.H * (0.95 + c.rand() * 0.15))
    stem(b, [v3(0, 0, 0), out.clone().multiplyScalar(c.W * 0.08).setY(top.y * 0.6), top], 0.006, 0.005, '#6a8a45', 4)
    cluster(b, facing(top, v3(out.x * 0.3, 1, out.z * 0.3)), { color: c.flower, size: 0.12, petals: 5 }, 16, 0.3)
  }
}

export const bougainvillea: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.62, fold: 0.15, curl: 0.1, vein: 0.1, segs: [8, 4] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, spec(c.leaf)), { size: 0.07 })
  const paths = shrub(b, c, 8, '#6a5a40', { lean: 0.45, spread: 1.15, rise: 0.75 })
  const leafTones = tones(c.leaf, c)
  const bractTones = [c.flower, new THREE.Color(c.flower).offsetHSL(0, 0, 0.07).getStyle(), new THREE.Color(c.flower).offsetHSL(0.01, 0, -0.06).getStyle()]
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(12, c.density, c.style.leafiness), from: 0.1, size: () => c.W * 0.16, pitch: 0.2, forward: 0.3 }, (p, d, s, t, k) => {
      b.add(leaf(spec(leafTones[(i + k) % 3])), orient(p, d, 0, s))
      if (!c.bloom || t < 0.25) return
      for (let j = 0; j < 2; j++) {
        const m = facing(p.clone().addScaledVector(d, 0.04 + j * 0.04).add(v3(0, j * 0.03, 0)), d.clone().setY(d.y + 0.6).normalize(), 1, k + j)
        radialPetals(b, m, { color: bractTones[(k + j) % 3], profile: 'ovate', aspect: 0.85, fold: 0.05, cup: 0.25, curl: -0.04, vein: 0.12, tip: 0.05, segs: [6, 5] }, 3, 0.085, 0.55, k)
        blob(b, v3(0, 0.02, 0).applyMatrix4(m), v3(0.008, 0.014, 0.008), '#f4f0e0', 'petal', 6)
      }
    })
}

export const lavender: Recipe = (b, c) => {
  const needle = (color: string): LeafSpec => ({ color, profile: 'linear', aspect: 0.1, fold: 0.5, curl: 0.05, vein: 0.1, segs: [6, 2] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, needle(c.leaf)), { size: 0.06, leaves: 6, pitch: 0.8 })
  const base = branches(c, 12, { height: c.H * 0.35, spread: c.W * 0.9, lean: 0.5, base: 0.01, rise: 1 })
  drawPaths(b, base, 0.007, 0.004, '#7a7a5a')
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of base.entries())
    along(c, path, { count: countFor(10, c.density, c.style.leafiness), from: 0.2, size: () => 0.09, pitch: 0.6, forward: 0.4 }, leafAt(b, needle(leafTones[i % 3])))
  if (c.stage === 'growing') return
  const spikes = countFor(18, c.density, c.style.leafiness)
  for (let k = 0; k < spikes; k++) {
    const yaw = k * 2.4
    const out = dirFrom(yaw, 0)
    const r = c.W * 0.32 * Math.sqrt((k + 0.5) / spikes)
    const top = out.clone().multiplyScalar(r * 1.6).setY(c.H * (0.82 + c.rand() * 0.25))
    stem(b, [out.clone().multiplyScalar(r * 0.4).setY(c.H * 0.25), out.clone().multiplyScalar(r).setY(c.H * 0.55), top], 0.004, 0.003, '#8a9a6a', 4)
    if (c.bloom) spike(b, facing(top, top.clone().sub(out.clone().multiplyScalar(r)).normalize()), { color: c.flower, size: c.H * 0.22 }, 10, 0.1, '#8a9a6a')
  }
}

export const chrysanthemum: Recipe = (b, c) => {
  const lobed = (color: string) => ({ color, outline: 'palmate' as const, lobes: 5, depth: 0.42, cup: 0.08, curl: 0.12, segs: [8, 24] as [number, number] })
  if (c.stage === 'seedling') return void sprout(b, palmAt(b, lobed(c.leaf)), { size: 0.07 })
  const paths = shrub(b, c, 12, '#5a6a3a', { height: 0.8, spread: 0.9, lean: 0.7 })
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(6, c.density, c.style.leafiness), from: 0.15, size: () => c.W * 0.15, pitch: 0.15, forward: 0.3 }, palmAt(b, lobed(leafTones[i % 3])))
  if (!c.bloom) return
  for (const [i, path] of paths.entries()) pom(b, facing(tipOf(path).clone().add(v3(0, 0.02, 0)), outward(path).setY(2.5).normalize(), 1, i), { color: c.flower, size: 0.09 }, 0.04)
}

export const periwinkle: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'elliptic', aspect: 0.5, fold: 0.2, curl: 0.06, vein: 0.32, segs: [8, 4] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, spec(c.leaf), 'gloss'), { size: 0.07 })
  const paths = shrub(b, c, 9, '#6a7a45', { lean: 0.7 })
  const leafTones = tones(c.leaf, c)
  const eye = new THREE.Color(c.flower).offsetHSL(0, 0.1, -0.2).getStyle()
  for (const [i, path] of paths.entries()) {
    along(c, path, { count: countFor(7, c.density, c.style.leafiness), opposite: true, from: 0.15, size: () => c.W * 0.15, pitch: 0.2, forward: 0.3 }, leafAt(b, spec(leafTones[i % 3]), 'gloss'))
    if (!c.bloom) continue
    flatFlower(b, facing(tipOf(path).clone().add(v3(0, 0.015, 0)), outward(path).setY(1.6).normalize(), 1, i), { color: c.flower, size: 0.08, center: eye })
    const mid = path[3]
    flatFlower(b, facing(mid.clone().add(mid.clone().setY(0).normalize().multiplyScalar(0.04)), mid.clone().setY(0).normalize().setY(1).normalize(), 1, i + 1), { color: c.flower, size: 0.07, center: eye })
  }
}

export const adenium: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'obovate', aspect: 0.42, fold: 0.2, curl: 0.06, vein: 0.12, segs: [8, 4] })
  const caudexSize = c.stage === 'seedling' ? 0.35 : 1
  const caudex = revolve('caudex', (t) => [0.95 * Math.sin(Math.min(1, t * 1.6 + 0.15) * Math.PI * 0.62) * (1 - t * 0.55) + 0.05, t], { rings: 14, sides: 18, mod: (t, a) => 1 + 0.08 * Math.sin(a * 3) * (1 - t) })
  b.add(caudex, at(v3(0, -0.02, 0), v3(0.13 * caudexSize, c.H * 0.4 * caudexSize, 0.13 * caudexSize)), 'waxy', '#a8987a')
  if (c.stage === 'seedling') {
    for (let k = 0; k < 4; k++) b.add(leaf(spec(c.leaf)), orient(v3(0, 0.13, 0), dirFrom(k * 1.6, 0.6), 0, 0.08), 'gloss')
    return
  }
  const top = v3(0, c.H * 0.36, 0)
  const paths = branches(c, 4, { height: c.H * 0.6, spread: c.W * 0.8, lean: 0.6, base: 0.02, rise: 0.8 }).map((p) => p.map((q) => q.add(top)))
  drawPaths(b, paths, 0.03, 0.016, '#9a8a6a', 7)
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries()) {
    const tip = tipOf(path)
    const leaves = countFor(9, c.density, c.style.leafiness)
    for (let k = 0; k < leaves; k++) b.add(leaf(spec(leafTones[(i + k) % 3])), orient(tip, dirFrom(k * 2.4 + i, 0.25 + (k / leaves) * 0.8), 0, c.W * 0.26), 'gloss')
    if (!c.bloom) continue
    for (let k = 0; k < 2; k++)
      trumpet(b, facing(tip.clone().add(dirFrom(k * 3 + i, 0).multiplyScalar(0.03)).add(v3(0, 0.03, 0)), dirFrom(k * 3 + i, 0.9), 1, k), { color: c.flower, size: 0.11, center: '#fbe6ec' }, 1.3)
  }
}
