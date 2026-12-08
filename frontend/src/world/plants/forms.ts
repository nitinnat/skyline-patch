import * as THREE from 'three'
import type { PlantForm } from '../types'
import { FOLIAGE } from '../palette'
import { along, branches, drawPaths, type Path, type Place, pointOn, sprout, tipOf, tones, upOf } from './grow'
import { at, blob, type Builder, coneGeo, cylGeo, dirFrom, facing, leaf, orient, palmLeaf, revolve, sphereGeo, stem, tangentOn, v3 } from './kit'
import {
  cluster,
  compoundLeaf,
  cupFlower,
  daisy,
  fleshyLeaf,
  frond,
  lemonFruit,
  ovalFruit,
  podFruit,
  pom,
  radialPetals,
  rose,
  roundFruit,
  spike,
  starFlower,
  trumpet,
} from './parts'
import type { Ctx, Recipe } from './recipe'
import { blendHex, countFor, ripeness } from './stage'

export const BARK = '#74584a'

function leafPlacer(b: Builder, c: Ctx, color: string): Place {
  switch (c.look.leaf) {
    case 'round':
      return (o, d, s) => b.add(leaf({ color, profile: 'round', aspect: 0.9, fold: 0.1, cup: 0.1, curl: 0.06, segs: [8, 6] }), orient(o, d, 0, s * 0.8))
    case 'lance':
      return (o, d, s) => b.add(leaf({ color, profile: 'lance', aspect: 0.3, fold: 0.2, curl: 0.12, segs: [10, 4] }), orient(o, d, 0, s))
    case 'needle':
      return (o, d, s) => b.add(leaf({ color, profile: 'needle', aspect: 0.12, fold: 0.5, curl: 0.02, segs: [5, 2] }), orient(o, d, 0, s * 0.5))
    case 'compound':
      return (o, d, s) =>
        compoundLeaf(b, orient(o, d), { length: s, pairs: 3, leaflet: { color, profile: 'ovate', aspect: 0.5, fold: 0.2, curl: 0.08, segs: [8, 3] }, size: s * 0.35, droop: 0.25 })
    case 'lobed':
      return (o, d, s) => b.add(palmLeaf({ color, outline: 'palmate', lobes: 5, depth: 0.4 }), orient(o, d, 0, s * 0.8))
    case 'heart':
      return (o, d, s) => b.add(palmLeaf({ color, outline: 'heart', aspect: 0.75 }), orient(o, d, 0, s * 0.8), 'waxy')
    case 'strap':
      return (o, d, s) => b.add(leaf({ color, profile: 'linear', aspect: 0.1, fold: 0.4, curl: 0.35, segs: [12, 2] }), orient(o, d, 0, s * 1.6))
    case 'succulent':
      return (o, d, s) => b.add(sphereGeo(10), facing(o.clone().addScaledVector(d, s * 0.3), d, v3(s * 0.22, s * 0.32, s * 0.12)), 'waxy', color)
    case 'frond':
      return (o, d, s) =>
        frond(b, orient(o, d), { length: s * 1.4, pinnae: 12, pinna: { color, profile: 'lance', aspect: 0.3, fold: 0.2, curl: 0.05, segs: [5, 2] }, pinnaLength: s * 0.3, arch: 0.3 })
    case 'split':
      return (o, d, s) => b.add(palmLeaf({ color, outline: 'split', slits: 7, holes: true, segs: [14, 36] }), orient(o, d, 0, s), 'gloss')
    default:
      return (o, d, s) => b.add(leaf({ color, profile: 'ovate', aspect: 0.55, fold: 0.2, curl: 0.1, segs: [10, 4] }), orient(o, d, 0, s))
  }
}

function flowerAt(b: Builder, c: Ctx, origin: THREE.Vector3, dir: THREE.Vector3, size: number, spin = 0) {
  const m = facing(origin, dir, 1, spin)
  const color = c.flower
  switch (c.look.flower_shape) {
    case 'star':
      return starFlower(b, m, { color, size: size * 0.6, reflex: 0.1, center: '#f0d040' })
    case 'cup':
      return cupFlower(b, m, { color, size: size * 0.8 })
    case 'daisy':
      return daisy(b, m, { color, size: size * 0.7 })
    case 'trumpet':
      return trumpet(b, m, { color, size: size * 0.9 })
    case 'spike':
      return spike(b, m, { color, size: size * 2 }, 9, 0.12)
    case 'cluster':
      return cluster(b, m, { color, size: size * 1.2 }, 12, 0.25)
    case 'rose':
      return rose(b, m, { color, size: size * 0.9 })
    case 'pom':
      return pom(b, m, { color, size: size * 0.8 })
  }
}

function fruitAt(b: Builder, c: Ctx, origin: THREE.Vector3, ripe: number, scale: number, spin = 0) {
  const color = c.fruit(ripe)
  const r = 0.05 * c.fruitSize * scale
  const m = at(origin, 1, spin)
  switch (c.look.fruit_shape) {
    case 'round':
      return roundFruit(b, m, color, r)
    case 'oval':
      return ovalFruit(b, m, color, r * 0.9, 2.4)
    case 'long':
      return podFruit(b, m, color, r * 4, r * 0.4, 0.2, 1, 8)
    case 'pod':
      return podFruit(b, m, color, r * 4.5, r * 0.35, 0.15, 0.55, 8)
    case 'berry':
      for (let k = 0; k < 4; k++) blob(b, origin.clone().add(dirFrom(k * 1.6, -0.6).multiplyScalar(r * 0.7)), v3(r * 0.5, r * 0.5, r * 0.5), color, 'gloss', 10)
      return
    case 'citrus':
      return lemonFruit(b, m, color, r)
  }
}

const hasFlower = (c: Ctx) => c.bloom && c.look.flower_shape !== 'none'
const hasFruit = (c: Ctx) => c.fruiting && c.look.fruit_shape !== 'none'
const outward = (path: Path) => upOf(path).add(tipOf(path).clone().setY(0).multiplyScalar(0.8)).normalize()

function seedling(b: Builder, c: Ctx) {
  sprout(b, leafPlacer(b, c, c.leaf), { size: c.look.leaf === 'strap' || c.look.leaf === 'needle' ? 0.05 : 0.07 })
}

function bushy(b: Builder, c: Ctx, n: number, { height = 0.95, spread = 0.85, lean = 0.6, leaves = 7, size = 0.22, stemColor = '#6a7a45', opposite = false } = {}) {
  const paths = branches(c, n, { height: c.H * height, spread: c.W * spread, lean, base: 0.01 })
  drawPaths(b, paths, 0.01, 0.004, stemColor)
  const leafTones = tones(c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(leaves, c.density, c.style.leafiness), opposite, from: 0.12, size: () => c.W * size * c.leafSize, pitch: 0.2, forward: 0.25 }, leafPlacer(b, c, leafTones[i % 3]))
  return paths
}

function tipsAndFruit(b: Builder, c: Ctx, paths: Path[], flowerSize: number) {
  if (hasFlower(c)) paths.forEach((path, i) => i % 3 !== 2 && flowerAt(b, c, tipOf(path), outward(path), flowerSize, i))
  if (!hasFruit(c)) return
  const ripe = ripeness(paths.length)
  paths.forEach((path, i) => {
    const p = path[3]
    fruitAt(b, c, p.clone().add(p.clone().setY(0).normalize().multiplyScalar(0.03)).add(v3(0, -0.02, 0)), ripe[i], 1, i)
  })
}

const bushy_herb: Recipe = (b, c) => {
  if (c.stage === 'seedling') return seedling(b, c)
  tipsAndFruit(b, c, bushy(b, c, 7, { opposite: true, leaves: 6, size: 0.22 }), 0.1)
}

const upright_shrub: Recipe = (b, c) => {
  if (c.stage === 'seedling') return seedling(b, c)
  tipsAndFruit(b, c, bushy(b, c, 8, { lean: 0.5, leaves: 10, size: 0.2, stemColor: '#6a5a40' }), 0.14)
}

const low_fruiting_bush: Recipe = (b, c) => {
  if (c.stage === 'seedling') return seedling(b, c)
  tipsAndFruit(b, c, bushy(b, c, 6, { height: 0.8, spread: 1, lean: 0.45, leaves: 8, size: 0.24 }), 0.08)
}

const staked_vine: Recipe = (b, c) => {
  if (c.stage === 'seedling') return seedling(b, c)
  b.add(cylGeo(7), at(v3(0.03, 0, -0.06), v3(0.016, c.H * 1.08, 0.016)), 'matte', '#c4a066')
  const main = Array.from({ length: 6 }, (_, i) => v3(Math.sin(i * 1.9) * 0.025, (c.H * 0.95 * i) / 5, -0.02))
  stem(b, main, 0.022, 0.01, '#5f8b3b', 6)
  const leafTones = tones(c)
  along(c, main, { count: countFor(22, c.density, c.style.leafiness), from: 0.06, size: (t) => c.W * 0.75 * (1 - 0.4 * t) * c.leafSize, pitch: 0.1, forward: 0.1 }, (o, d, s, _t, k) =>
    leafPlacer(b, c, leafTones[k % 3])(o, d, s, 0, k),
  )
  const ripe = ripeness(6)
  for (let k = 0; k < 6; k++) {
    const t = 0.3 + (k % 3) * 0.2
    const out = dirFrom(k * 2.2, 0)
    const p = main[Math.round(t * 5)].clone().addScaledVector(out, 0.08)
    if (k >= 3 && hasFlower(c)) flowerAt(b, c, p, v3(out.x, -0.5, out.z).normalize(), 0.08, k)
    else if (hasFruit(c)) fruitAt(b, c, p, ripe[k], 1, k)
  }
}

const flower_clump: Recipe = (b, c) => {
  if (c.stage === 'seedling') return seedling(b, c)
  const leafTones = tones(c)
  const count = countFor(14, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++)
    leafPlacer(b, c, leafTones[k % 3])(v3(0, 0.01, 0), dirFrom(k * 2.4, 0.35 + (k / count) * 0.6), c.W * 0.5 * c.leafSize, 0, k)
  if (!hasFlower(c)) return
  const flowers = countFor(9, c.density, 1)
  for (let k = 0; k < flowers; k++) {
    const out = dirFrom(k * 2.4, 0)
    const top = out.clone().multiplyScalar(c.W * 0.32 * Math.sqrt((k + 0.5) / flowers)).setY(c.H * (0.75 + c.rand() * 0.3))
    stem(b, [v3(0, 0, 0), out.clone().multiplyScalar(c.W * 0.08).setY(top.y * 0.5), top], 0.005, 0.004, '#5a8a3a', 4)
    flowerAt(b, c, top, v3(out.x * 0.5, 1, out.z * 0.5).normalize(), 0.1, k)
  }
}

const flower_spike: Recipe = (b, c) => {
  if (c.stage === 'seedling') return seedling(b, c)
  const leafTones = tones(c)
  for (let k = 0; k < countFor(12, c.density, c.style.leafiness); k++)
    leafPlacer(b, c, leafTones[k % 3])(v3(0, 0.01, 0), dirFrom(k * 2.4, 0.7), c.W * 0.6 * c.leafSize, 0, k)
  if (c.stage === 'growing') return
  for (let k = 0; k < 5; k++) {
    const out = dirFrom(k * 1.3, 0)
    const top = out.clone().multiplyScalar(c.W * 0.15).setY(c.H * (0.55 + c.rand() * 0.2))
    stem(b, [v3(0, 0, 0), top], 0.007, 0.005, '#5a8a3a', 5)
    if (!c.bloom) continue
    if (c.look.flower_shape === 'spike') spike(b, facing(top, v3(out.x * 0.15, 1, out.z * 0.15).normalize()), { color: c.flower, size: c.H * 0.4 }, 14, 0.07)
    else for (let j = 0; j < 5; j++) flowerAt(b, c, top.clone().add(v3(0, j * c.H * 0.08, 0)), dirFrom(j * 2.4, 0.2), 0.08, j)
  }
}

const rosette_succulent: Recipe = (b, c) => {
  const blade = fleshyLeaf('rosette', { flat: 0.55, color: c.leaf })
  const count = countFor(c.stage === 'seedling' ? 10 : 26, c.density, Math.max(0.6, c.style.leafiness))
  const tipColor = new THREE.Color(c.leaf).lerp(new THREE.Color('#c86a6a'), 0.4)
  for (let k = 0; k < count; k++) {
    const inner = k / count
    const len = c.W * 0.7 * (1 - inner * 0.6)
    b.add(blade, facing(v3(0, 0.02 + inner * c.H * 0.3, 0), dirFrom(k * 2.4, 0.2 + inner * 1.2), v3(len * 0.6, len, len * 0.6), Math.PI / 2 - k * 2.4), 'waxy')
    if (k % 3 === 0) blob(b, dirFrom(k * 2.4, 0.2 + inner * 1.2).multiplyScalar(len * 0.95).add(v3(0, 0.02 + inner * c.H * 0.3, 0)), v3(0.006, 0.006, 0.006), tipColor, 'waxy', 6)
  }
  if (!hasFlower(c)) return
  const top = v3(0.05, c.H * 1.5, 0.02)
  stem(b, [v3(0, c.H * 0.2, 0), v3(0.06, c.H * 0.9, 0.01), top], 0.008, 0.005, '#a8a070', 5)
  for (let k = 0; k < 5; k++) blob(b, top.clone().add(v3(k * 0.012, -k * 0.03, 0)), v3(0.014, 0.022, 0.014), c.flower, 'petal', 8)
}

const column_cactus: Recipe = (b, c) => {
  const column = revolve('cactus', (t) => [Math.sin(Math.min(1, t * 1.15 + 0.08) * Math.PI * 0.5) ** 0.3 * (1 - Math.max(0, t - 0.82) * 4.5) ** 0.5 + 0.0, t], {
    rings: 20,
    sides: 40,
    mod: (_t, a) => 1 + 0.1 * Math.cos(a * 8),
  })
  const spines = new THREE.Color('#f0ead0')
  const arms: [number, number, number][] = c.stage === 'seedling' ? [] : [[0.8, 0.45, 0.55], [-2.2, 0.3, 0.45]]
  const body = (center: THREE.Vector3, r: number, h: number) => {
    b.add(column, at(center, v3(r, h, r)), 'waxy', c.leaf)
    for (let k = 0; k < 8; k++)
      for (let j = 1; j < 7; j++) {
        const a = (k / 8) * Math.PI * 2
        blob(b, center.clone().add(v3(Math.cos(a) * r * 1.08, (h * j) / 7.5, Math.sin(a) * r * 1.08)), v3(r * 0.07, r * 0.07, r * 0.07), spines, 'matte', 4)
      }
  }
  const r = Math.min(0.13, c.W * 0.22)
  body(v3(0, 0, 0), r, c.H)
  for (const [yaw, at01, len] of arms.slice(0, c.style.leafiness > 0.8 ? 2 : 1)) {
    const out = dirFrom(yaw, 0)
    const elbow = out.clone().multiplyScalar(r * 1.8).setY(c.H * at01)
    stem(b, [out.clone().multiplyScalar(r * 0.6).setY(c.H * at01 - 0.02), elbow], r * 0.45, r * 0.45, c.leaf, 12, 'waxy')
    body(elbow, r * 0.6, c.H * len)
  }
  if (hasFlower(c)) for (let k = 0; k < 3; k++) flowerAt(b, c, v3(Math.cos(k * 2) * r * 0.5, c.H * 0.98, Math.sin(k * 2) * r * 0.5), v3(0, 1, 0), 0.08, k)
}

const fern: Recipe = (b, c) => {
  const pinna = (color: string) => ({ color, profile: 'lance' as const, aspect: 0.32, teeth: 5, tooth: 0.25, fold: 0.15, curl: 0.04, segs: [6, 2] as [number, number] })
  const leafTones = tones(c)
  const count = c.stage === 'seedling' ? 4 : countFor(16, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const inner = k / count
    frond(b, orient(v3(0, 0.02, 0), dirFrom(k * 2.4, 0.9 - inner * 0.1 + (k % 2) * 0.25)), {
      length: Math.max(c.H, c.W * 0.55) * (0.8 + c.rand() * 0.3),
      pinnae: 18,
      pinna: pinna(leafTones[k % 3]),
      pinnaLength: c.W * 0.12,
      arch: 0.5,
      angle: 1.1,
    })
  }
}

const grass_tuft: Recipe = (b, c) => {
  const leafTones = tones(c)
  const count = c.stage === 'seedling' ? 5 : countFor(30, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const r = 0.04 * Math.sqrt(k / count)
    b.add(leaf({ color: leafTones[k % 3], profile: 'linear', aspect: 0.05, fold: 0.5, curl: 0.45, tip: 0.12, segs: [12, 2] }), orient(dirFrom(k * 2.4, 0).multiplyScalar(r), dirFrom(k * 2.4, 1.0 + (k % 5) * 0.08), 0, c.H * (0.9 + c.rand() * 0.3)))
  }
  if (hasFlower(c)) for (let k = 0; k < 4; k++) spike(b, facing(dirFrom(k * 1.6, 0).multiplyScalar(0.05).setY(c.H * 1.1), dirFrom(k * 1.6, 1.3)), { color: c.flower, size: c.H * 0.25 }, 8, 0.06, '#a8a070')
}

const trailing_vine: Recipe = (b, c) => {
  if (c.stage === 'seedling') return seedling(b, c)
  const leafTones = tones(c)
  const count = countFor(6, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const out = dirFrom((k / count) * Math.PI * 2 + 0.3, 0)
    const drop = c.H * (0.6 + c.rand() * 0.7)
    const vine = [out.clone().multiplyScalar(0.03).setY(0.02), out.clone().multiplyScalar(0.22).setY(0.07), out.clone().multiplyScalar(0.37).setY(-0.02), out.clone().multiplyScalar(0.41).setY(-drop * 0.5), out.clone().multiplyScalar(0.44).setY(-drop)]
    stem(b, vine, 0.006, 0.004, '#6a8a45', 4)
    along(c, vine, { count: countFor(8, c.density, c.style.leafiness), from: 0.08, size: () => c.W * 0.18 * c.leafSize, pitch: 0, forward: -0.2 }, (p, d, s, t, j) => {
      leafPlacer(b, c, leafTones[j % 3])(p, v3(d.x + out.x, d.y * 0.3 - 0.2, d.z + out.z).normalize(), s, t, j)
      if (hasFlower(c) && j % 3 === 1) flowerAt(b, c, p.clone().addScaledVector(out, 0.03), v3(out.x, 0.3, out.z).normalize(), 0.08, j)
    })
  }
}

const climber: Recipe = (b, c) => {
  if (c.stage === 'seedling') return seedling(b, c)
  const ring = (y: number, r: number) => {
    for (let k = 0; k < 16; k++) {
      const a0 = (k / 16) * Math.PI * 2
      const a1 = ((k + 1) / 16) * Math.PI * 2
      stem(b, [v3(Math.cos(a0) * r, y, Math.sin(a0) * r), v3(Math.cos(a1) * r, y, Math.sin(a1) * r)], 0.006, 0.006, '#4a4a48', 4)
    }
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.4
    stem(b, [v3(Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24), v3(Math.cos(a) * 0.06, c.H * 1.05, Math.sin(a) * 0.06)], 0.007, 0.006, '#4a4a48', 4)
  }
  for (const t of [0.3, 0.6, 0.85]) ring(c.H * t, 0.24 - 0.18 * t)
  const leafTones = tones(c)
  for (let v = 0; v < 2; v++) {
    const vine = Array.from({ length: 20 }, (_, i) => {
      const t = i / 19
      const a = t * Math.PI * 5 + v * Math.PI
      const r = 0.24 - 0.18 * t * 1.05
      return v3(Math.cos(a) * r, c.H * t, Math.sin(a) * r)
    })
    stem(b, vine, 0.007, 0.004, '#5a8a3a', 4)
    along(c, vine, { count: countFor(18, c.density, c.style.leafiness), from: 0.05, size: () => c.W * 0.34 * c.leafSize, pitch: 0.1, forward: 0.1 }, (p, d, s, t, k) => {
      leafPlacer(b, c, leafTones[k % 3])(p, d, s, t, k)
      if (k % 3 === 1 && hasFlower(c)) flowerAt(b, c, p.clone().addScaledVector(d, 0.04), d, 0.09, k)
      if (k % 4 === 2 && hasFruit(c)) fruitAt(b, c, p.clone().addScaledVector(d, 0.03), t < 0.6 ? 1 : 0.2, 0.9, k)
    })
  }
}

// Side shoots off each limb, so the crown has a branching frame that still reads as a tree once its leaves are gone.
function twigs(c: Ctx, paths: Path[]): Path[] {
  return paths.flatMap((path) =>
    [0.38, 0.6, 0.82].map((t) => {
      const from = pointOn(path, t)
      const out = tangentOn(path, t).add(dirFrom(c.rand() * Math.PI * 2, 0.35).multiplyScalar(1.4)).normalize()
      const reach = c.W * (0.2 - t * 0.08) * (0.8 + c.rand() * 0.4)
      return [from, from.clone().addScaledVector(out, reach * 0.55), from.clone().addScaledVector(out, reach).add(v3(0, reach * 0.3, 0))]
    }),
  )
}

// Spring blossom along the limbs and side shoots, ahead of the leaves: clusters of small open flowers, white or the
// species' colour, blushed at the heart.
function blossom(b: Builder, c: Ctx, paths: Path[]) {
  const heart = blendHex(c.flower, FOLIAGE.blush, 0.6)
  const petal = blendHex(c.flower, FOLIAGE.blush, 0.3)
  const pale = blendHex(c.flower, FOLIAGE.blush, 0.14)
  for (const path of paths)
    along(c, path, { count: 7, from: 0.15, size: () => 0.046 * c.leafSize, pitch: 0.25, forward: 0.2, twist: 2.4 }, (p, d, s, _t, k) => {
      for (let n = 0; n < 3; n++) {
        const at = p.clone().addScaledVector(d, c.W * 0.03 * (n + 1)).addScaledVector(dirFrom(k * 1.9 + n * 2.1, n * 0.4 - 0.3), s)
        const face = d.clone().add(dirFrom(n * 1.6 + k, 0.5)).normalize()
        radialPetals(b, facing(at, face, 1, n), { color: n % 2 ? petal : pale, profile: 'round', aspect: 0.9, cup: 0.15, fold: 0, curl: -0.05, vein: 0.02, tip: 0.04, segs: [4, 2] }, 5, s, 0.25)
        b.add(coneGeo(4), facing(at, face, v3(s * 0.2, s * 0.25, s * 0.2)), 'petal', heart)
      }
    })
}

// Winter buds at the tips of the bare shoots.
function buds(b: Builder, shoots: Path[]) {
  for (const shoot of shoots) blob(b, tipOf(shoot), v3(0.007, 0.011, 0.007), '#7a3a32', 'matte', 5)
}

// A few of autumn's leaves lying on the soil.
function fallen(b: Builder, c: Ctx, colors: string[]) {
  for (let k = 0; k < 7; k++) {
    const a = k * 2.4 + c.rand()
    const r = 0.05 + c.rand() * 0.09
    b.add(leaf({ color: colors[k % 3], profile: 'ovate', aspect: 0.55, fold: 0.1, curl: -0.05, segs: [5, 2] }), orient(v3(Math.cos(a) * r, 0.006, Math.sin(a) * r), dirFrom(a + 1.3, -0.02), c.rand() * 3, 0.07))
  }
}

const small_tree: Recipe = (b, c) => {
  if (c.stage === 'seedling') return seedling(b, c)
  const top = v3(0.02, c.H * 0.4, 0)
  stem(b, [v3(0, 0, 0), v3(-0.01, c.H * 0.2, 0.01), top], 0.035, 0.024, BARK, 7)
  const paths = branches(c, 7, { height: c.H * 0.6, spread: c.W * 0.85, base: 0.01, lean: 0.5, rise: 0.8 }).map((p) => p.map((q) => q.add(top)))
  drawPaths(b, paths, 0.016, 0.006, BARK)
  const shoots = twigs(c, paths)
  drawPaths(b, shoots, 0.008, 0.003, BARK, 4)
  const leafTones = tones(c)
  for (const [i, path] of paths.entries())
    along(c, path, { count: countFor(16, c.density, c.style.leafiness), from: 0.2, size: () => c.W * 0.18 * c.leafSize, pitch: 0.25, forward: 0.2 }, leafPlacer(b, c, leafTones[i % 3]))
  if (c.foliage === 'blossom' && hasFlower(c)) blossom(b, c, [...paths, ...shoots])
  else tipsAndFruit(b, c, paths, 0.1)
  if (c.foliage === 'bare') buds(b, shoots)
  if (c.foliage === 'autumn') fallen(b, c, leafTones)
}

const broadleaf_tropical: Recipe = (b, c) => {
  const leafTones = tones(c)
  const count = c.stage === 'seedling' ? 3 : countFor(8, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++) {
    const yaw = k * 2.4
    const out = dirFrom(yaw, 0)
    const reach = c.W * 0.25 * (0.6 + c.rand() * 0.5)
    const end = out.clone().multiplyScalar(reach).setY(c.H * (0.5 + c.rand() * 0.4))
    stem(b, [v3(0, 0, 0), out.clone().multiplyScalar(reach * 0.2).setY(end.y * 0.6), end], 0.01, 0.007, '#5a7a3a', 5)
    const big = c.look.leaf === 'oval' || c.look.leaf === 'lance'
    leafPlacer(b, c, leafTones[k % 3])(end, dirFrom(yaw, -0.1), c.W * (big ? 0.5 : 0.4) * c.leafSize, 0, k)
  }
  if (hasFlower(c)) for (let k = 0; k < 2; k++) flowerAt(b, c, dirFrom(k * 3, 0).multiplyScalar(c.W * 0.1).setY(c.H * 1.05), v3(0, 1, 0), 0.1, k)
}

const bulb: Recipe = (b, c) => {
  const leafTones = tones(c)
  for (let k = 0; k < (c.stage === 'seedling' ? 2 : 5); k++)
    b.add(leaf({ color: leafTones[k % 3], profile: 'lance', aspect: 0.22, fold: 0.35, curl: 0.25, segs: [12, 4] }), orient(v3(0, 0, 0), dirFrom(k * 2.4, 1.05), 0, c.H * 0.75))
  if (c.stage === 'growing' || c.stage === 'seedling') return
  for (let k = 0; k < 2; k++) {
    const top = dirFrom(k * 3 + 0.5, 0).multiplyScalar(0.03).setY(c.H * (1 - k * 0.12))
    stem(b, [v3(0, 0, 0), top], 0.008, 0.007, '#5a8a3a', 5)
    if (c.bloom) flowerAt(b, c, top, v3(0, 1, 0), 0.13, k)
  }
}

const palm: Recipe = (b, c) => {
  const leafTones = tones(c)
  const trunkH = c.stage === 'seedling' ? 0 : c.H * 0.45
  if (trunkH) {
    const trunk = revolve('palm-trunk', (t) => [1 - t * 0.35, t], { rings: 18, sides: 14, mod: (t) => 1 + 0.08 * Math.abs(Math.sin(t * 40)) })
    b.add(trunk, at(v3(0, 0, 0), v3(0.05, trunkH, 0.05)), 'matte', '#8a7656')
  }
  const count = c.stage === 'seedling' ? 3 : countFor(10, c.density, c.style.leafiness)
  for (let k = 0; k < count; k++)
    frond(b, orient(v3(0, trunkH, 0), dirFrom(k * 2.4, 0.9 - (k % 3) * 0.25)), {
      length: c.H * 0.6,
      pinnae: 22,
      pinna: { color: leafTones[k % 3], profile: 'linear', aspect: 0.08, fold: 0.5, curl: 0.2, segs: [8, 2] },
      pinnaLength: c.W * 0.28,
      arch: 0.5,
      angle: 0.8,
    })
}

export const FORM_RECIPES: Record<PlantForm, Recipe> = {
  bushy_herb,
  upright_shrub,
  staked_vine,
  low_fruiting_bush,
  flower_clump,
  flower_spike,
  rosette_succulent,
  column_cactus,
  fern,
  grass_tuft,
  trailing_vine,
  climber,
  small_tree,
  broadleaf_tropical,
  bulb,
  palm,
}
