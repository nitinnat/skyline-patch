import { expect, test } from 'vitest'
import type { FarmOut, FarmPot, Yard } from '../api/types'
import { demoFarm } from '../test/handlers'
import {
  cellIn,
  fitsYard,
  freeCells,
  groundYard,
  plantable,
  refusal,
  ringTiles,
  gateInset,
  homeOf,
  isTap,
  potRect,
  rectFrom,
  snapMove,
  springFor,
  springStep,
  TAP_MS,
  throwOf,
  MAX_THROW,
  TAP_SLOP,
  yardAt,
  yardPots,
} from './edit'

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

const east: Yard = { area_id: 1, name: 'East', kind: 'balcony', x: 5, y: 9, w: 6, h: 4 }
const west: Yard = { area_id: 2, name: 'West', kind: 'bed', x: 17, y: 9, w: 4, h: 3 }
const farm: FarmOut = {
  ...demoFarm,
  layout: { ...demoFarm.layout, yards: [east, west] },
  pots: [pot(1, 5, 9), pot(2, 7, 10, 2, 2), pot(3, 18, 9)],
}

test('a tile belongs to the yard it lies in, and to none outside', () => {
  expect(yardAt(farm, { x: 5, y: 9 })).toBe(east)
  expect(yardAt(farm, { x: 10, y: 12 })).toBe(east)
  expect(yardAt(farm, { x: 20, y: 11 })).toBe(west)
  expect(yardAt(farm, { x: 11, y: 9 })).toBeUndefined()
  expect(yardAt(farm, { x: 5, y: 8 })).toBeUndefined()
})

test('farm tiles map to the area cells pots use, held inside the yard while dragging', () => {
  expect(cellIn(east, { x: 7, y: 10 })).toEqual({ x: 2, y: 1 })
  expect(cellIn(east, { x: 2, y: 20 })).toEqual({ x: 0, y: 3 })
  expect(cellIn(east, { x: 30, y: 0 })).toEqual({ x: 5, y: 0 })
  expect(potRect(east, farm.pots[1])).toEqual({ x: 2, y: 1, w: 2, h: 2 })
  expect(yardPots(farm, east).map(({ id }) => id)).toEqual([1, 2])
  expect(yardPots(farm, west).map(({ id }) => id)).toEqual([3])
})

test('a drag selects the rectangle between its first and last cell, in any direction', () => {
  expect(rectFrom({ x: 1, y: 1 }, { x: 1, y: 1 })).toEqual({ x: 1, y: 1, w: 1, h: 1 })
  expect(rectFrom({ x: 4, y: 3 }, { x: 2, y: 0 })).toEqual({ x: 2, y: 0, w: 3, h: 4 })
})

test.each([
  ['free cells', { x: 4, y: 0, w: 2, h: 2 }, null, true],
  ['a rectangle over a pot', { x: 1, y: 1, w: 2, h: 1 }, null, false],
  ['a rectangle touching a pot edge', { x: 1, y: 0, w: 1, h: 4 }, null, true],
  ['a rectangle leaving the yard', { x: 5, y: 3, w: 2, h: 1 }, null, false],
  ['a negative corner', { x: -1, y: 0, w: 1, h: 1 }, null, false],
  ['a pot over its own old place', { x: 3, y: 1, w: 2, h: 2 }, 2, true],
  ['a pot onto another pot', { x: 0, y: 0, w: 2, h: 2 }, 2, false],
])('%s in a yard: legal is %s', (_, rect, ignore, legal) => {
  expect(fitsYard(farm, east, rect, ignore)).toBe(legal)
})

test('pots in another yard never block', () => {
  expect(fitsYard(farm, west, { x: 0, y: 0, w: 1, h: 3 })).toBe(true)
  expect(fitsYard(farm, west, { x: 1, y: 0, w: 1, h: 1 })).toBe(false)
})

test('a dragged pot snaps to the nearest whole cell from where it started', () => {
  const start = { x: 2, y: 1, w: 2, h: 2 }
  expect(snapMove(start, 0.4, -0.4)).toEqual(start)
  expect(snapMove(start, 1.6, 0.51)).toEqual({ x: 4, y: 2, w: 2, h: 2 })
  expect(snapMove(start, -2.2, -1.4)).toEqual({ x: 0, y: 0, w: 2, h: 2 })
})

test('a tap moves less than the slop and is short; anything else is a drag or a hold', () => {
  expect(isTap(0, 0, 50)).toBe(true)
  expect(isTap(TAP_SLOP - 1, 0, TAP_MS - 1)).toBe(true)
  expect(isTap(TAP_SLOP, 0, 50)).toBe(false)
  expect(isTap(4, 4.5, 50)).toBe(false)
  expect(isTap(0, 0, TAP_MS)).toBe(false)
})

test('a dropped pot springs into its cell quickly and settles without a big overshoot, even when thrown', () => {
  let spring = { value: 0, velocity: 0 }
  let peak = 0
  for (let k = 0; k < 144; k++) {
    spring = springStep(spring, 1, 1 / 120)
    peak = Math.max(peak, spring.value)
  }
  expect(spring.value).toBeCloseTo(1, 3)
  expect(peak).toBeLessThan(1.05)
  let thrown = { value: 0, velocity: 6 }
  for (let k = 0; k < 240; k++) thrown = springStep(thrown, 0, 1 / 120)
  expect(Math.abs(thrown.value)).toBeLessThan(0.001)
})

test('the drop spring stays stable through long frames and hard throws', () => {
  let spring = { value: 0, velocity: 500 }
  for (let k = 0; k < 40; k++) spring = springFor(spring, 3, 0.05)
  expect(spring.value).toBeCloseTo(3, 2)
  expect(Number.isFinite(spring.velocity)).toBe(true)
  expect(throwOf(0.5, 0.001)).toBe(MAX_THROW)
  expect(throwOf(-0.5, 0.0001)).toBe(-MAX_THROW)
  expect(throwOf(0.1, 0.05)).toBeCloseTo(2)
})

test('a pot stands at the middle of its footprint', () => {
  expect(homeOf(farm.pots[0])).toEqual([5.5, 9.5])
  expect(homeOf(farm.pots[1])).toEqual([8, 11])
})

test('a view inset that arrives while a pot or selection is held waits for release, the latest one winning', () => {
  const a = { left: 0, right: 0, top: 0, bottom: 60 }
  const b = { left: 0, right: 0, top: 0, bottom: 140 }
  expect(gateInset(false, null, a)).toEqual({ apply: a, waiting: null })
  let state = gateInset(true, null, a)
  expect(state).toEqual({ apply: null, waiting: a })
  state = gateInset(true, state.waiting, b)
  expect(state).toEqual({ apply: null, waiting: b })
  expect(gateInset(false, state.waiting, null)).toEqual({ apply: b, waiting: null })
  expect(gateInset(false, null, null)).toEqual({ apply: null, waiting: null })
})

test('a refused drop says whether the pot went off the yard or onto another pot', () => {
  expect(refusal(farm, east, { x: 5, y: 3, w: 2, h: 1 }, 1)).toBe('outside')
  expect(refusal(farm, east, { x: -1, y: 0, w: 1, h: 1 }, 1)).toBe('outside')
  expect(refusal(farm, east, { x: 2, y: 1, w: 1, h: 1 }, 1)).toBe('occupied')
  expect(refusal(farm, east, { x: 4, y: 0, w: 1, h: 1 }, 1)).toBeNull()
})

test('arranging shows every free yard cell as plantable and the paved ring around each yard apart', () => {
  const cells = freeCells(farm)
  expect(cells).toHaveLength(6 * 4 - 1 - 4 + 4 * 3 - 1)
  expect(cells).not.toContainEqual({ x: 5, y: 9 })
  expect(cells).not.toContainEqual({ x: 8, y: 11 })
  expect(cells).toContainEqual({ x: 6, y: 9 })
  const ring = ringTiles(farm)
  for (const tile of ring) expect(yardAt(farm, tile)).toBeUndefined()
  for (const { x, y } of ring) expect(farm.layout.rows[y][x]).toBe('y')
})


const grass = (from: FarmOut, row: number) => ({ x: from.layout.rows[row].indexOf('ggg') + 1, y: row })

test('a plant goes at once on a free yard square or on free grass he can reach and is not standing on', () => {
  const lawn = farm.layout.rows.length - 1 - [...farm.layout.rows].reverse().findIndex((row) => row.includes('ggggg'))
  const open = grass(farm, lawn)
  const onGrass: FarmOut = { ...farm, pots: [...farm.pots, pot(9, open.x + 1, lawn)] }
  const hero = { x: open.x - 1, y: lawn }
  const reach = new Set([`${open.x},${lawn}`, `${open.x + 1},${lawn}`, `${hero.x},${lawn}`, '6,9'])

  expect(plantable(onGrass, hero, { x: 6, y: 9 }, reach)).toBe(true)
  expect(plantable(onGrass, hero, { x: 5, y: 9 }, null)).toBe(false)
  expect(plantable(onGrass, hero, open, reach)).toBe(true)
  expect(plantable(onGrass, hero, { x: open.x + 1, y: lawn }, reach)).toBe(false)
  expect(plantable(onGrass, hero, hero, reach)).toBe(false)
  expect(plantable(onGrass, hero, { x: farm.layout.spawn[0], y: farm.layout.spawn[1] }, null)).toBe(false)
  expect(plantable(onGrass, hero, { x: 0, y: 0 }, null)).toBe(false)
})

test('a pot on the open ground moves across the whole map, onto free grass only, and may overlap where it stood', () => {
  const lawn = farm.layout.rows.length - 1 - [...farm.layout.rows].reverse().findIndex((row) => row.includes('ggggg'))
  const open = grass(farm, lawn)
  const onGrass: FarmOut = { ...farm, pots: [...farm.pots, pot(9, open.x, lawn), pot(10, open.x + 2, lawn)] }
  const ground = groundYard(onGrass)

  expect(ground).toMatchObject({ kind: 'ground', x: 0, y: 0, w: farm.layout.width, h: farm.layout.height })
  expect(fitsYard(onGrass, ground, { x: open.x + 1, y: lawn, w: 1, h: 1 }, 9)).toBe(true)
  expect(fitsYard(onGrass, ground, { x: open.x, y: lawn, w: 2, h: 1 }, 9)).toBe(true)
  expect(fitsYard(onGrass, ground, { x: open.x + 2, y: lawn, w: 1, h: 1 }, 9)).toBe(false)
  expect(fitsYard(onGrass, ground, { x: 6, y: 9, w: 1, h: 1 }, 9)).toBe(false)
  expect(fitsYard(onGrass, ground, { x: open.x + 1, y: lawn, w: 1, h: 1 }, 9, new Set())).toBe(false)
})
