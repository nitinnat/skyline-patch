import type { FarmOut, LandscapeLayer, Material } from '../api/types'
import { freeForDecoration, laid, type Point, spotKey, within } from './grid'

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

// A meadow's mown trail is drawn with the landscaping stroke, one drag from where it starts to where its bench stands.
export const TRAIL = 'mown_trail'

// Open grass on land he owns, where a trail can be mown in place of the one there now.
function mowable(farm: FarmOut, spots: Spot[]) {
  const unmown = { ...farm, land: farm.land.map((land) => ({ ...land, trail: [] })) }
  return spots.filter((spot) => farm.land.some(({ owned, rect }) => owned && within(rect, spot)) && freeForDecoration(unmown, spot))
}

// The spots a stroke of `tool` would change: those it may go on and that do not have it already. Grass changes only
// what is laid.
export const changes = (farm: FarmOut, tool: Tool, spots: Spot[]) =>
  tool.kind === TRAIL
    ? mowable(farm, spots)
    : spots.filter((spot) => (tool.kind ? canLandscape(farm, spot) : true) && laidOn(farm, spot) !== tool.kind)

// A drag's tiles in the order it crossed them as a trail of steps, each from the one before: a diagonal step goes
// across first, then down.
export function trailOf(spots: Point[]): [number, number][] {
  const trail: Point[] = []
  for (const spot of spots) {
    const last = trail.at(-1)
    if (last && last.x !== spot.x && last.y !== spot.y) trail.push({ x: spot.x, y: last.y })
    trail.push(spot)
  }
  return trail.map(({ x, y }) => [x, y])
}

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
  [TRAIL]: 0xa9cf78,
  box_shrub: 0x4e8a46,
  flowering_shrub: 0xf2a7c3,
  conifer: 0x2f7d55,
  ornamental_tree: 0xd4517f,
}
const CLEAR = 0xe0402a
export const swatchOf = ({ kind, group }: Tool) => (kind ? SWATCH[kind] : group === 'ground' || group === 'path' ? SWATCH.grass : CLEAR)

export type Links = { up: boolean; right: boolean; down: boolean; left: boolean }

const linksBy = (joins: (at: Point) => boolean, { x, y }: Point): Links => ({
  up: joins({ x, y: y - 1 }),
  right: joins({ x: x + 1, y }),
  down: joins({ x, y: y + 1 }),
  left: joins({ x: x - 1, y }),
})

function laidPath(farm: FarmOut) {
  const paths = new Set(farm.landscaping.filter(({ layer }) => layer === 'path').map(({ key }) => key))
  return (at: Point) => paths.has(laidOn(farm, { ...at, layer: 'ground' }) ?? '')
}

// Which sides of a path tile its path runs out of: to a path laid next to it, or to the farm's own path and doors.
export function pathLinks(farm: FarmOut, at: Point): Links {
  const laidAt = laidPath(farm)
  return linksBy((side) => rowAt(farm, side) === 'p' || laidAt(side), at)
}

// Which sides of a tile of the farm's own path it runs out of: to more of it, a path laid beside it, a balcony's
// walkway or a building's door. Every other side is kerbed.
export function farmPathLinks(farm: FarmOut, at: Point): Links {
  const laidAt = laidPath(farm)
  return linksBy((side) => 'pyCSHG'.includes(rowAt(farm, side)) || laidAt(side), at)
}

export const PATH_PIECES = ['end', 'straight', 'corner', 'tee', 'cross'] as const
export type PathPiece = (typeof PATH_PIECES)[number]
// The sides each authored piece runs out of, laid unturned.
export const PIECE_LINKS: Record<PathPiece, Links> = {
  end: { up: true, right: false, down: false, left: false },
  straight: { up: true, right: false, down: true, left: false },
  corner: { up: true, right: true, down: false, left: false },
  tee: { up: true, right: true, down: false, left: true },
  cross: { up: true, right: true, down: true, left: true },
}

// The sides `links` runs out of once turned a quarter `turns` times about the up axis the way three.js turns, which
// takes up to the left.
const quarter = ({ up, right, down, left }: Links): Links => ({ up: right, right: down, down: left, left: up })
export const turnLinks = (links: Links, turns: number): Links => (turns ? turnLinks(quarter(links), turns - 1) : links)

// The authored piece a tile of the farm's path is laid with, and every quarter turn that fits it to `links`. A tile
// that joins nothing is laid as an end.
export function pathPiece(links: Links): { piece: PathPiece; turns: number[] } {
  const fits = ({ up, right, down, left }: Links) => up === links.up && right === links.right && down === links.down && left === links.left
  for (const piece of PATH_PIECES) {
    const turns = [0, 1, 2, 3].filter((turn) => fits(turnLinks(PIECE_LINKS[piece], turn)))
    if (turns.length) return { piece, turns }
  }
  return { piece: 'end', turns: [0] }
}
