import { expect, test } from 'vitest'
import type { IndoorPot, PotSize, RoomKey } from '../api/types'
import { COTTAGE } from './cottage'
import { freeFloor } from './plan'
import { placeIndoorPots, RESTS, SILL_REACH } from './indoorPots'

const pot = (id: number, room: RoomKey, size: PotSize = 'M'): IndoorPot => ({
  id,
  room,
  tile_x: 0,
  tile_y: 0,
  w: 1,
  h: 1,
  tiles: [[0, 0]],
  size,
  sheltered: false,
  plants: [],
  last_care: null,
  open_quests: [],
  open_quest_kinds: [],
  new_milestone: false,
})

const fixtures = new Set(['2,0', '3,0', '4,0', '5,0', '6,0', ...[8, 9, 10, 11, 12, 13].map((x) => `${x},0`)])
const placed = (pots: IndoorPot[], taken = fixtures) =>
  placeIndoorPots(COTTAGE, taken, pots).map(({ pot: { id }, at, mount }) => ({ id, at: `${at.x},${at.y}`, mount }))

test('pots in a room take its windowsills first, then the wall floor nearest a window, in pot id order', () => {
  expect(placed([pot(4, 'living', 'L'), pot(2, 'living'), pot(3, 'living', 'S'), pot(1, 'living')])).toEqual([
    { id: 1, at: '0,2', mount: 'sill' },
    { id: 2, at: '0,3', mount: 'sill' },
    { id: 3, at: '1,5', mount: 'stand' },
    { id: 4, at: '6,5', mount: 'floor' },
  ])
})

test('each room places its own pots; the kitchen sills are under its east window', () => {
  expect(placed([pot(7, 'kitchen'), pot(8, 'kitchen'), pot(9, 'living')])).toEqual([
    { id: 7, at: '13,2', mount: 'sill' },
    { id: 8, at: '13,3', mount: 'sill' },
    { id: 9, at: '0,2', mount: 'sill' },
  ])
})

test('a large pot under a window stands on the floor below it, and a window the camera cannot see has no sill', () => {
  expect(placed([pot(1, 'living', 'L'), pot(2, 'living', 'L'), pot(3, 'living')])).toEqual([
    { id: 1, at: '0,2', mount: 'floor' },
    { id: 2, at: '0,3', mount: 'floor' },
    { id: 3, at: '1,5', mount: 'stand' },
  ])
})

test('pots stand only on free floor, never on what fixtures or furniture take, and the ones that do not fit wait', () => {
  const taken = new Set([...fixtures, '0,2', '0,3', '1,5'])
  const free = new Set(freeFloor(COTTAGE, taken).map(({ x, y }) => `${x},${y}`))
  const many = Array.from({ length: 60 }, (_, i) => pot(i + 1, 'living'))

  const result = placed(many, taken)

  expect(result[0]).toEqual({ id: 1, at: '6,5', mount: 'stand' })
  expect(result.every(({ at }) => free.has(at))).toBe(true)
  expect(new Set(result.map(({ at }) => at)).size).toBe(result.length)
  expect(result.length).toBe([...free].filter((at) => Number(at.split(',')[0]) < 8).length)
})

test('a pot rests on its sill, on a stand or on the floor, and a sill pot sits back against its wall', () => {
  const pots = [pot(1, 'living'), pot(2, 'kitchen'), pot(3, 'living', 'L'), pot(4, 'living', 'S')]

  expect(placeIndoorPots(COTTAGE, fixtures, pots).map(({ position }) => position)).toEqual([
    { x: SILL_REACH, y: RESTS.sill, z: 2.5 },
    { x: 14 - SILL_REACH, y: RESTS.sill, z: 2.5 },
    { x: 0.5, y: RESTS.floor, z: 3.5 },
    { x: 1.5, y: RESTS.stand, z: 5.5 },
  ])
})
