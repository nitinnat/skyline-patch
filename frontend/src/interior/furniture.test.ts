import * as THREE from 'three'
import { expect, test } from 'vitest'
import type { Piece } from '../api/types'
import { demoFarm } from '../test/handlers'
import { COTTAGE } from './cottage'
import { centreOf, fits, furnitureBlocks, gridFile, gridOf, nearestSpot, type Placed, placedIn, spotsFor, tilesUnder, windowOf } from './furniture'
import GRIDS from './interiors.json'
import { INTERIORS } from './registry'
import { createFinishes } from './shell'

const piece = (key: string) => {
  const found = demoFarm.pieces.find((each) => each.key === key)
  if (!found) throw new Error(key)
  return found
}
const glows = {
  shade: new THREE.MeshStandardMaterial(),
  ember: new THREE.MeshStandardMaterial(),
  flame: new THREE.MeshBasicMaterial(),
}
const fixtures = (level: number) => INTERIORS.cottage.furnish(level, createFinishes(), glows, [])
const grid = gridOf(COTTAGE, fixtures(0).blocked, INTERIORS.cottage.hung)
const at = (x: number, y: number, turns = 0) => ({ x, y, turns })
const placed = (id: number, item: Piece, spot: { x: number; y: number; turns: number }): Placed => ({ id, piece: item, at: spot })
const sofa = piece('sofa')
const hero = { x: 3, y: 5 }

test.each([0, 4])('the floor, walls and windows the cottage offers at home level %i are the grid the backend checks', (level) => {
  expect(gridFile(COTTAGE, gridOf(COTTAGE, fixtures(level).blocked, INTERIORS.cottage.hung))).toEqual(GRIDS.cottage)
})

test('a turned piece swaps its width and depth about its north-west tile', () => {
  expect(tilesUnder(sofa, at(2, 3, 0))).toEqual([{ x: 2, y: 3 }, { x: 3, y: 3 }])
  expect(tilesUnder(sofa, at(2, 3, 1))).toEqual([{ x: 2, y: 3 }, { x: 2, y: 4 }])
  expect(centreOf(sofa, at(2, 3, 1))).toEqual({ x: 2.5, y: 4 })
})

test('furniture stands only on free floor, never over another piece, but on a rug; rugs never overlap', () => {
  const others = [placed(1, sofa, at(4, 2, 1)), placed(2, piece('braided_rug'), at(4, 2))]

  expect(fits(grid, piece('armchair'), at(5, 3), others)).toBe(true)
  expect(fits(grid, piece('armchair'), at(4, 3), others)).toBe(false)
  expect(fits(grid, piece('striped_runner'), at(5, 3), others)).toBe(false)
  expect(fits(grid, piece('striped_runner'), at(6, 4), others)).toBe(true)
  expect(fits(grid, sofa, at(6, 2), [])).toBe(false)
  expect(fits(grid, sofa, at(13, 4), [])).toBe(false)
  expect(fits(grid, sofa, at(3, 4, 1), [])).toBe(false)
})

test('a picture snaps to the nearest open wall, facing into the room, and curtains to the nearest window', () => {
  const landscape = piece('landscape')
  const walls = spotsFor(COTTAGE, grid, landscape, 0, [], new Set(), hero)

  expect(nearestSpot(landscape, walls, { x: 0.3, y: 4.6 })).toEqual(at(0, 4, 3))
  expect(nearestSpot(landscape, walls, { x: 7.8, y: 1.2 })).toEqual(at(7, 1, 1))
  expect(nearestSpot(landscape, walls, { x: 7.5, y: 0.2 })).toEqual(at(7, 0, 0))
  expect(walls.some((spot) => spot.x === 6 && spot.y === 0)).toBe(false)
  const windows = spotsFor(COTTAGE, grid, piece('linen_curtains'), 0, [], new Set(), hero)
  expect(nearestSpot(piece('linen_curtains'), windows, { x: 6.2, y: 0.6 })).toEqual(at(6, 0, 0))
  expect(windowOf(COTTAGE, at(6, 0, 0))).toMatchObject({ room: 'living', side: 'north', kind: 'window' })
})

test('a wall spot holds one picture, and a window one pair of curtains', () => {
  const others = [placed(1, piece('landscape'), at(0, 4, 3)), placed(2, piece('linen_curtains'), at(0, 3, 3))]

  expect(fits(grid, piece('round_mirror'), at(0, 4, 3), others)).toBe(false)
  expect(fits(grid, piece('round_mirror'), at(0, 5, 3), others)).toBe(true)
  expect(fits(grid, piece('velvet_curtains'), at(0, 3, 3), others)).toBe(false)
  expect(fits(grid, piece('round_mirror'), at(0, 4, 0), others)).toBe(false)
})

test('a piece is never offered the gardener\'s tile or a spot that would wall off part of the floor', () => {
  const blocked = new Set(['4,1', '4,2', '4,3', ...fixtures(0).blocked.map(({ x, y }) => `${x},${y}`)])
  const spots = spotsFor(COTTAGE, grid, sofa, 1, [], blocked, { x: 6, y: 1 })
  const has = (x: number, y: number) => spots.some((spot) => spot.x === x && spot.y === y)

  expect(has(6, 1)).toBe(false)
  expect(has(6, 0)).toBe(false)
  expect(has(4, 4)).toBe(false)
  expect(has(5, 3)).toBe(true)
  expect(has(5, 4)).toBe(false)
  expect(spotsFor(COTTAGE, grid, piece('braided_rug'), 0, [], blocked, { x: 6, y: 1 }).some((spot) => spot.x === 5 && spot.y === 0)).toBe(false)
})

test('the farm\'s placed furniture is read per building, and only floor pieces block the way', () => {
  const inside = placedIn(demoFarm, 'cottage')

  expect(inside.map(({ id }) => id)).toEqual([1, 2, 3])
  expect(furnitureBlocks(inside)).toEqual([{ x: 2, y: 3 }])
})
