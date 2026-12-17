import type { CatalogueItem, Decoration, FarmOut, FarmPot, Land, LandscapeLayer, LandscapeTile, Tiles } from '../api/types'
import { sticksAt } from '../wood/sticks'
import { footprint } from './turns'

export type Point = { x: number; y: number }
export type Direction = 'up' | 'left' | 'right' | 'down'
export type Interaction =
  | { kind: 'plant'; potId: number }
  | { kind: 'shop'; focus?: string[] }
  | { kind: 'shed' }
  | { kind: 'home' }
  | { kind: 'land'; key: string }
  | { kind: 'greenhouse'; tray?: number }
  | { kind: 'larder' }
  | { kind: 'press' }
  | { kind: 'bench'; key: string }
  | { kind: 'hive' }
  | { kind: 'henhouse' }
  | { kind: 'wood' }
  | { kind: 'mothSheet' }
  | { kind: 'almanac' }
  | { kind: 'seedTin' }
  | { kind: 'sketchbook' }
export type Owned = { decoration: Decoration; item: CatalogueItem }

const WALKABLE = 'gpyk'

const STEPS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
}
export const DIRECTIONS: Direction[] = ['up', 'left', 'right', 'down']
export const BUILDINGS = ['cottage', 'shop', 'shed'] as const

const key = ({ x, y }: Point) => `${x},${y}`
export const spotKey = ({ x, y, layer }: Point & { layer: LandscapeLayer }) => `${layer}:${x},${y}`
const indexes = new WeakMap<LandscapeTile[], Map<string, string>>()
// What is laid on each spot of the farm, by `spotKey`.
export function laid({ landscape }: FarmOut) {
  let index = indexes.get(landscape)
  if (!index) {
    index = new Map(landscape.map((tile) => [spotKey(tile), tile.kind]))
    indexes.set(landscape, index)
  }
  return index
}
// The tile edge a step from one tile to its neighbour crosses.
export const crossing = (from: Point, to: Point) =>
  from.x === to.x
    ? spotKey({ x: from.x, y: Math.max(from.y, to.y), layer: 'edge_n' })
    : spotKey({ x: Math.max(from.x, to.x), y: from.y, layer: 'edge_w' })
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y
const tileAt = ({ layout }: FarmOut, { x, y }: Point): string | undefined => layout.rows[y]?.[x]
export const surfaceAt = (farm: FarmOut, at: Point) =>
  tileAt(farm, at) === 'g' && !laid(farm).has(spotKey({ ...at, layer: 'ground' })) ? 'grass' : 'path'
const open = (farm: FarmOut, blocked: Set<string>, at: Point) =>
  tileAt(farm, at) !== undefined && !blocked.has(key(at))
const moved = ({ x, y }: Point, direction: Direction): Point => ({
  x: x + STEPS[direction].x,
  y: y + STEPS[direction].y,
})
const neighbours = (at: Point) => DIRECTIONS.map((direction) => moved(at, direction))
export const pointOf = ([x, y]: [number, number]): Point => ({ x, y })
const potAt = (farm: FarmOut, at: Point) => farm.pots.find(({ tiles }) => tiles.some((tile) => same(at, pointOf(tile))))

// Each decoration with its catalogue item, landmark or made piece, a vegetable bed's at the size it is set to.
export const owned = (farm: FarmOut): Owned[] =>
  farm.decorations.flatMap((decoration) => {
    const item = [...farm.catalogue, ...farm.landmarks, ...farm.made].find(({ key }) => key === decoration.item_key)
    const bed = farm.beds.find(({ decoration_id }) => decoration_id === decoration.id)
    return item ? [{ decoration, item: bed ? { ...item, w: bed.w, h: bed.h } : item }] : []
  })

const placed = (farm: FarmOut, moving: number | null = null) =>
  owned(farm).flatMap(({ decoration: { id, x, y, turns }, item }) =>
    id === moving || x === null || y === null ? [] : [{ id, item, tiles: footprint(item, { x, y }, turns) }],
  )

// The tiles of each placed piece of a kind.
export const piecesOf = (farm: FarmOut, key: string) => placed(farm).flatMap(({ item, tiles }) => (item.key === key ? [tiles] : []))

export const decorationAt = (farm: FarmOut, at: Point) =>
  placed(farm).find(({ tiles }) => tiles.some((tile) => same(tile, at)))?.id ?? null

// A meadow's lookout bench stands on the last tile of its mown trail with its back to the tile before, which he sits
// down from.
export const benches = ({ land }: FarmOut) =>
  land.flatMap(({ key, trail }) => {
    if (trail.length < 2) return []
    const tile = pointOf(trail[trail.length - 1])
    const approach = pointOf(trail[trail.length - 2])
    return [{ key, tile, approach, facing: directionTo(approach, tile) }]
  })

export const onTrail = ({ land }: FarmOut, at: Point) => land.some(({ trail }) => trail.some((tile) => same(pointOf(tile), at)))

export function blockedTiles(farm: FarmOut): Set<string> {
  const blocked = new Set(farm.pots.flatMap(({ tiles }) => tiles.map((tile) => key(pointOf(tile)))))
  farm.layout.rows.forEach((row, y) =>
    [...row].forEach((tile, x) => {
      if (!WALKABLE.includes(tile)) blocked.add(key({ x, y }))
    }),
  )
  for (const { item, tiles } of placed(farm)) if (!item.walkable) tiles.forEach((tile) => blocked.add(key(tile)))
  for (const { tile } of benches(farm)) blocked.add(key(tile))
  for (const tile of farm.landscape) {
    if (tile.layer === 'plant') blocked.add(key(tile))
    if (tile.kind === 'hedge') blocked.add(spotKey(tile))
  }
  return blocked
}

// The tiles he can walk to from `from`, fewest steps first, up to `to` if it is among them, and the walk to each.
function explore(farm: FarmOut, blocked: Set<string>, from: Point, to?: Point) {
  const cameFrom = new Map<string, Point>()
  const queue = [from]
  for (const at of queue) {
    if (to && same(at, to)) break
    for (const next of neighbours(at)) {
      if (same(next, from) || cameFrom.has(key(next)) || !open(farm, blocked, next) || blocked.has(crossing(at, next))) continue
      cameFrom.set(key(next), at)
      queue.push(next)
    }
  }
  const walk = (at: Point) => {
    const path: Point[] = []
    for (let step = at; !same(step, from); step = cameFrom.get(key(step)) ?? from) path.push(step)
    return path.reverse()
  }
  return { reached: queue, walk }
}

export function findPath(farm: FarmOut, blocked: Set<string>, from: Point, to: Point): Point[] | null {
  const { reached, walk } = explore(farm, blocked, from, to)
  return reached.some((at) => same(at, to)) ? walk(to) : null
}

export const reachable = (farm: FarmOut, blocked: Set<string>, from: Point) =>
  new Set(explore(farm, blocked, from).reached.map(key))

// The closest he can get to spots that every side of is cut off from him: the reachable tile nearest any of them, by
// the shortest walk among equally near ones.
export function nearestRoute(farm: FarmOut, blocked: Set<string>, from: Point, ...to: Point[]): Point[] {
  const { reached, walk } = explore(farm, blocked, from)
  const distance = (at: Point) => Math.min(...to.map(({ x, y }) => Math.hypot(at.x - x, at.y - y)))
  return walk(reached.reduce((best, at) => (distance(at) < distance(best) ? at : best)))
}

// The camera looks north, so a tall plant hides a hero standing behind it and its leaves can reach over him at its
// side. A visit walks him in front of the pot unless that is more than SIDE_STEPS longer than a side, or BEHIND_STEPS
// longer than behind it.
const SIDE_STEPS = 4
const BEHIND_STEPS = 8

// A pot on ground he cannot reach, such as one placed before the trees came to hide it, is walked to as near as he can
// get.
export function visitRoute(
  farm: FarmOut,
  blocked: Set<string>,
  from: Point,
  pot: Pick<FarmPot, 'tiles' | 'tile_y' | 'h'>,
  ground: Set<string> | null = null,
): Point[] | null {
  const tiles = pot.tiles.map(pointOf)
  const scored = tiles.flatMap((tile) =>
    neighbours(tile).flatMap((beside) => {
      const path = !blocked.has(crossing(beside, tile)) && findPath(farm, blocked, from, beside)
      const extra = beside.y < pot.tile_y ? BEHIND_STEPS : beside.y < pot.tile_y + pot.h ? SIDE_STEPS : 0
      return path ? [{ path, cost: path.length + extra }] : []
    }),
  )
  const route = scored.sort((a, b) => a.cost - b.cost).at(0)?.path ?? null
  return route || !ground || tiles.some((tile) => ground.has(key(tile))) ? route : nearestRoute(farm, blocked, from, ...tiles)
}

export const within = ({ x, y, w, h }: Tiles, at: Point) => at.x >= x && at.x < x + w && at.y >= y && at.y < y + h

type ForSale = Land & { stake: [number, number] }

// Land for sale whose stake the gardener stands at, or, with `plot`, any tile of it: its wild ground or its gap in the trees.
const forSale = (farm: FarmOut, at: Point, plot = false) =>
  farm.land.find(
    (land): land is ForSale =>
      land.stake !== null &&
      (same(at, pointOf(land.stake)) || (plot && (within(land.wild, at) || (land.gap !== null && within(land.gap, at))))),
  )

// The buildings standing on the farm, by what their door leads to: the three that are always there, and the greenhouse
// once it is built. The cottage opens the shop's Home tab.
export const houses = ({ layout }: FarmOut) => [
  ...BUILDINGS.map((name) => ({ ...layout[name], kind: name === 'cottage' ? ('home' as const) : name })),
  ...(layout.greenhouse ? [{ ...layout.greenhouse, kind: 'greenhouse' as const }] : []),
]

// The building, hive, henhouse, moth sheet, fallen sticks or land a tap lands on, by the building's whole footprint or
// door, any tile of the placed hive, henhouse or moth sheet, the tree the sticks lie under, or any tile of the land: the
// panel it opens straight away.
export function panelAt(farm: FarmOut, tap: Point): Interaction | null {
  const house = houses(farm).find(({ door, ...body }) => within(body, tap) || same(tap, pointOf(door)))
  if (house) return { kind: house.kind }
  const piece = placed(farm).find(({ tiles }) => tiles.some((tile) => same(tile, tap)))?.item.key
  if (piece === 'beehive') return { kind: 'hive' }
  if (piece === 'henhouse') return { kind: 'henhouse' }
  if (piece === 'moth_sheet') return { kind: 'mothSheet' }
  if (sticksAt(farm, tap)) return { kind: 'wood' }
  const land = forSale(farm, tap, true)
  return land ? { kind: 'land', key: land.key } : null
}

// A tap on ground he cannot reach, such as under the trees, walks him as near to it as he can get.
export function tapRoute(
  farm: FarmOut,
  blocked: Set<string>,
  from: Point,
  tap: Point,
  ground: Set<string> | null = null,
): Point[] | null {
  const building = houses(farm).find((body) => within(body, tap))
  if (building) return findPath(farm, blocked, from, pointOf(building.door))
  const land = forSale(farm, tap, true)
  if (land) return findPath(farm, blocked, from, pointOf(land.stake))
  const bench = benches(farm).find(({ tile }) => same(tile, tap))
  if (bench) return findPath(farm, blocked, from, bench.approach)
  if (open(farm, blocked, tap)) return findPath(farm, blocked, from, tap)
  const beside = neighbours(tap)
    .flatMap((next) => {
      const path = open(farm, blocked, next) && findPath(farm, blocked, from, next)
      return path ? [path] : []
    })
    .sort((a, b) => a.length - b.length)
    .at(0)
  return beside ?? (ground && !ground.has(key(tap)) ? nearestRoute(farm, blocked, from, tap) : null)
}

export function stepFrom(farm: FarmOut, blocked: Set<string>, from: Point, direction: Direction): Point | null {
  const next = moved(from, direction)
  return open(farm, blocked, next) && !blocked.has(crossing(from, next)) ? next : null
}

export const directionTo = (from: Point, to: Point): Direction =>
  to.y < from.y ? 'up' : to.y > from.y ? 'down' : to.x < from.x ? 'left' : 'right'

// One tile apart, corner to corner included.
export const nextTo = (a: Point, b: Point) => Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) === 1

export const trapped = (farm: FarmOut, blocked: Set<string>, at: Point) =>
  findPath(farm, blocked, at, pointOf(farm.layout.spawn)) === null

export function interactionAt(farm: FarmOut, at: Point): Interaction | null {
  const house = houses(farm).find(({ door }) => same(at, pointOf(door)))
  if (house) return { kind: house.kind }
  const land = forSale(farm, at)
  return land ? { kind: 'land', key: land.key } : null
}

// The bench he sits down on from `at`: the one whose back is to it, when he stops there or walks on into the bench.
function benchFrom(farm: FarmOut, at: Point, held: Direction | undefined): Interaction | null {
  const bench = benches(farm).find(({ approach, tile }) => same(approach, at) && (!held || same(moved(at, held), tile)))
  return bench ? { kind: 'bench', key: bench.key } : null
}

// What the end of a step leads to: the step that follows at once (a held key wins over a tap route), or, when none
// does, what the hero has come to rest at. A door he only passes is never announced, and standing beside a pot opens
// nothing.
export function arrival(
  farm: FarmOut,
  blocked: Set<string>,
  at: Point,
  held: Direction | undefined,
  route: Point[],
): { next: Point | null; interaction: Interaction | null } {
  const next = held ? stepFrom(farm, blocked, at, held) : (route.at(0) ?? null)
  return { next, interaction: next ? null : (interactionAt(farm, at) ?? benchFrom(farm, at, held)) }
}

// A pot on the tile, other than the one a vegetable bed being moved carries with it.
function potIn(farm: FarmOut, at: Point, moving: number | null) {
  const pot = potAt(farm, at)
  return pot !== undefined && pot.id !== farm.beds.find(({ decoration_id }) => decoration_id === moving)?.pot_id
}

export const freeForDecoration = (farm: FarmOut, at: Point, moving: number | null = null) =>
  tileAt(farm, at) === 'g' &&
  !potIn(farm, at, moving) &&
  !forSale(farm, at) &&
  !laid(farm).has(spotKey({ ...at, layer: 'plant' })) &&
  !onTrail(farm, at) &&
  !placed(farm, moving).some(({ tiles }) => tiles.some((tile) => same(tile, at)))

// The decoration being placed, turned `turns` quarters, covers its footprint from `at` down and to the right, all of
// it on the `ground` he can reach.
export function placeable(
  farm: FarmOut,
  hero: Point,
  at: Point,
  moving: number | null = null,
  turns = 0,
  ground: Set<string> | null = null,
) {
  const size = owned(farm).find(({ decoration }) => decoration.id === moving)?.item ?? { w: 1, h: 1 }
  return footprint(size, at, turns).every(
    (tile) => freeForDecoration(farm, tile, moving) && !same(tile, hero) && (!ground || ground.has(key(tile))),
  )
}

// Of the `grass` tiles, the one nearest `around` that can take the decoration being placed; null when none can.
export function spotNear(
  farm: FarmOut,
  hero: Point,
  grass: Point[],
  around: { x: number; z: number },
  moving: number,
  turns = 0,
) {
  const distance = ({ x, y }: Point) => Math.hypot(x + 0.5 - around.x, y + 0.5 - around.z)
  return grass
    .filter((at) => placeable(farm, hero, at, moving, turns))
    .reduce<Point | null>((best, at) => (best && distance(best) <= distance(at) ? best : at), null)
}

// A placed decoration dragged in Arrange and let go with its corner over `at`, keeping its turn.
export function decorationDrop(
  farm: FarmOut,
  hero: Point,
  { id, x, y, turns }: Decoration,
  at: Point,
  ground: Set<string> | null = null,
) {
  if (x === at.x && y === at.y) return 'stayed'
  return placeable(farm, hero, at, id, turns, ground) ? 'moved' : 'refused'
}

// A tap on a tile under a pot opens it at once and walks beside it; a pot the hero cannot get next to, such as one
// with pots on every side, has no route. He stays put at a tile he already stands at, corner to corner included, so
// he still faces it when its sheet closes. A tap on any other tile only walks.
export function tapAction(
  farm: FarmOut,
  blocked: Set<string>,
  hero: Point,
  at: Point,
  ground: Set<string> | null = null,
): { open: number; route: Point[] | null } | { route: Point[] | null } {
  const pot = potAt(farm, at)
  if (!pot) return { route: tapRoute(farm, blocked, hero, at, ground) }
  return { open: pot.id, route: nextTo(hero, at) ? [] : tapRoute(farm, blocked, hero, at, ground) }
}
