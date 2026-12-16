import type { FarmOut, FarmPot, Land, QuestKind, Tiles, Yard } from '../api/types'
import { RIM } from './follow'
import { BUILDINGS, owned, type Point } from './grid'
import { middleOf } from './turns'

export type Ground = 'grass' | 'path' | 'yard' | 'soil'
export type Building = (typeof BUILDINGS)[number]

export interface Tree {
  x: number
  z: number
  scale: number
  turn: number
  pine: boolean
}

export interface Rail {
  x: number
  z: number
  along: 'x' | 'z'
}

export interface Gate {
  x: number
  z: number
  name: string
  side: 1 | -1
}

export interface PlannedBuilding {
  name: Building
  x: number
  z: number
  w: number
  d: number
  door: number
}

export interface PlannedPot {
  pot: FarmPot
  x: number
  z: number
  bed: boolean
  mark: QuestKind | 'milestone' | null
}

export interface PlannedDecoration {
  id: number
  key: string
  tile: Point
  turns: number
  lit: boolean
  x: number
  z: number
}

// Land for sale, its overgrown tiles (the brook's banks stay clear), and its tiles beyond the map, which take the
// meadow's ground already so it does not change colour once bought.
export interface Wild {
  land: Land & { gap: Tiles; stake: [number, number] }
  tiles: Point[]
  ground: Point[]
}

// The map and the land beyond it, with its own ring of trees.
export interface World {
  right: number
  bottom: number
}

export interface FarmPlan {
  width: number
  depth: number
  world: World
  ground: Record<Ground, Point[]>
  trees: Tree[]
  woods: Tree[]
  wilds: Wild[]
  scenery: Record<'o' | 'b' | 'k' | 'd', Point[]>
  posts: Point[]
  rails: Rail[]
  gates: Gate[]
  buildings: PlannedBuilding[]
  pots: PlannedPot[]
  decorations: PlannedDecoration[]
}

// The marker a pot shows when it has several open quests, in the order garden mode uses.
const MARKS: QuestKind[] = ['protect', 'water', 'bring_out', 'look_in']

export const markOf = (pot: FarmPot): PlannedPot['mark'] => MARKS.find((kind) => pot.open_quest_kinds.includes(kind)) ?? (pot.new_milestone ? 'milestone' : null)

const hash = (x: number, y: number, salt: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453
  return n - Math.floor(n)
}

const treeAt = (x: number, y: number): Tree => ({
  x: x + 0.5 + (hash(x, y, 1) - 0.5) * 0.4,
  z: y + 0.5 + (hash(x, y, 2) - 0.5) * 0.4,
  scale: 0.8 + hash(x, y, 3) * 0.45,
  turn: hash(x, y, 4) * Math.PI * 2,
  pine: hash(x, y, 5) < 0.35,
})

const tilesOf = ({ x, y, w, h }: Tiles): Point[] =>
  Array.from({ length: w * h }, (_, i) => ({ x: x + (i % w), y: y + Math.floor(i / w) }))

// The woods round the world, `RIM` tiles deep. The land beyond the map stands in them, thick with trees but for the
// clearings `open` leaves; past it they thin out into glades.
function woods(width: number, depth: number, { right, bottom }: World, open: (x: number, y: number) => boolean) {
  const trees: Tree[] = []
  for (let y = -RIM; y < bottom + RIM; y++)
    for (let x = -RIM; x < right + RIM; x++) {
      if ((x >= 0 && x < width && y >= 0 && y < depth) || open(x, y)) continue
      const out = Math.max(-1 - x, x - right, -1 - y, y - bottom)
      if (out < 0 || hash(x, y, 6) < (out < 2 ? 0.7 : 0.18)) trees.push(treeAt(x, y))
    }
  return trees
}

const inside = ({ x, y, w, h }: Yard, at: Point) => at.x >= x && at.x < x + w && at.y >= y && at.y < y + h

export const centre = ({ x, y }: Point) => ({ x: x + 0.5, z: y + 0.5 })

// How a pot covering several cells is shaped, as garden mode does it: the pot stretched over its footprint and a
// little taller, the plants a little larger.
export const footprintScale = ({ w, h }: { w: number; h: number }) => ({
  pot: [w, Math.min(w, h) ** 0.7, h] as const,
  plant: Math.min(w, h) ** 0.4,
})

export function plantSpots(count: number): [number, number][] {
  if (count < 2) return [[0, 0]]
  return Array.from({ length: count }, (_, i) => {
    const a = -Math.PI / 2 + (i / count) * Math.PI * 2
    return [Math.sin(a) * 0.5, Math.cos(a) * 0.5]
  })
}

// Land for sale is overgrown, and the scenery of every plot shows whether it is bought or not.
function carved(land: Land[]) {
  const kinds = new Map<string, string>()
  for (const { owned, wild, gap } of land)
    if (!owned) for (const at of [wild, ...(gap ? [gap] : [])].flatMap(tilesOf)) kinds.set(`${at.x},${at.y}`, 'w')
  for (const [x, y, kind] of land.flatMap(({ features }) => features)) kinds.set(`${x},${y}`, kind)
  return kinds
}

export function planFarm(farm: FarmOut): FarmPlan {
  const { yards, width, height } = farm.layout
  const gaps = farm.land.flatMap(({ gap }) => (gap ? [gap] : []))
  // The trees either side of a gap in the tree line stand a little back from it and smaller, so it reads as a way in.
  const clearOf = (tree: Tree, x: number, y: number): Tree => {
    const gap = gaps.find((near) => x >= near.x - 1 && x <= near.x + near.w && y >= near.y - 1 && y <= near.y + near.h)
    if (!gap) return tree
    const away = { x: tree.x - (gap.x + gap.w / 2), z: tree.z - (gap.y + gap.h / 2) }
    const length = Math.hypot(away.x, away.z)
    return { ...tree, x: tree.x + (away.x / length) * 0.25, z: tree.z + (away.z / length) * 0.25, scale: tree.scale * 0.8 }
  }
  const kinds = carved(farm.land)
  const world = {
    right: Math.max(width, ...farm.land.map(({ rect }) => rect.x + rect.w + 2)),
    bottom: Math.max(height, ...farm.land.map(({ rect }) => rect.y + rect.h + 2)),
  }
  const carve = (x: number, y: number) => kinds.get(`${x},${y}`)
  const rows = farm.layout.rows.map((row, y) => [...row].map((kind, x) => carve(x, y) ?? kind).join(''))
  const tile = (x: number, y: number) => rows[y]?.[x]
  const beds = yards.filter(({ kind }) => kind === 'bed')
  const plan: FarmPlan = {
    width,
    depth: height,
    world,
    ground: { grass: [], path: [], yard: [], soil: [] },
    trees: [],
    woods: woods(width, height, world, (x, y) => carve(x, y) !== undefined),
    wilds: farm.land.flatMap(({ gap, stake, ...land }) => {
      if (!gap || !stake) return []
      const water = (x: number, y: number) => ['b', 'k'].includes(carve(x, y) ?? '')
      const banks = (x: number, y: number) => [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => water(x + dx, y + dy)))
      const tiles = [land.wild, gap].flatMap(tilesOf).filter(({ x, y }) => carve(x, y) === 'w' && !banks(x, y))
      const ground = tilesOf(land.rect).filter(({ x, y }) => x >= width || y >= height)
      return [{ land: { ...land, gap, stake }, tiles, ground }]
    }),
    scenery: { o: [], b: [], k: [], d: [] },
    posts: [],
    rails: [],
    gates: [],
    buildings: BUILDINGS.map((name) => {
      const { x, y, w, h, door } = farm.layout[name]
      return { name, x: x + w / 2, z: y + h / 2, w, d: h, door: door[0] + 0.5 - (x + w / 2) }
    }),
    pots: farm.pots.map((pot) => {
      const at = { x: pot.tile_x, y: pot.tile_y }
      const middle = { x: pot.tile_x + pot.w / 2, z: pot.tile_y + pot.h / 2 }
      return { pot, ...middle, bed: beds.some((yard) => inside(yard, at)), mark: markOf(pot) }
    }),
    decorations: owned(farm).flatMap(({ decoration: { id, item_key, x, y, turns, lit }, item }) =>
      x === null || y === null ? [] : [{ id, key: item_key, tile: { x, y }, turns, lit, ...middleOf(item, { x, y }, turns) }],
    ),
  }
  rows.forEach((row, y) =>
    [...row].forEach((kind, x) => {
      const at = { x, y }
      if (kind === 'p') plan.ground.path.push(at)
      else if (kind === 'y') plan.ground[beds.some((yard) => inside(yard, at)) ? 'soil' : 'yard'].push(at)
      else plan.ground.grass.push(at)
      if (kind === 't') plan.trees.push(clearOf(treeAt(x, y), x, y))
      if (kind !== 'f') return
      plan.posts.push(at)
      if (tile(x + 1, y) === 'f') plan.rails.push({ x: x + 1, z: y + 0.5, along: 'x' })
      if (tile(x, y + 1) === 'f') plan.rails.push({ x: x + 0.5, z: y + 1, along: 'z' })
    }),
  )
  for (const [x, y, kind] of farm.land.flatMap(({ features }) => features)) plan.scenery[kind].push({ x, y })
  const doors = BUILDINGS.map((name) => farm.layout[name].door)
  plan.gates = yards.map((yard) => {
    const x = yard.x + Math.floor(yard.w / 2)
    const at = centre({ x, y: yard.y - 2 })
    const room = (side: number) =>
      Math.min(...doors.filter(([doorX]) => Math.sign(doorX - x) === side).map(([doorX]) => Math.abs(doorX - x)))
    return { ...at, name: yard.name, side: room(1) > room(-1) ? 1 : -1 }
  })
  return plan
}
