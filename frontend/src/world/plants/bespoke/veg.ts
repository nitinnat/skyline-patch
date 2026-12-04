import type { Recipe } from '../recipe'
import { at, cylGeo, dirFrom, facing, type LeafSpec, orient, pointOn, shade, stem, v3 } from '../kit'
import { compoundLeaf, cotyledons, roundFruit, seedlingStem, starFlower } from '../parts'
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

export const tomato: Recipe = (b, c) => {
  const { H, W, rand } = c
  const tones = [c.leaf, shade(c.leaf, -0.05).getStyle(), shade(c.leaf, 0.05).getStyle()]
  if (c.stage === 'seedling') {
    const top = seedlingStem(b, 0.15)
    cotyledons(b, top.clone().add(v3(0, -0.02, 0)), 0.08, '#86c35a')
    for (const s of [0, Math.PI])
      compoundLeaf(b, orient(top, dirFrom(s + 0.6, 0.7)), { length: 0.07, pairs: 1, leaflet: tomatoLeaflet(c.leaf), size: 0.045, droop: 0.1 })
    return
  }
  const stemColor = '#5f8b3b'
  b.add(cylGeo(7), at(v3(0.03, 0, -0.07), v3(0.016, H * 1.1, 0.016)), 'matte', '#c4a066')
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
      leaflet: tomatoLeaflet(tones[k % 3]),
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
    const yaw = ti * 2.1 + 0.8
    const out = dirFrom(yaw, -0.1)
    const knee = p.clone().addScaledVector(out, W * 0.12).add(v3(0, 0.02, 0))
    const n = small ? 6 : 3
    const nodes = Array.from({ length: n }, (_, i) => knee.clone().addScaledVector(out, i * radius * 1.7).add(v3(Math.sin(i * 2.2) * radius, -i * radius * 0.6 - 0.02, 0)))
    stem(b, [p, knee, ...nodes], 0.009, 0.005, stemColor, 4)
    const flowersOnly = ti === 2
    const ripe = ripeness(n)
    nodes.forEach((q, i) => {
      if (flowersOnly || (ti === 1 && i >= n - 2)) {
        starFlower(b, facing(q.clone().add(v3(0, -0.012, 0)), v3(out.x, -1.4, out.z)), { color: c.flower, size: 0.05, center: '#e3b21c', reflex: 0.4 })
      } else {
        const hang = q.clone().add(v3(0, -0.015, 0))
        stem(b, [q, hang], 0.004, 0.004, stemColor, 3)
        roundFruit(b, at(hang, 1, rand() * 6), c.fruit(ripe[i]), radius * (0.9 + rand() * 0.2))
      }
    })
  })
}
