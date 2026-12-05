import * as THREE from 'three'
import { along, branches, drawPaths, sprout, tipOf, tones } from '../grow'
import { at, cylGeo, dirFrom, facing, leaf, type LeafSpec, orient, palmLeaf, sphereGeo, stem, v3 } from '../kit'
import { fleshyLeaf, frond, paintBy, recolor, starFlower } from '../parts'
import type { Ctx, Recipe } from '../recipe'
import { countFor } from '../stage'

const smallness = (c: Ctx) => (c.stage === 'seedling' ? 0.22 : 1)

export const aloe: Recipe = (b, c) => {
  const s = smallness(c)
  const H = c.stage === 'seedling' ? 0.5 : c.H
  const blade = fleshyLeaf('aloe', { teeth: 14, flat: 0.42, speckle: '#d9e6d6', color: c.leaf })
  const count = c.stage === 'seedling' ? 6 : countFor(16, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const inner = k / count
    const yaw = k * 2.4
    const pitch = 0.35 + inner * 0.95
    const len = H * s * (1.0 - inner * 0.35)
    const dir = dirFrom(yaw, pitch)
    b.add(blade, facing(dirFrom(yaw, 0).multiplyScalar(0.02 * (1 - inner)), dir, v3(len * 0.32, len, len * 0.32), Math.PI / 2 - yaw), 'waxy')
  }
  if (!c.bloom) return
  const top = v3(0.02, H * 1.9, 0)
  stem(b, [v3(0, 0.05, 0), v3(0.03, H, 0.01), top], 0.012, 0.007, '#7a8a5a', 6)
  for (let k = 0; k < 16; k++) {
    const t = k / 16
    const p = top.clone().add(v3(0, -t * H * 0.45, 0))
    const yaw = k * 2.4
    const dir = dirFrom(yaw, -0.9 + t * 0.4)
    b.add(cylGeo(6), facing(p.clone().addScaledVector(dir, 0.005), dir, v3(0.014, 0.07, 0.014)), 'petal', t < 0.3 ? '#f2c05a' : c.flower)
  }
}

export const jade: Recipe = (b, c) => {
  const pad = paintBy(sphereGeo(14), (p) => new THREE.Color(c.leaf).lerp(new THREE.Color('#b0444a'), Math.max(0, Math.abs(p.x) - 0.8) * 3))
  const placePad = (origin: THREE.Vector3, dir: THREE.Vector3, size: number, yaw: number) => {
    const m = facing(origin.clone().addScaledVector(dir, size * 0.55), dir, v3(size * 0.42, size * 0.55, size * 0.2), yaw)
    b.add(pad, m, 'gloss')
  }
  if (c.stage === 'seedling') {
    stem(b, [v3(0, 0, 0), v3(0, 0.08, 0)], 0.012, 0.01, '#6f7a4a', 6)
    for (const s of [0, Math.PI]) placePad(v3(0, 0.07, 0), dirFrom(s, 0.9), 0.07, s)
    placePad(v3(0, 0.08, 0), v3(0, 1, 0), 0.05, 1.57)
    return
  }
  const trunkTop = v3(0, c.H * 0.32, 0)
  stem(b, [v3(0, 0, 0), v3(0.02, c.H * 0.16, 0), trunkTop], 0.045, 0.032, '#7a6a4a', 8)
  const paths = branches(c, 5, { height: c.H * 0.65, spread: c.W * 0.85, lean: 0.5, base: 0.01, rise: 0.75 }).map((p) => p.map((q) => q.add(trunkTop)))
  drawPaths(b, paths, 0.026, 0.012, '#6f6a45', 6)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(5, c.density, c.style.leafiness), opposite: true, from: 0.45, size: () => c.W * 0.14, pitch: 0.6, forward: 0.4 }, (p, d, size, _t, k) =>
      placePad(p, d, size, i + k * 1.57),
    )
  for (const path of paths) placePad(tipOf(path), v3(0, 1, 0), c.W * 0.11, 0)
  if (!c.bloom) return
  for (const path of paths)
    for (let k = 0; k < 6; k++)
      starFlower(b, facing(tipOf(path).clone().add(dirFrom(k * 1.05, 0).multiplyScalar(0.03)).add(v3(0, 0.1, 0)), v3(0, 1, 0)), { color: c.flower, size: 0.025, petals: 5, reflex: 0.05 })
}

export const snake_plant: Recipe = (b, c) => {
  const yellow = new THREE.Color('#d8c85a')
  const light = new THREE.Color(c.leaf).offsetHSL(0, -0.05, 0.12)
  const blade = recolor(leaf({ color: c.leaf, profile: 'sword', aspect: 0.2, fold: 0.35, curl: 0.02, vein: 0, tip: 0, segs: [18, 6] }), (p, col) => {
    const half = 0.1 * Math.min(1, (p.z / 1) * 5) * Math.sqrt(Math.max(0, 1 - p.z ** 6))
    if (Math.abs(p.x) > half * 0.78) col.copy(yellow)
    else col.lerp(light, Math.max(0, Math.sin(p.z * 70 + Math.sin(p.x * 90) * 1.5)) ** 4 * 0.7)
  })
  const count = c.stage === 'seedling' ? 3 : countFor(9, c.density, c.style.leafiness)
  const H = c.stage === 'seedling' ? 0.3 : c.H
  for (let k = 0; k < count; k++) {
    const yaw = k * 2.4
    const base = dirFrom(yaw, 0).multiplyScalar(0.03 + 0.05 * Math.sqrt(k / count))
    b.add(blade, orient(base, dirFrom(yaw, 1.42 - (k % 3) * 0.06), k * 0.9, H * (0.75 + c.rand() * 0.3)), 'waxy')
  }
}

export const money_plant: Recipe = (b, c) => {
  const gold = new THREE.Color('#e6d36a')
  const variegated = (color: string) =>
    recolor(palmLeaf({ color, outline: 'heart', aspect: 0.72, cup: 0.12, curl: 0.12, fold: 0.1 }), (p, col) => {
      col.lerp(gold, Math.max(0, Math.sin(p.x * 30 + p.z * 11) * Math.sin(p.z * 17 - p.x * 7)) ** 3 * 0.8)
    })
  const leafTones = tones(c.leaf, c).map(variegated)
  if (c.stage === 'seedling') {
    stem(b, [v3(0, 0, 0), v3(0.01, 0.08, 0)], 0.006, 0.005, '#7a9a45', 4)
    for (const s of [0, 2.2]) b.add(leafTones[0], orient(v3(0.01, 0.07, 0), dirFrom(s, 0.4), 0, 0.08), 'gloss')
    return
  }
  const count = countFor(6, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const yaw = (k / count) * Math.PI * 2 + 0.3
    const out = dirFrom(yaw, 0)
    const drop = c.H * (0.6 + c.rand() * 0.8)
    const vine = [
      out.clone().multiplyScalar(0.03).setY(0.02),
      out.clone().multiplyScalar(0.2).setY(0.08),
      out.clone().multiplyScalar(0.36).setY(-0.02),
      out.clone().multiplyScalar(0.4).setY(-drop * 0.5),
      out.clone().multiplyScalar(0.42 + c.rand() * 0.06).setY(-drop),
    ]
    stem(b, vine, 0.007, 0.005, '#7a9a45', 4)
    along(c, vine, { count: countFor(8, c.density, c.style.leafiness), from: 0.08, size: (t) => c.W * 0.2 * (1 - 0.3 * t), pitch: 0.1, forward: -0.2 }, (p, d, size, _t, j) =>
      b.add(leafTones[j % 3], orient(p, v3(d.x + out.x, d.y * 0.4 - 0.2, d.z + out.z), 0, size), 'gloss'),
    )
  }
  for (let k = 0; k < countFor(5, c.density, c.style.leafiness); k++)
    b.add(leafTones[k % 3], orient(v3(0, 0.03, 0), dirFrom(k * 2.4, 0.7), 0, c.W * 0.22), 'gloss')
}

export const monstera: Recipe = (b, c) => {
  const split = (color: string) => palmLeaf({ color, outline: 'split', aspect: 0.9, slits: c.stage === 'seedling' ? 0 : 9, holes: c.stage !== 'seedling', cup: 0.05, curl: 0.2, fold: 0.12, segs: [16, 44] })
  const leafTones = tones(c.leaf, c)
  const count = c.stage === 'seedling' ? 2 : countFor(7, c.density, c.style.leafiness)
  const H = c.stage === 'seedling' ? 0.35 : c.H
  for (let k = 0; k < count; k++) {
    const yaw = k * 2.4
    const out = dirFrom(yaw, 0)
    const reach = c.W * (c.stage === 'seedling' ? 0.1 : 0.3) * (0.6 + c.rand() * 0.5)
    const height = H * (0.55 + c.rand() * 0.4)
    const end = out.clone().multiplyScalar(reach).setY(height)
    stem(b, [v3(0, 0, 0), out.clone().multiplyScalar(reach * 0.2).setY(height * 0.6), end], 0.012, 0.008, '#5a7a3a', 5)
    b.add(split(leafTones[k % 3]), orient(end, dirFrom(yaw, -0.25 + c.rand() * 0.2), 0, c.stage === 'seedling' ? 0.14 : c.W * (0.38 + c.rand() * 0.1)), 'gloss')
  }
  if (c.stage !== 'seedling') stem(b, [v3(0.03, H * 0.25, 0), v3(0.12, H * 0.12, 0.05), v3(0.16, -0.02, 0.08)], 0.006, 0.005, '#7a5a3a', 4)
}

export const spider_plant: Recipe = (b, c) => {
  const cream = new THREE.Color('#f2f0dc')
  const blade = recolor(leaf({ color: c.leaf, profile: 'linear', aspect: 0.08, fold: 0.4, curl: 0.55, vein: 0, tip: 0.05, segs: [14, 4] }), (p, col) => {
    if (Math.abs(p.x) < 0.012 * Math.min(1, p.z * 6)) col.copy(cream)
  })
  const rosette = (center: THREE.Vector3, scale: number, count: number) => {
    for (let k = 0; k < count; k++) b.add(blade, orient(center, dirFrom(k * 2.4, 0.8 + (k / count) * 0.6), 0, scale * (0.8 + c.rand() * 0.35)), 'waxy')
  }
  if (c.stage === 'seedling') return rosette(v3(0, 0, 0), 0.25, 6)
  rosette(v3(0, 0, 0), c.H * 1.6, countFor(22, c.density, c.style.leafiness))
  if (c.stage === 'dormant') return
  for (let k = 0; k < 3; k++) {
    const out = dirFrom(k * 2.1 + 0.5, 0)
    const end = out.clone().multiplyScalar(c.W * 0.62).setY(-c.H * 0.6)
    stem(b, [v3(0, 0.05, 0), out.clone().multiplyScalar(c.W * 0.4).setY(c.H * 0.5), end], 0.004, 0.003, '#c9c78a', 4)
    rosette(end, c.H * 0.45, 7)
    if (c.bloom) starFlower(b, facing(out.clone().multiplyScalar(c.W * 0.45).setY(c.H * 0.45), v3(out.x, 1, out.z)), { color: c.flower, size: 0.035, petals: 6, center: '#e8e0a0', reflex: 0.1 })
  }
}

export const peace_lily: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'elliptic', aspect: 0.38, fold: 0.18, curl: 0.18, vein: 0.12, stalk: 0.4, segs: [16, 5] })
  if (c.stage === 'seedling') return void sprout(b, (o, d, s) => b.add(leaf(spec(c.leaf)), orient(o, d, 0, s * 2), 'gloss'), { leaves: 3, size: 0.07 })
  const leafTones = tones(c.leaf, c)
  const count = countFor(14, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) b.add(leaf(spec(leafTones[k % 3])), orient(v3(0, 0, 0), dirFrom(k * 2.4, 0.95 + (k % 3) * 0.12), 0, c.H * (0.85 + c.rand() * 0.25)), 'gloss')
  if (!c.bloom) return
  for (let k = 0; k < 3; k++) {
    const out = dirFrom(k * 2.2 + 0.4, 0)
    const top = out.clone().multiplyScalar(c.W * 0.15).setY(c.H * 1.15)
    stem(b, [v3(0, 0, 0), out.clone().multiplyScalar(c.W * 0.06).setY(c.H * 0.6), top], 0.006, 0.005, '#4f7a3a', 4)
    b.add(leaf({ color: c.flower, profile: 'ovate', aspect: 0.62, fold: 0, cup: 0.45, curl: -0.12, vein: 0.02, tip: -0.02, segs: [12, 8] }), orient(top.clone().addScaledVector(out, -0.012), v3(out.x * 0.4, 1, out.z * 0.4), 0, 0.16), 'petal')
    b.add(cylGeo(8), facing(top.clone().addScaledVector(out, 0.012), v3(out.x * 0.5, 1, out.z * 0.5), v3(0.012, 0.07, 0.012)), 'petal', '#efe6b0')
  }
}

export const zz_plant: Recipe = (b, c) => {
  const spec = (color: string): LeafSpec => ({ color, profile: 'elliptic', aspect: 0.5, fold: 0.14, curl: 0.05, vein: 0.06, tip: 0.04, segs: [10, 4] })
  const H = c.stage === 'seedling' ? 0.3 : c.H
  const count = c.stage === 'seedling' ? 2 : countFor(8, c.density, c.style.leafiness)
  const leafTones = tones(c.leaf, c)
  for (let k = 0; k < count; k++) {
    const yaw = k * 2.4
    const out = dirFrom(yaw, 0)
    const h = H * (0.75 + c.rand() * 0.35)
    const path = [out.clone().multiplyScalar(0.02), out.clone().multiplyScalar(0.05).setY(h * 0.4), out.clone().multiplyScalar(0.06 + c.W * 0.15).setY(h)]
    stem(b, path, 0.02, 0.006, '#4f6a35', 6)
    along(c, path, { count: c.stage === 'seedling' ? 2 : 6, opposite: true, from: 0.3, size: (t) => H * 0.24 * (1 - 0.3 * t), pitch: 0.35, forward: 0.5, twist: Math.PI }, (p, d, size) =>
      b.add(leaf(spec(leafTones[k % 3])), orient(p, d, 0, size), 'gloss'),
    )
    b.add(leaf(spec(leafTones[k % 3])), orient(path[2], v3(out.x * 0.3, 1, out.z * 0.3), 0, H * 0.16), 'gloss')
  }
}

export const areca_palm: Recipe = (b, c) => {
  const pinna = (color: string): LeafSpec => ({ color, profile: 'linear', aspect: 0.08, fold: 0.5, curl: 0.25, vein: 0.1, segs: [8, 2] })
  if (c.stage === 'seedling') {
    for (let k = 0; k < 3; k++) b.add(leaf({ ...pinna(c.leaf), aspect: 0.14 }), orient(v3(0, 0, 0), dirFrom(k * 2.1, 1.1), 0, 0.25))
    return
  }
  const leafTones = tones(c.leaf, c)
  const canes = countFor(7, c.density, c.style.leafiness)
  for (let k = 0; k < canes; k++) {
    const yaw = k * 2.4
    const out = dirFrom(yaw, 0)
    const h = c.H * (0.35 + c.rand() * 0.25)
    const top = out.clone().multiplyScalar(0.05 + c.W * 0.06).setY(h)
    stem(b, [out.clone().multiplyScalar(0.02), out.clone().multiplyScalar(0.04).setY(h * 0.5), top], 0.016, 0.01, '#a9a84f', 6)
    for (let r = 1; r < 5; r++) b.add(cylGeo(8), at(out.clone().multiplyScalar(0.02 + 0.02 * (r / 5)).setY((h * r) / 5), v3(0.019, 0.004, 0.019)), 'matte', '#8a8a40')
    frond(b, orient(top, dirFrom(yaw, 0.95 - c.rand() * 0.3)), {
      length: c.H * (0.55 + c.rand() * 0.2),
      pinnae: 20,
      pinna: pinna(leafTones[k % 3]),
      pinnaLength: c.W * 0.3,
      arch: 0.55,
      angle: 0.75,
      rachis: '#9a9a4a',
      rachisWidth: 0.01,
    })
  }
}
