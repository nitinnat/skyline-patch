import { expect, test } from 'vitest'
import type { FarmOut, Tiles } from '../api/types'
import { demoFarm, demoLandFarm } from '../test/handlers'
import { footprintScale, planFarm, plantSpots } from './farmPlan'
import { RIM } from './follow'

const { rows, width, height, yards } = demoFarm.layout
const tiles = (kind: string) => rows.flatMap((row, y) => [...row].flatMap((tile, x) => (tile === kind ? [{ x, y }] : [])))
const key = ({ x, y }: { x: number; y: number }) => `${x},${y}`
const cells = ({ x, y, w, h }: Tiles) => Array.from({ length: w * h }, (_, i) => ({ x: x + (i % w), y: y + Math.floor(i / w) }))
const withBed: FarmOut = {
  ...demoFarm,
  layout: { ...demoFarm.layout, yards: yards.map((yard, index) => ({ ...yard, kind: index ? 'balcony' : 'bed' })) },
}

test('every tile gets exactly one ground, with paths and yard floor where the layout has them', () => {
  const { ground } = planFarm(demoFarm)
  const all = [...ground.grass, ...ground.path, ...ground.yard, ...ground.soil].map(key)

  expect(all).toHaveLength(width * height)
  expect(new Set(all).size).toBe(width * height)
  expect(ground.path.map(key)).toEqual(tiles('p').map(key))
  expect(ground.yard.map(key)).toEqual(tiles('y').map(key))
  expect(ground.soil).toEqual([])
})

test('a bed yard has soil on its planting cells and keeps its ring of yard floor', () => {
  const { ground } = planFarm(withBed)
  const [bed] = yards
  const cells = Array.from({ length: bed.w * bed.h }, (_, i) => key({ x: bed.x + (i % bed.w), y: bed.y + Math.floor(i / bed.w) }))

  expect(ground.soil.map(key).sort()).toEqual(cells.sort())
  expect(ground.yard).toHaveLength(tiles('y').length - cells.length)
})

test('pots stand on their tile centres, and only pots in a bed yard are bed plantings', () => {
  const plain = planFarm(demoFarm).pots
  const bedded = planFarm(withBed).pots
  const [bed] = yards
  const inBed = ({ tile_x, tile_y }: { tile_x: number; tile_y: number }) =>
    tile_x >= bed.x && tile_x < bed.x + bed.w && tile_y >= bed.y && tile_y < bed.y + bed.h

  expect(plain.map(({ pot, x, z }) => [pot.id, x, z])).toEqual(
    demoFarm.pots.map(({ id, tile_x, tile_y }) => [id, tile_x + 0.5, tile_y + 0.5]),
  )
  expect(plain.every(({ bed }) => !bed)).toBe(true)
  expect(bedded.map(({ bed }) => bed)).toEqual(demoFarm.pots.map(inBed))
  expect(bedded.some(({ bed }) => bed)).toBe(true)
})

test('trees grow only on tree tiles, one each, inside their tile, but for the gaps in front of land for sale', () => {
  const { trees } = planFarm(demoFarm)
  const gaps = new Set(demoFarm.land.flatMap(({ gap }) => (gap ? cells(gap) : [])).map(key))

  expect(gaps.size).toBe(18)
  expect(trees.map(({ x, z }) => key({ x: Math.floor(x), y: Math.floor(z) }))).toEqual(
    tiles('t').map(key).filter((tile) => !gaps.has(tile)),
  )
  expect(trees.every(({ scale }) => scale >= 0.64 && scale <= 1.25)).toBe(true)
  expect(trees.some(({ pine }) => pine)).toBe(true)
  expect(trees.some(({ pine }) => !pine)).toBe(true)
  expect(planFarm(demoFarm).trees).toEqual(trees)
})

test('woods stand round the map and its land as deep as the camera may look past them, thick enough to read as a forest', () => {
  const { woods, world } = planFarm(demoFarm)
  const { right, bottom } = world
  const band = (inside: (x: number, z: number) => boolean) => woods.filter(({ x, z }) => inside(x, z)).length

  expect(Math.min(...woods.map(({ x }) => x))).toBeLessThan(1 - RIM)
  expect([right, bottom]).toEqual([52, 40])
  expect(Math.max(...woods.map(({ x }) => x))).toBeGreaterThan(right + RIM - 1)
  expect(Math.min(...woods.map(({ z }) => z))).toBeLessThan(1 - RIM)
  expect(Math.max(...woods.map(({ z }) => z))).toBeGreaterThan(bottom + RIM - 1)
  expect(woods.every(({ x, z }) => x > -RIM && x < right + RIM && z > -RIM && z < bottom + RIM)).toBe(true)
  expect(woods.some(({ x, z }) => x >= 0 && x < width && z >= 0 && z < height)).toBe(false)
  expect(band((x) => x < 0 && x > -2) / (2 * height)).toBeGreaterThan(0.5)
  expect(planFarm(demoFarm).woods).toEqual(woods)
})

test('a post stands on every fence tile and rails join only neighbouring fence tiles', () => {
  const { posts, rails } = planFarm(demoFarm)
  const fences = new Set(tiles('f').map(key))
  const ends = rails.map(({ x, z, along }) =>
    along === 'x'
      ? [{ x: x - 1, y: z - 0.5 }, { x, y: z - 0.5 }]
      : [{ x: x - 0.5, y: z - 1 }, { x: x - 0.5, y: z }],
  )
  const pairs = tiles('f').flatMap(({ x, y }) =>
    [{ x: x + 1, y }, { x, y: y + 1 }].filter((next) => fences.has(key(next))),
  )

  expect(posts.map(key)).toEqual(tiles('f').map(key))
  expect(ends.every((pair) => pair.every((end) => fences.has(key(end))))).toBe(true)
  expect(rails).toHaveLength(pairs.length)
})

test('each yard has one gate on the path tile in its top fence, carrying the area name', () => {
  const { gates } = planFarm(demoFarm)

  expect(gates.map(({ name }) => name)).toEqual(yards.map(({ name }) => name))
  for (const [index, { x, z }] of gates.entries()) {
    const tile = { x: Math.floor(x), y: Math.floor(z) }
    expect(rows[tile.y][tile.x]).toBe('p')
    expect(rows[tile.y + 1][tile.x]).toBe('y')
    expect(tile.y).toBe(yards[index].y - 2)
  }
})

test('each gate sign stands beside the path on the side with more room before a building door', () => {
  const doors = (['cottage', 'shop', 'shed'] as const).map((name) => demoFarm.layout[name].door[0])
  const room = (x: number, side: number) =>
    Math.min(...doors.filter((door) => Math.sign(door - x) === side).map((door) => Math.abs(door - x)))
  for (const { x, side } of planFarm(demoFarm).gates) {
    const column = Math.floor(x)
    expect(room(column, side)).toBeGreaterThanOrEqual(room(column, -side))
  }
})

test('the buildings sit on their footprints with the door on the front at its column', () => {
  const { buildings } = planFarm(demoFarm)

  expect(buildings.map(({ name }) => name)).toEqual(['cottage', 'shop', 'shed'])
  for (const { name, x, z, w, d, door } of buildings) {
    const footprint = demoFarm.layout[name]
    expect([x - w / 2, z - d / 2, w, d]).toEqual([footprint.x, footprint.y, footprint.w, footprint.h])
    expect(x + door).toBe(footprint.door[0] + 0.5)
  }
})

test('only placed decorations are drawn, each on its tile', () => {
  const { decorations } = planFarm(demoFarm)

  expect(decorations).toEqual([{ id: 1, key: 'bench', tile: { x: 8, y: 16 }, turns: 0, lit: true, x: 8.5, z: 16.5 }])
})

test('a pond is drawn in the middle of its two by two footprint', () => {
  const farm = { ...demoFarm, decorations: [{ id: 5, item_key: 'pond', x: 8, y: 16, turns: 0, lit: true }] }

  expect(planFarm(farm).decorations).toEqual([{ id: 5, key: 'pond', tile: { x: 8, y: 16 }, turns: 0, lit: true, x: 9, z: 17 }])
})

test('a turned hammock is drawn in the middle of its turned footprint, keeping its turn', () => {
  const farm = { ...demoFarm, decorations: [{ id: 6, item_key: 'hammock', x: 8, y: 16, turns: 3, lit: true }] }

  expect(planFarm(farm).decorations).toEqual([{ id: 6, key: 'hammock', tile: { x: 8, y: 16 }, turns: 3, lit: true, x: 8.5, z: 17 }])
})

test('each pot shows the marker of its most pressing open quest, and none without one', () => {
  const marks = planFarm(demoFarm).pots.map(({ pot, mark }) => [pot.id, mark])
  const ordered: FarmOut = {
    ...demoFarm,
    pots: demoFarm.pots.map((pot) => ({ ...pot, open_quest_kinds: ['look_in', 'bring_out', 'water'] })),
  }

  expect(marks).toEqual([
    [1, 'water'],
    [2, 'protect'],
    [3, null],
    [4, 'bring_out'],
    [5, null],
    [6, null],
  ])
  expect(planFarm(ordered).pots.every(({ mark }) => mark === 'water')).toBe(true)
})

test('a new milestone shows a leaf on a pot that has no open quest, and a quest marker wins over it', () => {
  const farm: FarmOut = { ...demoFarm, pots: demoFarm.pots.map((pot) => ({ ...pot, new_milestone: true })) }

  expect(planFarm(farm).pots.map(({ pot, mark }) => [pot.id, mark])).toEqual([
    [1, 'water'],
    [2, 'protect'],
    [3, 'milestone'],
    [4, 'bring_out'],
    [5, 'milestone'],
    [6, 'milestone'],
  ])
})

test('a pot covering several cells stands at the middle of its footprint, stretched over it', () => {
  const [first, ...rest] = demoFarm.pots
  const wide: FarmOut = {
    ...demoFarm,
    pots: [{ ...first, w: 3, h: 2, tiles: [[5, 9], [6, 9], [7, 9], [5, 10], [6, 10], [7, 10]] }, ...rest],
  }
  const [planned] = planFarm(wide).pots

  expect([planned.x, planned.z]).toEqual([first.tile_x + 1.5, first.tile_y + 1])
  expect(footprintScale({ w: 1, h: 1 })).toEqual({ pot: [1, 1, 1], plant: 1 })
  const { pot, plant } = footprintScale({ w: 3, h: 2 })
  expect([pot[0], pot[2]]).toEqual([3, 2])
  expect(pot[1]).toBeCloseTo(2 ** 0.7)
  expect(plant).toBeCloseTo(2 ** 0.4)
})

test('one plant stands in the middle, several share the pot side by side', () => {
  expect(plantSpots(1)).toEqual([[0, 0]])
  const [left, right] = plantSpots(2)
  expect(left[0]).toBeCloseTo(-0.5)
  expect(right[0]).toBeCloseTo(0.5)
  expect(left[1]).toBeCloseTo(0)
  for (const [x, z] of plantSpots(3)) expect(Math.hypot(x, z)).toBeCloseTo(0.5)
})

test('land for sale grows wild in its own ring of trees beyond the map, with its scenery', () => {
  const { wilds, woods, scenery } = planFarm(demoFarm)
  const wooded = new Set(woods.map(({ x, z }) => key({ x: Math.floor(x), y: Math.floor(z) })))
  const meadow = wilds.find(({ land }) => land.key === 'east_meadow')

  expect(wilds.map(({ land }) => land.key)).toEqual(['east_meadow', 'south_orchard', 'brook_clearing'])
  expect(meadow?.tiles).toHaveLength(10 * 24 + 6)
  expect(wilds.flatMap(({ tiles }) => tiles).some((tile) => wooded.has(key(tile)))).toBe(false)
  expect(['45,26', '45,27', '50,10', '51,10', '31,33', '30,33'].every((tile) => wooded.has(tile))).toBe(true)
  expect([scenery.o.length, scenery.b.length, scenery.k.length]).toEqual([3, 14, 1])
  expect(wilds.flatMap(({ tiles }) => tiles).some((tile) => key(tile) === '43,35')).toBe(false)
})

test('bought land is open grass on the map with nothing wild left', () => {
  const plan = planFarm(demoLandFarm)

  expect([plan.width, plan.depth]).toEqual([52, 40])
  expect(plan.wilds).toEqual([])
  expect(plan.ground.grass.some(({ x, y }) => x === 45 && y === 10)).toBe(true)
  expect(plan.trees.some(({ x, z }) => Math.floor(x) === 38 && Math.floor(z) === 10)).toBe(false)
})
