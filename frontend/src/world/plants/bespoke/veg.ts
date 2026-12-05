import type * as THREE from 'three'
import { along, branches, drawPaths, leafAt, palmAt, sprout, tipOf, tones } from '../grow'
import { at, blob, type Builder, cylGeo, dirFrom, facing, type LeafSpec, orient, palmLeaf, pointOn, stem, v3 } from '../kit'
import {
  bellFruit,
  compoundLeaf,
  cucumberFruit,
  flatFlower,
  lemonFruit,
  ovalFruit,
  podFruit,
  ribbedPod,
  roundFruit,
  starFlower,
  strawberry as berry,
  tendril,
} from '../parts'
import type { Ctx, Recipe } from '../recipe'
import { countFor, ripeness } from '../stage'

const tomatoLeaflet = (color: string): LeafSpec => ({
  color,
  profile: 'ovate',
  aspect: 0.58,
  teeth: 6,
  tooth: 0.25,
  fold: 0.3,
  curl: 0.14,
  wave: 0.04,
  segs: [10, 4],
})

const stake = (b: Builder, H: number, x = 0.03, z = -0.07) => b.add(cylGeo(7), at(v3(x, 0, z), v3(0.016, H, 0.016)), 'matte', '#c4a066')

export const tomato: Recipe = (b, c) => {
  const { H, W, rand } = c
  const leafTones = tones(c.leaf, c)
  if (c.stage === 'seedling') {
    const top = sprout(b, () => {}, { leaves: 0 })
    for (const s of [0, Math.PI])
      compoundLeaf(b, orient(top, dirFrom(s + 0.6, 0.7)), { length: 0.07, pairs: 1, leaflet: tomatoLeaflet(c.leaf), size: 0.045, droop: 0.1 })
    return
  }
  const stemColor = '#5f8b3b'
  stake(b, H * 1.1)
  const pts = Array.from({ length: 7 }, (_, i) => v3(Math.sin(i * 1.9) * 0.025, (H * 0.95 * i) / 6, -0.02 + Math.cos(i * 1.4) * 0.015))
  stem(b, pts, 0.026, 0.011, stemColor, 7)
  for (const t of [0.3, 0.6, 0.85]) {
    const p = pointOn(pts, t)
    b.add(cylGeo(8), at(v3((p.x + 0.03) / 2, p.y, (p.z - 0.07) / 2), v3(0.045, 0.012, 0.03)), 'matte', '#e8dcb8')
  }
  const count = countFor(14, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const t = 0.1 + (0.85 * k) / count
    const p = pointOn(pts, t)
    const length = W * 0.8 * (1 - t * 0.45)
    compoundLeaf(b, orient(p, dirFrom(k * 2.4 + rand() * 0.4, 0.45 - t * 0.25)), {
      length,
      pairs: 3,
      leaflet: tomatoLeaflet(leafTones[k % 3]),
      size: length * 0.44,
      droop: 0.45,
      spread: 1.05,
      grow: 0.35,
    })
  }
  if (!c.bloom) return
  const small = c.fruitSize < 0.85
  const radius = 0.035 + 0.05 * c.fruitSize
  ;[0.32, 0.55, 0.78].forEach((t, ti) => {
    const p = pointOn(pts, t)
    const out = dirFrom(ti * 2.1 + 0.8, -0.1)
    const knee = p.clone().addScaledVector(out, W * 0.12).add(v3(0, 0.02, 0))
    const n = small ? 6 : 3
    const nodes = Array.from({ length: n }, (_, i) =>
      knee
        .clone()
        .addScaledVector(out, i * radius * 1.7)
        .add(v3(Math.sin(i * 2.2) * radius, -i * radius * 0.6 - 0.02, 0)),
    )
    stem(b, [p, knee, ...nodes], 0.009, 0.005, stemColor, 4)
    const ripe = ripeness(n)
    nodes.forEach((q, i) => {
      if (ti === 2 || (ti === 1 && i >= n - 2)) {
        starFlower(b, facing(q.clone().add(v3(0, -0.012, 0)), v3(out.x, -1.4, out.z)), { color: c.flower, size: 0.05, center: '#e3b21c', reflex: 0.4 })
      } else {
        const hang = q.clone().add(v3(0, -0.015, 0))
        stem(b, [q, hang], 0.004, 0.004, stemColor, 3)
        roundFruit(b, at(hang, 1, rand() * 6), c.fruit(ripe[i]), radius * (0.9 + rand() * 0.2))
      }
    })
  })
}

function forkedBush(b: Builder, c: Ctx, stemColor: string, n = 4) {
  const { H, W } = c
  const fork = v3(0.005, H * 0.28, 0)
  stem(b, [v3(0, 0, 0), v3(0.008, H * 0.14, 0.004), fork], 0.022, 0.016, stemColor, 6)
  const paths = branches(c, n, { height: H * 0.72, spread: W * 0.85, base: 0.005, lean: 0.55 }).map((p) => p.map((q) => q.add(fork)))
  drawPaths(b, paths, 0.013, 0.005, stemColor)
  return paths
}

function hangingCrop(c: Ctx, paths: THREE.Vector3[][], perPath: number, draw: (p: THREE.Vector3, out: THREE.Vector3, ripe: number, k: number) => void) {
  const total = paths.length * perPath
  const ripe = ripeness(total, (i) => (i * 7) % total)
  paths.forEach((path, pi) => {
    for (let j = 0; j < perPath; j++) {
      const t = 0.45 + (0.45 * j) / Math.max(1, perPath - 1) + (c.rand() - 0.5) * 0.08
      const p = pointOn(path, t)
      const out = p.clone().setY(0).normalize()
      draw(p, out, ripe[pi * perPath + j], pi * perPath + j)
    }
  })
}

export const chilli: Recipe = (b, c) => {
  const leafSpec = (color: string): LeafSpec => ({ color, profile: 'lance', aspect: 0.34, fold: 0.2, curl: 0.1, wave: 0.02, segs: [10, 4] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, leafSpec(c.leaf), 'waxy'), { cotyledon: '#7fbf55' })
  const paths = forkedBush(b, c, '#567a35', 6)
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(
      c,
      path,
      { count: countFor(12, c.density, c.style.leafiness), size: (t) => c.W * 0.36 * (1 - 0.3 * t), pitch: -0.05, forward: 0.3, from: 0.05 },
      leafAt(b, leafSpec(leafTones[i % 3]), 'waxy'),
    )
  if (!c.bloom) return
  hangingCrop(c, paths, 2, (p, out, ripe, k) => {
    if (k % 4 === 3) return starFlower(b, facing(p, v3(out.x, -1, out.z)), { color: c.flower, size: 0.04, center: '#d9d27a', reflex: 0.15 })
    const top = p.clone().addScaledVector(out, 0.02).add(v3(0, -0.02, 0))
    stem(b, [p, top], 0.004, 0.004, '#567a35', 3)
    b.add(cylGeo(8), at(top.clone().add(v3(0, -0.012, 0)), v3(0.014, 0.014, 0.014)), 'matte', '#4f7a32')
    podFruit(b, at(top, 1, Math.atan2(out.x, out.z)), c.fruit(ripe), 0.2 * c.fruitSize, 0.022 * (0.8 + c.fruitSize * 0.3), 0.22, 1, 8)
  })
}

export const capsicum: Recipe = (b, c) => {
  const leafSpec = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.55, fold: 0.22, curl: 0.12, wave: 0.03, segs: [10, 4] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, leafSpec(c.leaf), 'waxy'))
  const paths = forkedBush(b, c, '#4f7330', 4)
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(
      c,
      path,
      { count: countFor(7, c.density, c.style.leafiness), size: (t) => c.W * 0.36 * (1 - 0.3 * t), pitch: 0.25, forward: 0.4 },
      leafAt(b, leafSpec(leafTones[i % 3]), 'waxy'),
    )
  if (!c.bloom) return
  hangingCrop(c, paths, 1, (p, out, ripe, k) => {
    if (k === 3) return starFlower(b, facing(p, v3(out.x, -1, out.z)), { color: c.flower, size: 0.045, center: '#d9d27a', reflex: 0.15 })
    bellFruit(b, at(p.clone().addScaledVector(out, 0.03).add(v3(0, -0.04, 0)), 1, k, 0.15), c.fruit(ripe), 0.075 * c.fruitSize)
  })
}

export const brinjal: Recipe = (b, c) => {
  const leafSpec = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.72, fold: 0.18, curl: 0.18, wave: 0.035, waves: 2.5, vein: 0.2, tip: 0.08, segs: [12, 6] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, leafSpec(c.leaf)), { size: 0.08 })
  const paths = forkedBush(b, c, '#5b4a5a', 3)
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(
      c,
      path,
      { count: countFor(6, c.density, c.style.leafiness), size: (t) => c.W * 0.5 * (1 - 0.3 * t), pitch: 0.1, forward: 0.3 },
      leafAt(b, leafSpec(leafTones[i % 3])),
    )
  if (!c.bloom) return
  hangingCrop(c, paths, 1, (p, out, ripe, k) => {
    starFlower(b, facing(p.clone().add(v3(0, 0.02, 0)).addScaledVector(out, 0.04), v3(out.x, 0.2, out.z)), {
      color: c.flower,
      size: 0.05,
      petals: 6,
      center: '#f2c628',
      reflex: 0.05,
    })
    const top = p.clone().addScaledVector(out, 0.05).add(v3(0, -0.02, 0))
    ovalFruit(b, at(top, 1, k, 0.25 * (k % 2 ? 1 : -1)), c.fruit(ripe), 0.065 * c.fruitSize, 3, '#4f6f35')
  })
}

export const okra: Recipe = (b, c) => {
  const leafSpec = { color: c.leaf, outline: 'palmate' as const, lobes: 5, depth: 0.55, cup: 0.05, curl: 0.15 }
  if (c.stage === 'seedling') return void sprout(b, palmAt(b, leafSpec), { size: 0.08 })
  const { H, W } = c
  const main = [0, 0.3, 0.6, 1].map((t) => v3(Math.sin(t * 3) * 0.02, H * t, Math.cos(t * 2) * 0.01))
  stem(b, main, 0.028, 0.012, '#6f7f3a', 7)
  const leafTones = tones(c.leaf, c)
  const count = countFor(9, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const t = 0.12 + (0.86 * k) / count
    const p = pointOn(main, t)
    const dir = dirFrom(k * 2.4, 0.5)
    const end = p.clone().addScaledVector(dir, W * 0.28 * (1 - t * 0.4))
    stem(b, [p, p.clone().lerp(end, 0.5).add(v3(0, 0.02, 0)), end], 0.006, 0.004, '#7a7f3a', 4)
    b.add(palmLeaf({ ...leafSpec, color: leafTones[k % 3] }), orient(end, dirFrom(k * 2.4, -0.1), 0, W * 0.5 * (1 - t * 0.4)))
    if (c.bloom && t > 0.3) {
      const side = dirFrom(k * 2.4 + Math.PI * 0.8, 0)
      const at0 = p.clone().addScaledVector(side, 0.035)
      if (k % 3 === 0) flatFlower(b, facing(at0.clone().addScaledVector(side, 0.03), v3(side.x, 0.8, side.z).normalize()), { color: c.flower, size: 0.13, center: '#6a1f2a' })
      else ribbedPod(b, facing(at0, v3(side.x * 0.45, 1, side.z * 0.45).normalize()), c.fruit(t < 0.6 ? 1 : 0.2), 0.3 * c.fruitSize, 0.035)
    }
  }
}

function teepee(b: Builder, H: number) {
  const apex = v3(0, H * 1.08, 0)
  const feet = [0, 1, 2].map((k) => dirFrom(k * 2.094 + 0.5, 0).multiplyScalar(0.24))
  for (const foot of feet) stem(b, [foot, apex], 0.012, 0.01, '#c4a066', 6)
  b.add(cylGeo(10), at(apex.clone().add(v3(0, -0.06, 0)), v3(0.03, 0.05, 0.03)), 'matte', '#e3d3a8')
  return feet.map((foot) => [foot, apex])
}

function climbing(pole: THREE.Vector3[], turns: number) {
  return Array.from({ length: 24 }, (_, i) => {
    const t = i / 23
    const p = pole[0].clone().lerp(pole[1], t * 0.92)
    const a = t * turns * Math.PI * 2
    return p.add(v3(Math.sin(a) * 0.025, 0, Math.cos(a) * 0.025))
  })
}

export const beans: Recipe = (b, c) => {
  const leaflet = (color: string): LeafSpec => ({ color, profile: 'ovate', aspect: 0.75, fold: 0.15, curl: 0.12, segs: [10, 5] })
  if (c.stage === 'seedling') {
    const top = sprout(b, () => {}, { leaves: 0, size: 0.09, cotyledon: '#a5c25a' })
    for (const s of [0, Math.PI]) b.add(palmLeaf({ color: c.leaf, outline: 'heart', aspect: 0.75 }), orient(top, dirFrom(s + 1.4, 0.5), 0, 0.07))
    return
  }
  const { H, W } = c
  const poles = teepee(b, H)
  const leafTones = tones(c.leaf, c)
  for (const [i, pole] of poles.entries()) {
    const vine = climbing(pole, 3.5)
    stem(b, vine, 0.007, 0.004, '#6a9a3a', 4)
    along(c, vine, { count: countFor(8, c.density, c.style.leafiness), from: 0.08, size: () => W * 0.36, pitch: 0.1, forward: 0.2 }, (p, dir, size, t, k) => {
      compoundLeaf(b, orient(p, dir), { length: size * 0.5, pairs: 1, leaflet: leaflet(leafTones[(k + i) % 3]), size, droop: 0.3, spread: 1.2, grow: 0 })
      if (!c.bloom) return
      if (k % 2 === 0 && t > 0.3) podFruit(b, at(p.clone().addScaledVector(dir, 0.02), 1, k), c.fruit(t < 0.7 ? 1 : 0.3), 0.3 * c.fruitSize, 0.02, 0.12, 0.55, 8)
      if (k % 3 === 1)
        for (let f = 0; f < 3; f++)
          starFlower(b, facing(p.clone().addScaledVector(dir, 0.03 + f * 0.02).add(v3(0, f * 0.015, 0)), dir), { color: c.flower, size: 0.025, petals: 4, reflex: -0.2 })
    })
  }
}

export const cucumber: Recipe = (b, c) => {
  const leafSpec = (color: string) => ({ color, outline: 'palmate' as const, lobes: 5, depth: 0.22, cup: 0.12, curl: 0.12, vein: 0.16 })
  if (c.stage === 'seedling') {
    const top = sprout(b, () => {}, { leaves: 0, size: 0.09, cotyledon: '#8cc65a' })
    b.add(palmLeaf(leafSpec(c.leaf)), orient(top, dirFrom(1.4, 0.5), 0, 0.07))
    return
  }
  const { H, W } = c
  for (const x of [-0.22, 0.22]) b.add(cylGeo(6), at(v3(x, 0, -0.12), v3(0.012, H * 1.05, 0.012)), 'matte', '#c4a066')
  for (let k = 1; k <= 4; k++) b.add(cylGeo(5), at(v3(-0.22, (H * k) / 4.2, -0.12), v3(0.008, 0.44, 0.008), 0, 0, -Math.PI / 2), 'matte', '#c9a86e')
  const leafTones = tones(c.leaf, c)
  for (const side of [-1, 1]) {
    const vine = Array.from({ length: 8 }, (_, i) => v3(side * 0.04 + Math.sin(i * 1.3 + side) * 0.16, (H * i) / 7, -0.08 + Math.cos(i) * 0.03))
    stem(b, vine, 0.009, 0.005, '#6a9a3a', 5)
    along(c, vine, { count: countFor(6, c.density, c.style.leafiness), from: 0.1, size: (t) => W * 0.35 * (1 - t * 0.3), pitch: 0.3, forward: 0.1 }, (p, dir, size, t, k) => {
      const end = p.clone().addScaledVector(dir.clone().setY(0.4).normalize(), size * 0.35)
      stem(b, [p, end], 0.004, 0.003, '#6a9a3a', 3)
      b.add(palmLeaf(leafSpec(leafTones[k % 3])), orient(end, v3(dir.x, 0.1, dir.z + 0.5), 0, size))
      if (k % 2) tendril(b, p, v3(-dir.x, 0.3, -dir.z).normalize(), 0.1)
      if (!c.bloom) return
      if (k % 3 === 0) flatFlower(b, facing(p.clone().add(v3(0, 0.01, 0.04)), v3(0, 0.5, 1)), { color: c.flower, size: 0.04, center: '#e0b020' })
      else if (t < 0.75) cucumberFruit(b, at(p.clone().add(v3(0, -0.01, 0.05)), 1, 0, 0.1 * side), c.fruit(t < 0.5 ? 1 : 0.2), 0.24 * c.fruitSize, 0.04)
    })
  }
}

export const strawberry: Recipe = (b, c) => {
  const leaflet = (color: string): LeafSpec => ({ color, profile: 'obovate', aspect: 0.8, teeth: 9, tooth: 0.18, fold: 0.35, curl: 0.06, vein: 0.1, segs: [10, 6] })
  const trifoliate = (origin: THREE.Vector3, dir: THREE.Vector3, size: number, color: string) =>
    compoundLeaf(b, orient(origin, dir), { length: size * 0.25, pairs: 1, leaflet: leaflet(color), size, droop: 0.05, spread: 1.0, grow: 0 })
  if (c.stage === 'seedling') return void sprout(b, (o, d, s) => trifoliate(o, d, s * 0.7, c.leaf), { height: 0.08, leaves: 2 })
  const { H, W } = c
  const leafTones = tones(c.leaf, c)
  const count = countFor(14, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const yaw = k * 2.4
    const reach = W * (0.12 + 0.18 * c.rand())
    const end = dirFrom(yaw, 0).multiplyScalar(reach).setY(H * (0.45 + c.rand() * 0.45))
    stem(b, [v3(0, 0, 0), dirFrom(yaw, 0).multiplyScalar(reach * 0.3).setY(end.y * 0.8), end], 0.007, 0.005, '#6f9a45', 4)
    trifoliate(end, dirFrom(yaw, 0.25), W * 0.24, leafTones[k % 3])
  }
  if (!c.bloom) return
  const ripe = ripeness(5)
  for (let k = 0; k < 6; k++) {
    const yaw = k * 1.1 + 0.3
    const out = dirFrom(yaw, 0)
    const end = out.clone().multiplyScalar(W * 0.42).setY(k < 5 ? -0.05 : H * 0.8)
    stem(b, [v3(0, 0.02, 0), out.clone().multiplyScalar(W * 0.2).setY(H * 0.5), end], 0.004, 0.003, '#7a9a45', 4)
    if (k < 5) berry(b, at(end, 1, yaw), c.fruit(ripe[k]), 0.045 * c.fruitSize)
    else flatFlower(b, facing(end, v3(out.x, 0.8, out.z)), { color: c.flower, size: 0.04, center: '#f0c020' })
  }
}

function tree(b: Builder, c: Ctx, trunkColor: string, trunk = 0.4, n = 5) {
  const { H, W } = c
  const top = v3(0.02, H * trunk, 0)
  stem(b, [v3(0, 0, 0), v3(-0.01, H * trunk * 0.5, 0.01), top], 0.035, 0.024, trunkColor, 7)
  const paths = branches(c, n, { height: H * (1 - trunk), spread: W * 0.8, base: 0.01, lean: 0.5, rise: 0.8 }).map((p) => p.map((q) => q.add(top)))
  drawPaths(b, paths, 0.016, 0.006, trunkColor)
  return paths
}

export const lemon: Recipe = (b, c) => {
  const leafSpec = (color: string): LeafSpec => ({ color, profile: 'elliptic', aspect: 0.48, fold: 0.18, curl: 0.08, vein: 0.1, segs: [10, 4] })
  if (c.stage === 'seedling') return void sprout(b, leafAt(b, leafSpec(c.leaf), 'gloss'), { size: 0.08 })
  const paths = tree(b, c, '#7a6248', 0.35, 7)
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of paths.entries())
    along(
      c,
      path,
      { count: countFor(20, c.density, c.style.leafiness), from: 0.2, size: () => c.W * 0.2, pitch: 0.25, forward: 0.2 },
      leafAt(b, leafSpec(leafTones[i % 3]), 'gloss'),
    )
  if (!c.bloom) return
  hangingCrop(c, paths, 1, (p, out, ripe, k) => {
    const fruit = p.clone().addScaledVector(out, 0.04).add(v3(0, -0.03, 0))
    stem(b, [p, fruit], 0.004, 0.004, '#5a6a35', 3)
    lemonFruit(b, at(fruit, 1, k, 0.2), c.fruit(ripe), 0.045 * c.fruitSize)
    starFlower(b, facing(tipOf(paths[k]).clone(), v3(out.x, 1, out.z)), { color: c.flower, size: 0.04, center: '#f0d040', reflex: 0.1 })
  })
}

export const curry_leaf: Recipe = (b, c) => {
  const leaflet = (color: string): LeafSpec => ({ color, profile: 'lance', aspect: 0.42, fold: 0.15, curl: 0.06, segs: [8, 3] })
  const pinnate = (origin: THREE.Vector3, dir: THREE.Vector3, size: number, color: string, pairs = 7) =>
    compoundLeaf(b, orient(origin, dir), { length: size, pairs, leaflet: leaflet(color), size: size * 0.22, droop: 0.3, spread: 1.15, grow: 0.15, alternate: 0.6 })
  if (c.stage === 'seedling') return void sprout(b, (o, d, s) => pinnate(o, d, s * 1.2, c.leaf, 3), { size: 0.07 })
  const { H, W } = c
  const stems = branches(c, 3, { height: H, spread: W * 0.3, lean: 0.8, wobble: 0.04, rise: 1 })
  drawPaths(b, stems, 0.016, 0.007, '#7a6a55')
  const leafTones = tones(c.leaf, c)
  for (const [i, path] of stems.entries())
    along(
      c,
      path,
      { count: countFor(7, c.density, c.style.leafiness), from: 0.3, size: (t) => W * 0.42 * (1 - 0.3 * t), pitch: 0.35, forward: 0.3 },
      (p, d, s) => pinnate(p, d, s, leafTones[i % 3]),
    )
  if (!c.bloom) return
  for (const path of stems) {
    const tip = tipOf(path)
    for (let k = 0; k < 7; k++) {
      const p = tip
        .clone()
        .add(dirFrom(k * 0.9, 0).multiplyScalar(0.04 + (k % 3) * 0.015))
        .add(v3(0, 0.02 + (k % 2) * 0.015, 0))
      if (k < 4) starFlower(b, facing(p, v3(0, 1, 0)), { color: c.flower, size: 0.02, petals: 5, reflex: 0.1, center: '#e8e0a0' })
      else blob(b, p, v3(0.014, 0.014, 0.014), c.fruit(k === 6 ? 1 : 0.2), 'gloss', 8)
    }
  }
}
