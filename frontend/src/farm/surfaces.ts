import { LANDSCAPE, LITTER, PETALS, type WorldLook } from '../world/palette'

export type Rgb = [number, number, number]
const rgb = (hex: number): Rgb => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const scaled = ([r, g, b]: Rgb, k: number): Rgb => [r * k, g * k, b * k]

const lattice = (x: number, y: number, salt: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 982451653)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const wrap = (n: number, period: number) => ((n % period) + period) % period

// Smooth noise that tiles over the texture, `cells` lattice steps across it.
function noise(u: number, v: number, cells: number, salt: number) {
  const x = u * cells
  const y = v * cells
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const at = (i: number, j: number) => lattice(wrap(ix + i, cells), wrap(iy + j, cells), salt)
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * sx
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * sx
  return top + (bottom - top) * sy
}

// Stones laid at random over the texture, tiling: the nearest and second-nearest stone centres, the nearest one's
// cell (for its own colour) and which way from its centre the point lies (for the light on its top-left).
function stones(u: number, v: number, cells: number, salt: number, jitter = 0.8) {
  const x = u * cells
  const y = v * cells
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let first = 9
  let second = 9
  let cell = 0
  let dx = 0
  let dy = 0
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = wrap(ix + i, cells)
      const cy = wrap(iy + j, cells)
      const px = ix + i + 0.5 + (lattice(cx, cy, salt) - 0.5) * jitter
      const py = iy + j + 0.5 + (lattice(cx, cy, salt + 7) - 0.5) * jitter
      const d = Math.hypot(x - px, y - py)
      if (d < first) {
        second = first
        first = d
        cell = lattice(cx, cy, salt + 13)
        dx = x - px
        dy = y - py
      } else if (d < second) second = d
    }
  return { first, gap: second - first, cell, dx, dy }
}

export const pick = <T>(list: readonly T[], t: number) => list[Math.min(list.length - 1, Math.floor(t * list.length))]

type Painter = (u: number, v: number) => Rgb

const pebbles =
  (tones: readonly number[], fill: number, cells: number): Painter =>
  (u, v) => {
    const { first, cell, dx, dy } = stones(u, v, cells, 3, 0.9)
    const grain = noise(u, v, 48, 5) * 0.16 - 0.08
    if (first > 0.42) return scaled(rgb(fill), 0.92 + grain)
    const lit = 1 + (-dx - dy) * 0.28 - first * 0.18
    return scaled(rgb(pick(tones, cell)), lit + grain)
  }

const paving =
  (tones: readonly number[], grout: number, cells: number, joint: number): Painter =>
  (u, v) => {
    const { gap, cell, dx, dy } = stones(u, v, cells, 11, 0.85)
    const grain = noise(u, v, 32, 9) * 0.14 - 0.07 + noise(u, v, 6, 4) * 0.08
    if (gap < joint) return scaled(rgb(grout), 0.95 + grain)
    const bevel = Math.min(1, (gap - joint) / (joint * 2.2))
    const lit = 0.84 + 0.16 * bevel + (-dx - dy) * 0.05
    return scaled(rgb(pick(tones, cell)), lit + grain)
  }

// Running bond, four bricks to a tile along and eight rows down the two-tile texture.
const bricks: Painter = (u, v) => {
  const row = Math.floor(v * 8)
  const along = u * 4 + (row % 2) * 0.5
  const column = Math.floor(along)
  const fx = along - column
  const fy = v * 8 - row
  const mortar = Math.min(fx, 1 - fx) * 2 < 0.07 || Math.min(fy, 1 - fy) * 2 < 0.13
  const grain = noise(u, v, 40, 6) * 0.12 - 0.06
  if (mortar) return scaled(rgb(LANDSCAPE.mortar), 0.96 + grain)
  const edge = Math.min(Math.min(fx, 1 - fx) * 8, Math.min(fy, 1 - fy) * 4, 1)
  const tone = lattice(wrap(column, 4), row, 21)
  return scaled(rgb(pick(LANDSCAPE.brick, tone)), 0.86 + 0.14 * edge + grain)
}

// Shredded bark: long chips, each lying its own way, over dark crumbs. Chips overlap, the nearest on top.
const CHIPS = 18
const mulch: Painter = (u, v) => {
  const x = u * CHIPS
  const y = v * CHIPS
  let best = 9
  let cell = 0
  for (let j = -2; j <= 2; j++)
    for (let i = -2; i <= 2; i++) {
      const cx = wrap(Math.floor(x) + i, CHIPS)
      const cy = wrap(Math.floor(y) + j, CHIPS)
      const dx = x - (Math.floor(x) + i + lattice(cx, cy, 17))
      const dy = y - (Math.floor(y) + j + lattice(cx, cy, 18))
      const turn = lattice(cx, cy, 19) * Math.PI
      const along = dx * Math.cos(turn) + dy * Math.sin(turn)
      const across = (dy * Math.cos(turn) - dx * Math.sin(turn)) * 3.2
      const d = Math.hypot(along, across)
      if (d < best) {
        best = d
        cell = lattice(cx, cy, 20)
      }
    }
  const grain = noise(u, v, 96, 8) * 0.2 - 0.1
  if (best > 0.75) return scaled(rgb(LANDSCAPE.mulch[3]), 0.9 + grain)
  return scaled(rgb(pick(LANDSCAPE.mulch, cell)), 1.08 - best * 0.35 + grain)
}

const soil: Painter = (u, v) => {
  const crumbs = noise(u, v, 40, 12)
  const clods = noise(u, v, 10, 13)
  const colour = mixRgb(rgb(LANDSCAPE.soil[0]), rgb(LANDSCAPE.soil[1]), crumbs * 0.7 + clods * 0.3)
  return scaled(colour, crumbs > 0.78 ? 1.18 : 1)
}

export const PAINTERS: Record<string, Painter> = {
  gravel: pebbles(LANDSCAPE.gravel, LANDSCAPE.gravelFill, 13),
  gravel_path: pebbles(LANDSCAPE.pathGravel, LANDSCAPE.pathFill, 15),
  mulch,
  flagstone: paving(LANDSCAPE.flagstone, LANDSCAPE.grout, 2.2, 0.07),
  stone_path: paving(LANDSCAPE.cobble, LANDSCAPE.grout, 4, 0.1),
  brick: bricks,
  flower_border: soil,
}

// The season on top of a surface: fallen leaves, a few spring petals. Snow lies only when the weather brings it.
export function seasoned(paint: Painter, look: WorldLook): (u: number, v: number) => Rgb {
  const { autumn, spring } = look.mix
  return (u, v) => {
    let out = paint(u, v)
    const leaf = stones(u, v, 9, 51, 0.9)
    if (autumn && leaf.cell < 0.16 * autumn && Math.hypot(leaf.dx * 1.6, leaf.dy) < 0.24)
      out = scaled(rgb(pick(LITTER, leaf.cell / (0.16 * autumn))), 0.9 + leaf.dx * 0.3)
    const petal = stones(u, v, 12, 61, 0.9)
    if (spring && petal.cell < 0.07 * spring && petal.first < 0.12) out = rgb(pick(PETALS, petal.cell / (0.07 * spring)))
    return out
  }
}

const SAMPLE_PX = 48
const samples = new Map<string, string | null>()

// A swatch chip's sample of a surface, painted as the farm paints its ground: a tile's worth of its texture, or null
// where there is no canvas to paint on.
export function surfaceSample(kind: string) {
  const paint = PAINTERS[kind]
  if (!paint) return null
  if (!samples.has(kind)) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SAMPLE_PX
    const context = canvas.getContext('2d')
    if (context) {
      const image = context.createImageData(SAMPLE_PX, SAMPLE_PX)
      for (let j = 0; j < SAMPLE_PX; j++)
        for (let i = 0; i < SAMPLE_PX; i++) {
          const [r, g, b] = paint((i + 0.5) / SAMPLE_PX / 2, (j + 0.5) / SAMPLE_PX / 2)
          image.data.set([Math.min(255, r), Math.min(255, g), Math.min(255, b), 255], (j * SAMPLE_PX + i) * 4)
        }
      context.putImageData(image, 0, 0)
    }
    samples.set(kind, context && canvas.toDataURL())
  }
  return samples.get(kind) ?? null
}
