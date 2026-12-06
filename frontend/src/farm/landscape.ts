import type { FarmOut, LandscapeLayer, Material } from '../api/types'
import { freeForDecoration, laid, type Point, spotKey } from './grid'

export type Spot = Point & { layer: LandscapeLayer }
export type Group = Material['layer']

// The swatch in hand: a material, or grass (`kind` null) clearing what was laid on that group's spots.
export interface Tool {
  kind: string | null
  group: Group
}

export interface Stroke {
  kind: string | null
  spots: Spot[]
}

export const tilesOnly = (group: Group) => group !== 'edge'
export const layerOf = (group: Group): LandscapeLayer => (group === 'plant' ? 'plant' : 'ground')

const rowAt = ({ layout }: FarmOut, { x, y }: Point) => layout.rows[y]?.[x] ?? 't'

export const edgeSides = ({ x, y, layer }: Spot): [Point, Point] =>
  layer === 'edge_n' ? [{ x, y: y - 1 }, { x, y }] : [{ x: x - 1, y }, { x, y }]

export const laidOn = (farm: FarmOut, spot: Spot) => laid(farm).get(spotKey(spot)) ?? null

// As the farm checks it: ground on grass, a plant where a decoration could stand (or another plant), and an edge with
// grass on one side and no building or stake on either, so a hedge never cuts the path, a door or a gate off.
export function canLandscape(farm: FarmOut, spot: Spot) {
  if (spot.layer === 'ground') return rowAt(farm, spot) === 'g'
  if (spot.layer === 'plant') return freeForDecoration({ ...farm, landscape: [] }, spot)
  const sides = edgeSides(spot)
  const kinds = sides.map((side) => rowAt(farm, side))
  const stakes = farm.land.flatMap(({ stake }) => (stake ? [stake] : []))
  return (
    kinds.includes('g') &&
    !kinds.some((kind) => 'CSH'.includes(kind)) &&
    !sides.some(({ x, y }) => stakes.some(([sx, sy]) => sx === x && sy === y))
  )
}

// The spots a stroke of `tool` would change: those it may go on and that do not have it already. Grass changes only
// what is laid.
export const changes = (farm: FarmOut, tool: Tool, spots: Spot[]) =>
  spots.filter((spot) => (tool.kind ? canLandscape(farm, spot) : true) && laidOn(farm, spot) !== tool.kind)

export const priceOf = (farm: FarmOut, kind: string | null) =>
  farm.landscaping.find(({ key }) => key === kind)?.price ?? 0

// Every tile a drag passes over from `a` to `b`, so a quick drag leaves no gaps.
export function tilesBetween(a: Point, b: Point): Point[] {
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: Math.round(a.x + ((b.x - a.x) * i) / Math.max(steps, 1)),
    y: Math.round(a.y + ((b.y - a.y) * i) / Math.max(steps, 1)),
  }))
}

// The tile edges along the grid lines from corner `a` to corner `b`, across then down. A tile's corner (x, y) is its
// top left; its top edge is `edge_n` and its left edge `edge_w`.
export function edgesBetween(a: Point, b: Point): Spot[] {
  const spots: Spot[] = []
  for (let x = a.x; x !== b.x; x += Math.sign(b.x - x)) spots.push({ x: Math.min(x, x + Math.sign(b.x - x)), y: a.y, layer: 'edge_n' })
  for (let y = a.y; y !== b.y; y += Math.sign(b.y - y)) spots.push({ x: b.x, y: Math.min(y, y + Math.sign(b.y - y)), layer: 'edge_w' })
  return spots
}

// Each swatch's colour, for its chip in the tray and the stroke it paints before it is saved.
export const SWATCH: Record<string, number> = {
  grass: 0x7fb556,
  gravel: 0xc2b8a5,
  mulch: 0x7a4e33,
  flagstone: 0xb3ab9b,
  brick: 0xb5603f,
  flower_border: 0xe8738a,
  gravel_path: 0xdcc9a4,
  stone_path: 0x9f998d,
  edging: 0xa39f92,
  hedge: 0x3f7d40,
  box_shrub: 0x4e8a46,
  flowering_shrub: 0xf2a7c3,
  conifer: 0x2f7d55,
  ornamental_tree: 0xd4517f,
}
const CLEAR = 0xe0402a
export const swatchOf = ({ kind, group }: Tool) => (kind ? SWATCH[kind] : group === 'ground' || group === 'path' ? SWATCH.grass : CLEAR)

export type Links = { up: boolean; right: boolean; down: boolean; left: boolean }

// Which sides of a path tile its path runs out of: to a path laid next to it, or to the farm's own path and doors.
export function pathLinks(farm: FarmOut, { x, y }: Point): Links {
  const paths = new Set(farm.landscaping.filter(({ layer }) => layer === 'path').map(({ key }) => key))
  const joins = (at: Point) => rowAt(farm, at) === 'p' || paths.has(laidOn(farm, { ...at, layer: 'ground' }) ?? '')
  return { up: joins({ x, y: y - 1 }), right: joins({ x: x + 1, y }), down: joins({ x, y: y + 1 }), left: joins({ x: x - 1, y }) }
}
