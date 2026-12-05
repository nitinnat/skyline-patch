import type { FarmOut, FarmPot, QuestKind, Yard } from '../api/types'
import { RIM } from './follow'
import { BUILDINGS, owned, type Point } from './grid'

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
  x: number
  z: number
}

export interface FarmPlan {
  width: number
  depth: number
  ground: Record<Ground, Point[]>
  trees: Tree[]
  woods: Tree[]
  posts: Point[]
  rails: Rail[]
  gates: Gate[]
  buildings: PlannedBuilding[]
  pots: PlannedPot[]
  decorations: PlannedDecoration[]
}

// The marker a pot shows when it has several open quests, in the order garden mode uses.
const MARKS: QuestKind[] = ['protect', 'water', 'bring_out', 'look_in']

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

// The woods round the map, `RIM` tiles deep: thick along its edge, thinning out into glades further off.
function woods(width: number, depth: number) {
  const trees: Tree[] = []
  for (let y = -RIM; y < depth + RIM; y++)
    for (let x = -RIM; x < width + RIM; x++) {
      const out = Math.max(-1 - x, x - width, -1 - y, y - depth)
      if (out >= 0 && hash(x, y, 6) < (out < 2 ? 0.7 : 0.18)) trees.push(treeAt(x, y))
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

export function planFarm(farm: FarmOut): FarmPlan {
  const { rows, yards, width, height } = farm.layout
  const tile = (x: number, y: number) => rows[y]?.[x]
  const beds = yards.filter(({ kind }) => kind === 'bed')
  const plan: FarmPlan = {
    width,
    depth: height,
    ground: { grass: [], path: [], yard: [], soil: [] },
    trees: [],
    woods: woods(width, height),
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
      const mark = MARKS.find((kind) => pot.open_quest_kinds.includes(kind)) ?? (pot.new_milestone ? 'milestone' : null)
      return { pot, ...middle, bed: beds.some((yard) => inside(yard, at)), mark }
    }),
    decorations: owned(farm).flatMap(({ decoration: { id, item_key, x, y }, item: { w, h } }) =>
      x === null || y === null ? [] : [{ id, key: item_key, tile: { x, y }, x: x + w / 2, z: y + h / 2 }],
    ),
  }
  rows.forEach((row, y) =>
    [...row].forEach((kind, x) => {
      const at = { x, y }
      if (kind === 'p') plan.ground.path.push(at)
      else if (kind === 'y') plan.ground[beds.some((yard) => inside(yard, at)) ? 'soil' : 'yard'].push(at)
      else plan.ground.grass.push(at)
      if (kind === 't') plan.trees.push(treeAt(x, y))
      if (kind !== 'f') return
      plan.posts.push(at)
      if (tile(x + 1, y) === 'f') plan.rails.push({ x: x + 1, z: y + 0.5, along: 'x' })
      if (tile(x, y + 1) === 'f') plan.rails.push({ x: x + 0.5, z: y + 1, along: 'z' })
    }),
  )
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
