import { expect, test } from 'vitest'
import { plantedBeds } from '../test/beds'
import type { Decoration, FarmOut, FarmPot } from '../api/types'
import { demoFarm, demoLand, demoLandFarm } from '../test/handlers'
import {
  arrival,
  blockedTiles,
  decorationDrop,
  type Direction,
  directionTo,
  findPath,
  freeForDecoration,
  interactionAt,
  nearestRoute,
  owned,
  panelAt,
  placeable,
  spotNear,
  type Point,
  pointOf,
  stepFrom,
  tapAction,
  tapRoute,
  trapped,
  visitRoute,
} from './grid'
import { farmTargets, pickTarget } from './interact'

const ROWS = [
  'ttttttttt',
  'tCgSSSgHt',
  'tpggpggpt',
  'tpppppppt',
  'tgffpffgt',
  'tgfyyyfgt',
  'tgfyyyfgt',
  'tgfffffgt',
  'tgggggggt',
  'ttttttttt',
]
const NO_GATE = ROWS.map((row, y) => (y === 4 ? 'tgfffffgt' : row))

const pot = (id: number, tile_x: number, tile_y: number, w = 1, h = 1): FarmPot => ({
  id,
  tile_x,
  tile_y,
  w,
  h,
  tiles: Array.from({ length: w * h }, (_, i): [number, number] => [tile_x + (i % w), tile_y + Math.floor(i / w)]),
  size: 'M',
  sheltered: false,
  plants: [],
  last_care: null,
  open_quests: [],
  open_quest_kinds: [],
  new_milestone: false,
})

const BENCH: Decoration = { id: 1, item_key: 'bench', x: 4, y: 8, turns: 0, lit: true }
const STONE: Decoration = { id: 2, item_key: 'stepping_stone', x: 2, y: 8, turns: 0, lit: true }
const STORED: Decoration = { id: 3, item_key: 'lantern', x: null, y: null, turns: 0, lit: true }

const farm: FarmOut = {
  coins: 0,
  xp: 0,
  level: 1,
  level_xp: 0,
  next_level_xp: 90,
  outfit: 'everyday',
  beard: true,
  layout: {
    width: 9,
    height: 10,
    rows: ROWS,
    yards: [{ area_id: 1, name: 'Yard', kind: 'balcony', x: 3, y: 5, w: 3, h: 2 }],
    cottage: { x: 1, y: 1, w: 1, h: 1, door: [1, 2] },
    shop: { x: 3, y: 1, w: 3, h: 1, door: [4, 2] },
    shed: { x: 7, y: 1, w: 1, h: 1, door: [7, 2] },
    greenhouse: null,
    spawn: [1, 3],
  },
  pots: [pot(1, 3, 5), pot(2, 5, 6)],
  indoor_pots: [],
  catalogue: demoFarm.catalogue,
  landmarks: demoFarm.landmarks,
  made: demoFarm.made,
  wood: demoFarm.wood,
  decorations: [BENCH, STONE, STORED],
  beds: [],
  home_level: 0,
  animals: { cat: 1 },
  home: demoFarm.home,
  land: [],
  landscape: [],
  landscaping: demoFarm.landscaping,
  pieces: demoFarm.pieces,
  furniture: [],
  greenhouse: demoFarm.greenhouse,
  rooting: [],
  door_wreath: false,
  hung_bunches: 0,
}
const walled: FarmOut = { ...farm, layout: { ...farm.layout, rows: NO_GATE } }
const crowded: FarmOut = { ...farm, pots: [pot(1, 4, 6), pot(2, 3, 6), pot(3, 5, 6), pot(4, 4, 5)] }

const at = (x: number, y: number): Point => ({ x, y })
const SPAWN = at(1, 3)
const route = (from: Point, to: Point, map = farm) => findPath(map, blockedTiles(map), from, to)
const tap = (from: Point, to: Point, map = farm) => tapRoute(map, blockedTiles(map), from, to)
const cells = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) =>
  Array.from({ length: w * h }, (_, index) => at(x + (index % w), y + Math.floor(index / w)))

test('walks around a fence', () => {
  expect(route(at(1, 5), at(3, 6))).toEqual([
    at(1, 4),
    at(1, 3),
    at(2, 3),
    at(3, 3),
    at(4, 3),
    at(4, 4),
    at(4, 5),
    at(4, 6),
    at(3, 6),
  ])
})

test('the route to the tile the hero stands on is empty', () => {
  expect(route(SPAWN, SPAWN)).toEqual([])
})

test('returns null when the target is walled in', () => {
  expect(route(SPAWN, at(4, 5), walled)).toBeNull()
  expect(route(SPAWN, at(4, 5))).toHaveLength(5)
})

test('never leaves the map', () => {
  const open: FarmOut = { ...farm, layout: { ...farm.layout, width: 3, height: 1, rows: ['ggg'] }, pots: [] }

  expect(route(at(0, 0), at(2, 0), open)).toEqual([at(1, 0), at(2, 0)])
  expect(route(at(0, 0), at(3, 0), open)).toBeNull()
  expect(route(at(0, 0), at(0, -1), open)).toBeNull()
})

test('pot tiles block', () => {
  const blocked = blockedTiles(farm)

  expect(blocked.has('3,5')).toBe(true)
  expect(blocked.has('5,6')).toBe(true)
  expect(blocked.has('4,5')).toBe(false)
  expect(route(SPAWN, at(3, 5))).toBeNull()
})

test('a pot covering several cells blocks every tile of its footprint', () => {
  const wide: FarmOut = { ...farm, pots: [pot(7, 3, 5, 3, 1)] }
  const blocked = blockedTiles(wide)

  expect(['3,5', '4,5', '5,5'].every((tile) => blocked.has(tile))).toBe(true)
  expect(blocked.has('4,6')).toBe(false)
  expect(findPath(wide, blocked, SPAWN, at(4, 6))).toBeNull()
  expect(stepFrom(wide, blocked, at(4, 4), 'down')).toBeNull()
})

test('a tap on any tile of a wide pot walks beside it and asks to open it; standing beside it opens nothing', () => {
  const wide: FarmOut = { ...farm, pots: [pot(7, 3, 5, 2, 1)] }
  const blocked = blockedTiles(wide)

  for (const tile of [at(3, 5), at(4, 5)])
    expect(tapAction(wide, blocked, SPAWN, tile)).toEqual({
      open: 7,
      route: findPath(wide, blocked, SPAWN, tile.x === 4 ? at(4, 4) : at(3, 4)),
    })
  for (const beside of [at(3, 6), at(4, 6), at(5, 5)]) expect(interactionAt(wide, beside)).toBeNull()
  expect(arrival(wide, blocked, at(5, 5), undefined, [])).toEqual({ next: null, interaction: null })
})

test('no decoration goes on a tile under a pot', () => {
  const onGrass: FarmOut = { ...farm, pots: [pot(8, 1, 5, 1, 2)] }

  expect(freeForDecoration(onGrass, at(1, 5))).toBe(false)
  expect(freeForDecoration(onGrass, at(1, 6))).toBe(false)
  expect(freeForDecoration(onGrass, at(1, 7))).toBe(true)
  expect(placeable(onGrass, SPAWN, at(1, 6))).toBe(false)
})

const POND: Decoration = { id: 9, item_key: 'pond', x: null, y: null, turns: 0, lit: true }
const lawn: FarmOut = {
  ...farm,
  layout: { ...farm.layout, width: 6, height: 5, rows: ['tttttt', 'tggggt', 'tggggt', 'tgggft', 'tttttt'] },
  pots: [],
  decorations: [POND, { id: 10, item_key: 'bench', x: 4, y: 1, turns: 0, lit: true }],
}
const pond = (x: number, y: number): FarmOut => ({ ...lawn, decorations: [{ ...POND, x, y }] })

test('a pond goes only where two by two tiles of free grass start at the tile chosen', () => {
  expect(placeable(lawn, at(1, 3), at(1, 1), POND.id)).toBe(true)
  expect(placeable(lawn, at(1, 3), at(3, 1), POND.id)).toBe(false)
  expect(placeable(lawn, at(1, 3), at(3, 2), POND.id)).toBe(false)
  expect(placeable(lawn, at(1, 3), at(4, 2), POND.id)).toBe(false)
  expect(placeable(lawn, at(2, 2), at(1, 1), POND.id)).toBe(false)
})

test('the spot offered for a pond is the free two by two nearest the middle of the view, or none', () => {
  const grass = cells({ x: 1, y: 1, w: 4, h: 3 })

  expect(spotNear(lawn, at(4, 3), grass, { x: 3, z: 3 }, POND.id)).toEqual(at(2, 2))
  expect(spotNear(lawn, at(4, 3), grass, { x: 0, z: 0 }, POND.id)).toEqual(at(1, 1))
  const second = { ...lawn, decorations: [...lawn.decorations.slice(1), { ...POND, x: 1, y: 1 }, { ...POND, id: 12 }] }
  expect(spotNear(second, at(4, 3), grass, { x: 3, z: 3 }, 12)).toBeNull()
})

test('a placed pond blocks walking and holds every tile of its footprint', () => {
  const placed = pond(1, 1)
  const blocked = blockedTiles(placed)

  expect(['1,1', '2,1', '1,2', '2,2'].every((tile) => blocked.has(tile))).toBe(true)
  expect(blocked.has('3,1') || blocked.has('1,3')).toBe(false)
  expect(cells({ x: 1, y: 1, w: 2, h: 2 }).some((tile) => freeForDecoration(placed, tile))).toBe(false)
  expect(placeable({ ...placed, decorations: [...placed.decorations, STORED] }, at(4, 3), at(2, 2), STORED.id)).toBe(false)
  expect(placeable(placed, at(4, 3), at(2, 2), POND.id)).toBe(true)
})

const HAMMOCK: Decoration = { id: 13, item_key: 'hammock', x: null, y: null, turns: 0, lit: true }
const hung = (x: number, y: number, turns: number): FarmOut => ({
  ...lawn,
  decorations: [lawn.decorations[1], { ...HAMMOCK, x, y, turns }],
})

test('a turned hammock goes where one tile across and two deep is free', () => {
  const stored = { ...lawn, decorations: [...lawn.decorations, HAMMOCK] }

  expect(placeable(stored, at(1, 3), at(3, 1), HAMMOCK.id)).toBe(false)
  expect(placeable(stored, at(1, 3), at(3, 1), HAMMOCK.id, 1)).toBe(true)
  expect(placeable(stored, at(1, 3), at(4, 2), HAMMOCK.id, 1)).toBe(false)
  expect(placeable(stored, at(1, 3), at(1, 2), HAMMOCK.id, 3)).toBe(false)
  expect(spotNear(stored, at(1, 3), cells({ x: 1, y: 1, w: 4, h: 3 }), { x: 3.5, z: 1.5 }, HAMMOCK.id, 1)).toEqual(at(3, 1))
})

test('a placed turned hammock holds and blocks its turned tiles, not the ones it had unturned', () => {
  const farm = hung(1, 1, 1)
  const blocked = blockedTiles(farm)

  expect(blocked.has('1,1') && blocked.has('1,2')).toBe(true)
  expect(blocked.has('2,1')).toBe(false)
  expect(freeForDecoration(farm, at(1, 2))).toBe(false)
  expect(freeForDecoration(farm, at(2, 1))).toBe(true)
})

test('a decoration dragged in Arrange moves onto free grass, is refused on blocked tiles and stays on its own spot', () => {
  const farm = hung(1, 1, 1)
  const hammock = farm.decorations[1]
  const hero = at(3, 3)

  expect(decorationDrop(farm, hero, hammock, at(2, 1))).toBe('moved')
  expect(decorationDrop(farm, hero, hammock, at(1, 2))).toBe('moved')
  expect(decorationDrop(farm, hero, hammock, at(4, 1))).toBe('refused')
  expect(decorationDrop(farm, hero, hammock, at(4, 2))).toBe('refused')
  expect(decorationDrop(farm, hero, hammock, at(3, 2))).toBe('refused')
  expect(decorationDrop(farm, hero, hammock, at(1, 1))).toBe('stayed')
  expect(decorationDrop(hung(1, 1, 0), hero, { ...hammock, turns: 0 }, at(3, 1))).toBe('refused')
})

test('a trellis arch is walked through', () => {
  const arch = { ...lawn, decorations: [{ id: 11, item_key: 'trellis_arch', x: 2, y: 2, turns: 0, lit: true }] }

  expect(blockedTiles(arch).has('2,2')).toBe(false)
  expect(freeForDecoration(arch, at(2, 2))).toBe(false)
})

test('trees, fences and buildings block, and grass, path and yard do not', () => {
  const blocked = blockedTiles(farm)

  expect(['0,0', '2,5', '1,1', '4,1', '7,1'].filter((tile) => !blocked.has(tile))).toEqual([])
  expect(['1,5', '1,3', '4,4', '4,6', '4,2'].filter((tile) => blocked.has(tile))).toEqual([])
})

test('a stepping stone does not block', () => {
  const blocked = blockedTiles(farm)

  expect(blocked.has('2,8')).toBe(false)
  expect(blocked.has('4,8')).toBe(true)
  expect(route(at(1, 8), at(3, 8))).toEqual([at(2, 8), at(3, 8)])
  expect(route(at(3, 8), at(5, 8))).toHaveLength(20)
})

test('a decoration in the shed blocks nothing', () => {
  const empty: FarmOut = { ...farm, pots: [], decorations: [STORED] }

  expect(blockedTiles(empty)).toEqual(blockedTiles({ ...empty, decorations: [] }))
})

test('owned pairs every decoration with its catalogue item', () => {
  expect(owned(farm).map(({ decoration, item }) => [decoration.id, item.name])).toEqual([
    [1, 'Bench'],
    [2, 'Stepping stone'],
    [3, 'Lantern'],
  ])
})

test('standing on the shop door gives a shop interaction', () => {
  expect(interactionAt(farm, at(4, 2))).toEqual({ kind: 'shop' })
})

test('standing on the shed door gives a shed interaction', () => {
  expect(interactionAt(farm, at(7, 2))).toEqual({ kind: 'shed' })
})

test('standing on the cottage door gives a home interaction', () => {
  expect(interactionAt(farm, at(1, 2))).toEqual({ kind: 'home' })
})

test('open ground gives no interaction', () => {
  expect(interactionAt(farm, SPAWN)).toBeNull()
  expect(interactionAt(farm, at(4, 4))).toBeNull()
})

test('standing next to pots, even surrounded by them, announces nothing', () => {
  const around: FarmOut = { ...farm, pots: [pot(4, 4, 7), pot(3, 5, 6), pot(2, 3, 6), pot(1, 4, 5)] }
  for (const tile of [at(4, 5), at(5, 5), at(4, 6)]) expect(interactionAt(farm, tile)).toBeNull()
  expect(interactionAt(around, at(4, 6))).toBeNull()
})

test('taps on empty tiles beside a pot or between pots open nothing; taps on pot tiles open that pot', () => {
  const row: FarmOut = { ...farm, pots: [pot(1, 3, 5), pot(2, 5, 5), pot(3, 4, 6, 2, 1)] }
  const blocked = blockedTiles(row)
  for (const empty of [at(4, 5), at(3, 6), at(4, 4), at(2, 6), at(6, 6)]) {
    const action = tapAction(row, blocked, SPAWN, empty)
    expect(action).not.toHaveProperty('open')
  }
  expect(tapAction(row, blocked, SPAWN, at(3, 5))).toMatchObject({ open: 1 })
  expect(tapAction(row, blocked, SPAWN, at(5, 6))).toMatchObject({ open: 3 })
})

test('freeForDecoration rejects path, yard, door and occupied tiles', () => {
  const free = ({ x, y }: Point) => freeForDecoration(farm, { x, y })

  expect(free(at(2, 3))).toBe(false)
  expect(free(SPAWN)).toBe(false)
  expect(free(at(4, 6))).toBe(false)
  expect(free(at(4, 2))).toBe(false)
  expect(free(at(4, 8))).toBe(false)
  expect(free(at(2, 8))).toBe(false)
  expect(free(at(1, 5))).toBe(true)
  expect(free(at(3, 8))).toBe(true)
})

test('freeForDecoration rejects trees, fences, buildings and tiles off the map', () => {
  expect(
    [at(0, 0), at(2, 5), at(4, 1), at(3, 5), at(-1, 5), at(9, 5), at(1, -1), at(1, 10)].filter((tile) =>
      freeForDecoration(farm, tile),
    ),
  ).toEqual([])
})

test('freeForDecoration agrees with the backend rule on every tile of the demo farm', () => {
  const { width, height, rows, spawn, cottage, shop, shed } = demoFarm.layout
  const taken = new Set(demoFarm.decorations.map(({ x, y }) => `${x},${y}`))
  const stakes = demoFarm.land.flatMap(({ stake }) => (stake ? [stake] : []))
  const reserved = new Set([spawn, cottage.door, shop.door, shed.door, ...stakes].map(([x, y]) => `${x},${y}`))
  const disagreements: Point[] = []
  let free = 0

  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const canPlace =
        x >= 2 &&
        x < width - 2 &&
        y >= 2 &&
        y < height - 2 &&
        rows[y][x] === 'g' &&
        !taken.has(`${x},${y}`) &&
        !reserved.has(`${x},${y}`)
      if (canPlace) free += 1
      if (freeForDecoration(demoFarm, { x, y }) !== canPlace) disagreements.push({ x, y })
    }

  expect(disagreements).toEqual([])
  expect(free).toBe(demoFarm.layout.rows.join('').split('g').length - 2 - stakes.length)
  expect(freeForDecoration(demoFarm, { x: 8, y: 16 })).toBe(false)
})

test('the tile of the decoration being moved counts as free, as the backend leaves it out of the taken set', () => {
  expect(freeForDecoration(farm, at(4, 8), BENCH.id)).toBe(true)
  expect(freeForDecoration(farm, at(2, 8), BENCH.id)).toBe(false)
  expect(freeForDecoration(farm, at(4, 8), STORED.id)).toBe(false)
  expect(placeable(farm, at(1, 5), at(4, 8), BENCH.id)).toBe(true)
  expect(placeable(farm, at(1, 5), at(1, 5), BENCH.id)).toBe(false)
})

test('with a pot on every cell of the demo farm, the hero can still walk all the way round every yard', () => {
  const { yards, spawn } = demoFarm.layout
  const full: FarmOut = { ...demoFarm, pots: yards.flatMap(cells).map(({ x, y }, index) => pot(index, x, y)) }
  const ring = yards
    .flatMap(({ x, y, w, h }) => cells({ x: x - 1, y: y - 1, w: w + 2, h: h + 2 }))
    .filter((tile) => !full.pots.some((taken) => taken.tile_x === tile.x && taken.tile_y === tile.y))

  expect(ring).toHaveLength(42)
  expect(ring.filter((tile) => route(at(...spawn), tile, full) === null)).toEqual([])
})

test('in place mode every free tile can be chosen except the one the hero stands on', () => {
  expect(placeable(farm, at(1, 5), at(1, 6))).toBe(true)
  expect(placeable(farm, at(1, 5), at(1, 5))).toBe(false)
  expect(placeable(farm, at(1, 5), at(2, 3))).toBe(false)
  expect(placeable(farm, at(1, 5), at(4, 8))).toBe(false)
})

test('a tap on a walkable tile walks the route to it', () => {
  expect(tap(at(1, 5), at(3, 6))).toEqual(route(at(1, 5), at(3, 6)))
  expect(tap(SPAWN, at(4, 5), walled)).toBeNull()
})

test('a tap on a blocked tile walks to its nearest reachable walkable neighbour', () => {
  expect(tap(SPAWN, at(3, 5))).toEqual([at(2, 3), at(3, 3), at(4, 3), at(4, 4), at(4, 5)])
  expect(tap(SPAWN, at(2, 6))).toEqual([at(1, 4), at(1, 5), at(1, 6)])
  expect(tap(SPAWN, at(4, 1))?.at(-1)).toEqual(at(4, 2))
  expect(tap(SPAWN, at(4, 1))).toHaveLength(4)
})

test('a tap on any tile of a building walks to its door', () => {
  const { cottage, shop, shed, spawn } = demoFarm.layout

  for (const building of [cottage, shop, shed])
    expect(cells(building).map((tile) => tap(pointOf(spawn), tile, demoFarm)?.at(-1))).toEqual(
      cells(building).map(() => pointOf(building.door)),
    )
  expect(tap(SPAWN, at(3, 1))).toEqual(route(SPAWN, at(4, 2)))
  expect(tap(at(4, 2), at(5, 1))).toEqual([])
})

test('a tap on free grass walks there', () => {
  expect(tapAction(farm, blockedTiles(farm), SPAWN, at(1, 6))).toEqual({ route: tap(SPAWN, at(1, 6)) })
})

test('a tap on a pot with pots on every side shows its card instead of walking', () => {
  const blocked = blockedTiles(crowded)
  const card = { open: 1, route: null }

  expect(tap(SPAWN, at(4, 6), crowded)).toBeNull()
  expect(tapAction(crowded, blocked, SPAWN, at(4, 6))).toEqual(card)
  expect(tapAction(crowded, blocked, at(4, 4), at(4, 6))).toEqual(card)
})

test('a tap on a pot whose free sides the hero cannot reach shows its card too', () => {
  expect(tapAction(crowded, blockedTiles(crowded), SPAWN, at(3, 6))).toEqual({ open: 2, route: null })
  expect(tapAction(walled, blockedTiles(walled), SPAWN, at(3, 5))).toEqual({ open: 1, route: null })
})

test('a tap on a pot the hero can stand beside still walks to it', () => {
  const blocked = blockedTiles(crowded)

  expect(tapAction(crowded, blocked, SPAWN, at(4, 5))).toEqual({ open: 4, route: route(SPAWN, at(4, 4), crowded) })
  expect(route(SPAWN, at(4, 4), crowded)).toHaveLength(4)
  expect(tapAction(crowded, blocked, at(4, 4), at(4, 5))).toEqual({ open: 4, route: [] })
  expect(tapAction(walled, blockedTiles(walled), at(4, 5), at(3, 5))).toEqual({ open: 1, route: [] })
})

test('on the demo farm a pot with a pot on each of its four sides shows its card, and those four are walked to', () => {
  const tiles = [at(7, 10), at(7, 9), at(6, 10), at(8, 10), at(7, 11)]
  const full: FarmOut = { ...demoFarm, pots: tiles.map(({ x, y }, index) => pot(index + 1, x, y)) }
  const [middle, ...around] = tiles.map((tile) =>
    tapAction(full, blockedTiles(full), pointOf(full.layout.spawn), tile),
  )

  expect(middle).toEqual({ open: 1, route: null })
  around.forEach((action, index) => expect(action).toEqual({ open: index + 2, route: expect.any(Array) }))
})

test('a tap with no route on anything but a pot goes nowhere', () => {
  for (const tile of [at(0, 0), at(40, 40), at(4, 5)])
    expect(tapAction(walled, blockedTiles(walled), SPAWN, tile)).toEqual({ route: null })
})

test('a step that ends on a door or beside a pot announces nothing while the route goes on', () => {
  const blocked = blockedTiles(farm)

  expect(arrival(farm, blocked, at(4, 2), undefined, [at(4, 3), at(4, 4)])).toEqual({
    next: at(4, 3),
    interaction: null,
  })
  expect(arrival(farm, blocked, at(4, 5), undefined, [at(4, 6)])).toEqual({ next: at(4, 6), interaction: null })
})

test('the hero coming to rest announces what is there, or nothing on open ground', () => {
  const blocked = blockedTiles(farm)

  expect(arrival(farm, blocked, at(4, 2), undefined, [])).toEqual({ next: null, interaction: { kind: 'shop' } })
  expect(arrival(farm, blocked, at(4, 5), undefined, [])).toEqual({ next: null, interaction: null })
  expect(arrival(farm, blocked, SPAWN, undefined, [])).toEqual({ next: null, interaction: null })
})

test('a held key keeps the hero walking past a door, and a blocked step brings him to rest', () => {
  const blocked = blockedTiles(farm)

  expect(arrival(farm, blocked, at(4, 2), 'down', [])).toEqual({ next: at(4, 3), interaction: null })
  expect(arrival(farm, blocked, at(4, 2), 'left', [at(4, 3)])).toEqual({ next: at(3, 2), interaction: null })
  expect(arrival(farm, blocked, at(4, 2), 'up', [])).toEqual({ next: null, interaction: { kind: 'shop' } })
})

test('the walk from the spawn to the shop of the demo farm crosses the shed door and opens only the shop', () => {
  const { spawn, shop, shed } = demoFarm.layout
  const blocked = blockedTiles(demoFarm)
  const steps = tap(pointOf(spawn), pointOf(shop.door), demoFarm) ?? []
  const announced = steps.map(
    (tile, index) => arrival(demoFarm, blocked, tile, undefined, steps.slice(index + 1)).interaction,
  )

  expect(steps).toContainEqual(pointOf(shed.door))
  expect(announced.filter(Boolean)).toEqual([{ kind: 'shop' }])
})

test('a tap on a blocked tile the hero already stands next to goes nowhere', () => {
  expect(tap(at(4, 5), at(3, 5))).toEqual([])
})

test('a tap on a blocked tile with no reachable neighbour gives no route', () => {
  expect(tap(SPAWN, at(0, 0))).toBeNull()
  expect(tap(SPAWN, at(3, 5), walled)).toBeNull()
  expect(tap(SPAWN, at(40, 40))).toBeNull()
})

test.each<[Direction, Point | null]>([
  ['up', at(1, 4)],
  ['down', at(1, 6)],
  ['left', null],
  ['right', null],
])('a step %s from beside the fence gives %o', (direction, next) => {
  expect(stepFrom(farm, blockedTiles(farm), at(1, 5), direction)).toEqual(next)
})

test('a step into a pot is blocked', () => {
  expect(stepFrom(farm, blockedTiles(farm), at(4, 5), 'left')).toBeNull()
  expect(stepFrom(farm, blockedTiles(farm), at(4, 5), 'right')).toEqual(at(5, 5))
})

test.each<[Point, Direction]>([
  [at(1, 4), 'up'],
  [at(1, 6), 'down'],
  [at(0, 5), 'left'],
  [at(2, 5), 'right'],
])('the direction to %o is %s', (to, direction) => {
  expect(directionTo(at(1, 5), to)).toBe(direction)
})

test('a hero fenced in by decorations is trapped, and one with a way to the spawn is not', () => {
  const fenced: FarmOut = { ...farm, decorations: [...farm.decorations, { id: 4, item_key: 'fence', x: 1, y: 7, turns: 0, lit: true }] }

  expect(trapped(farm, blockedTiles(farm), at(1, 8))).toBe(false)
  expect(trapped(fenced, blockedTiles(fenced), at(1, 8))).toBe(true)
  expect(trapped(fenced, blockedTiles(fenced), at(1, 6))).toBe(false)
  expect(trapped(farm, blockedTiles(farm), SPAWN)).toBe(false)
})

test('a tap on a building body or door names its panel; open ground names none', () => {
  expect(panelAt(farm, at(3, 1))).toEqual({ kind: 'shop' })
  expect(panelAt(farm, at(5, 1))).toEqual({ kind: 'shop' })
  expect(panelAt(farm, at(4, 2))).toEqual({ kind: 'shop' })
  expect(panelAt(farm, at(7, 1))).toEqual({ kind: 'shed' })
  expect(panelAt(farm, at(1, 1))).toEqual({ kind: 'home' })
  expect(panelAt(farm, at(1, 2))).toEqual({ kind: 'home' })
  expect(panelAt(farm, SPAWN)).toBeNull()
})

test('a tap on the placed hive opens its card, and a hive still in the shed names nothing', () => {
  const hive = { key: 'beehive', name: 'Beehive', price: 650, level: 10, walkable: false, w: 1, h: 1, season: null }
  const hived = (x: number | null): FarmOut => ({
    ...farm,
    catalogue: [...farm.catalogue, hive],
    decorations: [...farm.decorations, { id: 9, item_key: 'beehive', x, y: x === null ? null : 6, turns: 0, lit: true }],
  })

  expect(panelAt(hived(2), at(2, 6))).toEqual({ kind: 'hive' })
  expect(panelAt(hived(null), at(2, 6))).toBeNull()
})

test('a tap on any tile of the placed henhouse opens its card', () => {
  const henhouse = { key: 'henhouse', name: 'Henhouse', price: 900, level: 12, walkable: false, w: 2, h: 1, season: null }
  const housed: FarmOut = {
    ...farm,
    catalogue: [...farm.catalogue, henhouse],
    decorations: [...farm.decorations, { id: 9, item_key: 'henhouse', x: 2, y: 6, turns: 0, lit: true }],
  }

  expect(panelAt(housed, at(3, 6))).toEqual({ kind: 'henhouse' })
})

test('the interact key reaches the placed hive and henhouse from beside them', () => {
  const hive = { key: 'beehive', name: 'Beehive', price: 650, level: 10, walkable: false, w: 1, h: 1, season: null }
  const henhouse = { key: 'henhouse', name: 'Henhouse', price: 900, level: 12, walkable: false, w: 2, h: 1, season: null }
  const kept: FarmOut = {
    ...farm,
    pots: [],
    catalogue: [...farm.catalogue, hive, henhouse],
    decorations: [
      ...farm.decorations,
      { id: 9, item_key: 'beehive', x: 2, y: 6, turns: 0, lit: true },
      { id: 10, item_key: 'henhouse', x: 4, y: 6, turns: 0, lit: true },
    ],
  }
  const targets = farmTargets(kept)

  const toHive = pickTarget(at(2, 5), 'down', targets)
  expect(toHive?.label).toBe('Beehive')
  expect(toHive && panelAt(kept, toHive.act)).toEqual({ kind: 'hive' })
  const toHens = pickTarget(at(5, 5), 'down', targets)
  expect(toHens?.label).toBe('Hens')
  expect(toHens && panelAt(kept, toHens.act)).toEqual({ kind: 'henhouse' })
})

test('a tap on the placed moth sheet opens its catch', () => {
  const sheet = { key: 'moth_sheet', name: 'Moth sheet', price: 280, level: 1, walkable: false, w: 1, h: 1, season: null }
  const hung: FarmOut = {
    ...farm,
    catalogue: [...farm.catalogue, sheet],
    decorations: [...farm.decorations, { id: 9, item_key: 'moth_sheet', x: 2, y: 6, turns: 0, lit: true }],
  }

  expect(panelAt(hung, at(2, 6))).toEqual({ kind: 'mothSheet' })
})


const meadow = (pots: FarmPot[]): FarmOut => ({ ...farm, layout: { ...farm.layout, rows: Array(7).fill('ggggggg') }, pots })

test('the interact key opens the pot he faces from where he stands, so he still faces it once its sheet closes', () => {
  const map = meadow([pot(1, 3, 4), pot(2, 1, 6, 3, 1)])
  const acts = (hero: Point, facing: Direction) => {
    const target = pickTarget(hero, facing, farmTargets(map))
    return target && tapAction(map, blockedTiles(map), hero, target.act)
  }

  expect(acts(at(3, 3), 'down')).toEqual({ open: 1, route: [] })
  expect(acts(at(2, 3), 'right')).toEqual({ open: 1, route: [] })
  expect(acts(at(3, 5), 'down')).toEqual({ open: 2, route: [] })
  expect(acts(at(0, 5), 'right')).toEqual({ open: 2, route: [] })
})

test('a tap on a pot he is not beside still walks him to it', () => {
  const map = meadow([pot(1, 3, 4)])

  const action = tapAction(map, blockedTiles(map), at(1, 2), at(3, 4))

  expect(action).toMatchObject({ open: 1 })
  expect(action.route).toHaveLength(3)
})

test('a visit walks round to the front of a pot rather than stopping behind it, where its plant would hide him', () => {
  const map = meadow([pot(1, 3, 3)])
  expect(visitRoute(map, blockedTiles(map), at(3, 1), map.pots[0])?.at(-1)).toEqual(at(3, 4))
})

test('a visit walks round a large pot to its front too', () => {
  const map = meadow([pot(1, 2, 2, 2, 2)])
  expect(visitRoute(map, blockedTiles(map), at(4, 0), map.pots[0])?.at(-1)?.y).toBe(4)
})

test('a visit takes a side of the pot when its front is blocked', () => {
  const map = meadow([pot(1, 3, 3), pot(2, 3, 4)])
  expect(visitRoute(map, blockedTiles(map), at(3, 1), map.pots[0])?.at(-1)?.y).toBe(3)
})

test('a visit stops behind a pot only when no other side is near, even if he already stands there', () => {
  const boxed = meadow([pot(1, 3, 3), pot(2, 2, 3), pot(3, 4, 3), pot(4, 3, 4)])
  expect(visitRoute(boxed, blockedTiles(boxed), at(3, 1), boxed.pots[0])).toEqual([at(3, 2)])
  const beside = meadow([pot(1, 3, 3), pot(2, 3, 4)])
  expect(visitRoute(beside, blockedTiles(beside), at(3, 2), beside.pots[0])).toEqual([at(2, 2), at(2, 3)])
})

test('a visit never ends beside a pot with a hedge between him and it', () => {
  const map = { ...meadow([pot(1, 3, 3)]), landscape: [{ x: 3, y: 4, layer: 'edge_n' as const, kind: 'hedge' }] }
  expect(visitRoute(map, blockedTiles(map), at(3, 6), map.pots[0])?.at(-1)).not.toEqual(at(3, 4))
})

test('with every side of a spot cut off he walks to the reachable tile nearest it, by the shortest way', () => {
  const map = meadow([pot(1, 3, 2), pot(2, 2, 3), pot(3, 4, 3), pot(4, 3, 4)])
  const blocked = blockedTiles(map)
  expect(visitRoute(map, blocked, at(3, 6), { tiles: [[3, 3]], tile_y: 3, h: 1 })).toBeNull()
  expect(nearestRoute(map, blocked, at(3, 6), at(3, 3))).toEqual([at(3, 5), at(2, 5), at(2, 4)])
  expect(nearestRoute(map, blocked, at(2, 4), at(3, 3))).toEqual([])
})

test('standing at the stake of land for sale opens it, and tapping its gap walks there and opens it at once', () => {
  const blocked = blockedTiles(demoFarm)

  expect(interactionAt(demoFarm, at(37, 6))).toEqual({ kind: 'land', key: 'east_meadow' })
  expect(interactionAt(demoFarm, at(16, 27))).toEqual({ kind: 'land', key: 'south_orchard' })
  expect(panelAt(demoFarm, at(38, 7))).toEqual({ kind: 'land', key: 'east_meadow' })
  expect(panelAt(demoFarm, at(34, 29))).toEqual({ kind: 'land', key: 'brook_clearing' })
  expect(tapRoute(demoFarm, blocked, at(5, 6), at(39, 5))?.at(-1)).toEqual(at(37, 6))
  expect(stepFrom(demoFarm, blocked, at(37, 6), 'right')).toBeNull()
  expect(freeForDecoration(demoFarm, at(37, 6))).toBe(false)
})

test('a tap anywhere on a plot for sale opens it and walks to its stake, and a bought plot has no sheet', () => {
  const blocked = blockedTiles(demoFarm)

  expect(panelAt(demoFarm, at(45, 15))).toEqual({ kind: 'land', key: 'east_meadow' })
  expect(panelAt(demoFarm, at(20, 33))).toEqual({ kind: 'land', key: 'south_orchard' })
  expect(tapRoute(demoFarm, blocked, at(5, 6), at(45, 15))?.at(-1)).toEqual(at(37, 6))
  expect(panelAt(demoFarm, at(60, 15))).toBeNull()
  expect(panelAt(demoLandFarm, at(45, 15))).toBeNull()
})

test('bought land has no stake, and the gardener walks onto it and over the footbridge', () => {
  const blocked = blockedTiles(demoLandFarm)

  expect(interactionAt(demoLandFarm, at(37, 6))).toBeNull()
  expect(freeForDecoration(demoLandFarm, at(37, 6))).toBe(true)
  expect(route(at(5, 6), at(46, 36), demoLandFarm)).not.toBeNull()
  expect(findPath(demoLandFarm, blocked, at(42, 35), at(44, 35))).toEqual([at(43, 35), at(44, 35)])
  expect(stepFrom(demoLandFarm, blocked, at(42, 34), 'right')).toBeNull()
})

test('a vegetable bed is owned at the size it is set to, and moving it one tile over its own pot is allowed', () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  farm.beds[0] = { ...bed, w: 6 }
  const decoration = farm.decorations.find(({ id }) => id === bed.decoration_id)
  const at = { x: (decoration?.x ?? 0) + 1, y: decoration?.y ?? 0 }

  expect(owned(farm).find((piece) => piece.decoration.id === bed.decoration_id)?.item).toMatchObject({ w: 6, h: 4 })
  expect(freeForDecoration(farm, at)).toBe(false)
  expect(freeForDecoration(farm, at, bed.decoration_id)).toBe(true)
  expect(freeForDecoration(farm, at, farm.beds[1].decoration_id)).toBe(false)
})

// A meadow along the bottom row with a trail from the left to a bench at (3, 8), its back to (2, 8).
const meadowed: FarmOut = {
  ...farm,
  decorations: [],
  land: [
    {
      ...demoLand[0],
      owned: true,
      gap: null,
      stake: null,
      rect: { x: 1, y: 8, w: 7, h: 1 },
      trail: [
        [1, 8],
        [2, 8],
        [3, 8],
      ],
    },
  ],
}

test('a lookout bench blocks its tile and nothing is placed on its trail', () => {
  expect(route(SPAWN, at(3, 8), meadowed)).toBeNull()
  expect(route(SPAWN, at(5, 8), meadowed)).not.toBeNull()
  expect(freeForDecoration(meadowed, at(1, 8))).toBe(false)
  expect(freeForDecoration(meadowed, at(5, 8))).toBe(true)
})

test('a tap on the bench walks him to the trail behind it, where he sits down', () => {
  const blocked = blockedTiles(meadowed)
  expect(tap(SPAWN, at(3, 8), meadowed)?.at(-1)).toEqual(at(2, 8))
  expect(arrival(meadowed, blocked, at(2, 8), undefined, []).interaction).toEqual({ kind: 'bench', key: 'east_meadow' })
  expect(arrival(meadowed, blocked, at(2, 8), 'right', []).interaction).toEqual({ kind: 'bench', key: 'east_meadow' })
  expect(arrival(meadowed, blocked, at(2, 8), 'up', []).interaction).toBeNull()
  expect(arrival(meadowed, blocked, at(1, 8), undefined, []).interaction).toBeNull()
})
