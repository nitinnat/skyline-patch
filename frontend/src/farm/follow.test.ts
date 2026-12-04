import { expect, test } from 'vitest'
import {
  approach,
  distanceFor,
  eyeFor,
  keepInside,
  mapDirection,
  reach,
  shortestTurn,
  tiltFor,
  tilesAcross,
  ZOOMS,
} from './follow'
import type { Direction } from './grid'

const FOV = 35
const HALF = Math.tan((FOV * Math.PI) / 360)

test('the zoom fills the narrower side of the view with that many tiles', () => {
  expect(distanceFor(10, FOV, 2) * HALF).toBeCloseTo(5)
  expect(distanceFor(10, FOV, 0.5) * HALF * 0.5).toBeCloseTo(5)
  expect(distanceFor(20, FOV, 1.5)).toBeCloseTo(distanceFor(10, FOV, 1.5) * 2)
})

test('a small screen shows fewer tiles, down to seven tenths, and a large one the full zoom', () => {
  expect(tilesAcross(1, 1200)).toBe(ZOOMS[1])
  expect(tilesAcross(1, 800)).toBe(ZOOMS[1])
  expect(tilesAcross(1, 640)).toBeCloseTo(ZOOMS[1] * 0.8)
  expect(tilesAcross(1, 390)).toBeCloseTo(ZOOMS[1] * 0.7)
})

test('the camera looks from above and behind: south of the hero unturned, east after a quarter turn', () => {
  const hero = { x: 10, y: 0.8, z: 6 }
  const south = eyeFor(hero, 0, 20, 0.9)
  const east = eyeFor(hero, Math.PI / 2, 20, 0.9)

  expect(south.x).toBeCloseTo(10)
  expect(south.z).toBeGreaterThan(hero.z)
  expect(south.y).toBeGreaterThan(hero.y)
  expect(east.x).toBeGreaterThan(hero.x)
  expect(east.z).toBeCloseTo(6)
  for (const eye of [south, east]) expect(Math.hypot(eye.x - hero.x, eye.y - hero.y, eye.z - hero.z)).toBeCloseTo(20)
})

test('zooming out tilts the view towards straight down', () => {
  const tilts = ZOOMS.map((_, zoom) => tiltFor(zoom))

  expect(tilts).toEqual([...tilts].sort((a, b) => b - a))
  expect(tilts[0]).toBeCloseTo(0.95)
  expect(tilts.at(-1)).toBeCloseTo(0.7)
})

test('arrow keys follow the screen once the view is turned', () => {
  const keys: Direction[] = ['up', 'left', 'down', 'right']
  expect(keys.map((key) => mapDirection(key, 0))).toEqual(keys)
  expect(mapDirection('up', Math.PI / 2)).toBe('left')
  expect(mapDirection('right', Math.PI / 2)).toBe('up')
  expect(mapDirection('up', Math.PI)).toBe('down')
  expect(mapDirection('up', -Math.PI / 2)).toBe('right')
  expect(mapDirection('left', 5 * Math.PI)).toBe('right')
  expect(mapDirection('up', 0.7)).toBe('up')
  expect(mapDirection('up', 0.8)).toBe('left')
})

test('the view reaches its sides along x unturned and along z after a quarter turn', () => {
  const unturned = reach(20, FOV, 2, 0)
  const turned = reach(20, FOV, 2, Math.PI / 2)

  expect(unturned.x).toBeCloseTo(20 * HALF * 2)
  expect(unturned.z).toBeCloseTo(20 * HALF)
  expect(turned.x).toBeCloseTo(unturned.z)
  expect(turned.z).toBeCloseTo(unturned.x)
})

test('the view centre keeps off the edges of the map, and a map smaller than the view is centred', () => {
  expect(keepInside(3, 40, 6)).toBe(6)
  expect(keepInside(20, 40, 6)).toBe(20)
  expect(keepInside(39, 40, 6)).toBe(34)
  expect(keepInside(3, 10, 6)).toBe(5)
})

test('approach eases towards its target without passing it', () => {
  expect(approach(0, 10, 0, 5)).toBe(0)
  expect(approach(0, 10, Infinity, 5)).toBe(10)
  const step = approach(0, 10, 0.1, 5)
  expect(step).toBeGreaterThan(0)
  expect(step).toBeLessThan(10)
  expect(approach(step, 10, 0.1, 5)).toBeGreaterThan(step)
})

test('turning takes the short way round', () => {
  expect(shortestTurn(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2)
  expect(shortestTurn(-3, 3)).toBeCloseTo(6 - 2 * Math.PI)
  expect(Math.abs(shortestTurn(3 * Math.PI, 0))).toBeCloseTo(Math.PI)
})
