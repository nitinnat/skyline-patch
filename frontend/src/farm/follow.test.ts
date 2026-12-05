import { expect, test } from 'vitest'
import {
  approach,
  clampDistance,
  coast,
  eyeFor,
  FARTHEST,
  fitDistance,
  frameGround,
  screenOf,
  groundAt,
  MEDIUM,
  nearestFor,
  SLACK,
  viewLimits,
  keepInside,
  NEAREST,
  reach,
  rubberBand,
  shortestTurn,
  TILT,
  zoomToward,
} from './follow'

const FOV = 35
const HALF = Math.tan((FOV * Math.PI) / 360)

test('the camera stands due south of what it looks at, north up, about 52 degrees above the ground', () => {
  const eye = eyeFor({ x: 10, z: 6 }, 20)
  expect(eye.x).toBe(10)
  expect(eye.z).toBeGreaterThan(6)
  const elevation = (Math.atan2(eye.y, eye.z - 6) * 180) / Math.PI
  expect(elevation).toBeGreaterThanOrEqual(50)
  expect(elevation).toBeLessThanOrEqual(55)
  expect(Math.hypot(eye.y, eye.z - 6)).toBeCloseTo(20)
})

test('the view reaches further into the ground than across it, and both grow with distance', () => {
  const near = reach(10, FOV, 1.6)
  const far = reach(20, FOV, 1.6)
  expect(near.x).toBeCloseTo(10 * HALF * 1.6)
  expect(near.z).toBeCloseTo((10 * HALF) / Math.cos(TILT))
  expect(far.x).toBeCloseTo(near.x * 2)
})

test('the opening distance fits a box of ground, by its width on a wide screen and its depth on a tall one', () => {
  const wide = fitDistance(30, 10, FOV, 2)
  expect(wide * HALF * 2).toBeCloseTo(15)
  const tall = fitDistance(10, 30, FOV, 0.5)
  expect(tall * HALF).toBeCloseTo(15 * Math.cos(TILT))
  expect(fitDistance(30, 10, FOV, 2)).toBeGreaterThan(fitDistance(15, 10, FOV, 2))
})

test('zoom stays between the nearest and farthest distances', () => {
  expect(clampDistance(1)).toBeGreaterThanOrEqual(NEAREST)
  expect(clampDistance(500)).toBe(FARTHEST)
  expect(clampDistance(20)).toBe(20)
})

test('the view stays on the map, and a map smaller than the view is centred', () => {
  expect(keepInside(1, 40, 6)).toBe(6)
  expect(keepInside(39, 40, 6)).toBe(34)
  expect(keepInside(20, 40, 6)).toBe(20)
  expect(keepInside(3, 10, 6)).toBe(5)
})

test('past an edge the view follows the finger less and less, and never further than the give', () => {
  expect(rubberBand(5, 0, 10, 2)).toBe(5)
  const little = rubberBand(-1, 0, 10, 2)
  const lots = rubberBand(-50, 0, 10, 2)
  expect(little).toBeLessThan(0)
  expect(little).toBeGreaterThan(-1)
  expect(lots).toBeGreaterThan(-2)
  expect(lots).toBeLessThan(little)
  expect(rubberBand(13, 0, 10, 2) - 10).toBeCloseTo(-(rubberBand(-3, 0, 10, 2) - 0))
  expect(rubberBand(4, 6, 2, 1)).toBe(4)
})

test('zooming towards the cursor keeps the ground under it in place', () => {
  const point = { x: 8, z: 3 }
  expect(zoomToward({ x: 10, z: 10 }, point, 0.5)).toEqual({ x: 9, z: 6.5 })
  expect(zoomToward({ x: 10, z: 10 }, point, 1)).toEqual({ x: 10, z: 10 })
  expect(zoomToward({ x: 10, z: 10 }, point, 2)).toEqual({ x: 12, z: 17 })
})

test('a fling glides on, slows down and comes to rest a finite distance away', () => {
  let state = { focus: { x: 0, z: 0 }, velocity: { x: 10, z: -5 } }
  const first = coast(state.focus, state.velocity, 1 / 60)
  expect(first.focus.x).toBeGreaterThan(0)
  expect(first.velocity.x).toBeLessThan(10)
  for (let k = 0; k < 600; k++) state = coast(state.focus, state.velocity, 1 / 60)
  expect(Math.abs(state.velocity.x)).toBeLessThan(0.01)
  expect(state.focus.x).toBeCloseTo(10 / 4, 1)
  expect(state.focus.z).toBeCloseTo(-5 / 4, 1)
  const once = coast({ x: 0, z: 0 }, { x: 10, z: 0 }, 1)
  let stepped = { focus: { x: 0, z: 0 }, velocity: { x: 10, z: 0 } }
  for (let k = 0; k < 100; k++) stepped = coast(stepped.focus, stepped.velocity, 0.01)
  expect(stepped.focus.x).toBeCloseTo(once.focus.x)
})

test('easing approaches the target without passing it', () => {
  expect(approach(0, 10, 0, 5)).toBe(0)
  expect(approach(0, 10, 0.1, 5)).toBeGreaterThan(0)
  expect(approach(0, 10, 0.1, 5)).toBeLessThan(10)
  expect(approach(0, 10, 10, 5)).toBeCloseTo(10)
})

test('turns take the short way round', () => {
  expect(shortestTurn(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2)
  expect(shortestTurn(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(-0.2)
})

test('a pan is 1:1: after moving the focus by grab minus under, the grabbed ground is back under the pointer', () => {
  const focus = { x: 20, z: 12 }
  for (const [aspect, from, to] of [
    [1.6, [0.2, -0.3], [-0.55, 0.35]],
    [0.46, [0, 0.6], [0.3, -0.6]],
  ] as [number, [number, number], [number, number]][]) {
    const grab = groundAt(focus, 18, aspect, from)!
    const under = groundAt(focus, 18, aspect, to)!
    const moved = { x: focus.x + grab.x - under.x, z: focus.z + grab.z - under.z }
    const now = groundAt(moved, 18, aspect, to)!
    expect(now.x).toBeCloseTo(grab.x, 6)
    expect(now.z).toBeCloseTo(grab.z, 6)
  }
})

test('the ground under the middle of the screen is the focus, and above the horizon there is none', () => {
  const middle = groundAt({ x: 7, z: 3 }, 20, 1.5, [0, 0])!
  expect(middle.x).toBeCloseTo(7)
  expect(middle.z).toBeCloseTo(3)
  expect(groundAt({ x: 7, z: 3 }, 20, 1.5, [0, 40])).toBeNull()
})

test('at the far limit the top edge of the screen sits on the border trees, so no sky shows', () => {
  for (const [aspect, distance] of [
    [430 / 932, 18],
    [1.6, 30],
    [1, 12],
  ]) {
    const { z } = viewLimits(distance, aspect, 40, 30)
    const top = groundAt({ x: 20, z: z[0] }, distance, aspect, [0, 1])!
    expect(top.z).toBeGreaterThanOrEqual(-SLACK - 1e-6)
  }
})

test('a pan at the opening zoom moves the view 1:1, on a laptop and on a phone', () => {
  const box = { left: 2, right: 31, top: 1, bottom: 23 }
  for (const aspect of [1280 / 606, 430 / 740]) {
    const { focus, distance } = frameGround(box, aspect)
    const { x, z } = viewLimits(distance, aspect, 40, 30)
    expect(z[1] - z[0]).toBeGreaterThan(4)
    for (const [dx, dz] of [
      [3, 0],
      [-3, 0],
      [0, 3],
      [2, -1],
    ]) {
      const to = { x: focus.x + dx, z: Math.min(Math.max(focus.z, z[0] + 1), z[1] - 3) + dz }
      expect(rubberBand(to.x, x[0], x[1], 2)).toBeCloseTo(to.x)
      expect(rubberBand(to.z, z[0], z[1], 2)).toBeCloseTo(to.z)
    }
  }
})

test('the view can still be panned zoomed all the way out', () => {
  const { x, z } = viewLimits(FARTHEST, 1.6, 40, 30)
  expect(x[1] - x[0]).toBe(40)
  expect(z[1] - z[0]).toBeGreaterThanOrEqual(15)
})

test('the closest zoom still shows a whole 2 by 2 pot with a margin, on a phone too', () => {
  for (const aspect of [0.46, 1, 1.6]) {
    const near = nearestFor(aspect)
    const { x, z } = reach(near, 35, aspect)
    expect(Math.min(x, z) * 2).toBeGreaterThanOrEqual(3.2 - 1e-6)
    expect(clampDistance(1, aspect)).toBeCloseTo(near)
  }
  expect(nearestFor(0.46)).toBeGreaterThan(nearestFor(1.6))
  expect(clampDistance(MEDIUM, 1.6)).toBe(MEDIUM)
})

test('the opening frame shows a rectangle of ground whole, near rows included, on a laptop and on a phone', () => {
  const box = { left: 3, right: 37, top: 8, bottom: 23 }
  for (const aspect of [1.6, 430 / 740]) {
    const { focus, distance } = frameGround(box, aspect)
    const shown = [
      { x: box.left, z: box.top },
      { x: box.right, z: box.top },
      { x: box.left, z: box.bottom },
      { x: box.right, z: box.bottom },
    ].map((corner) => screenOf(corner, focus, distance, aspect))
    for (const [x, y] of shown) {
      expect(Math.abs(x)).toBeLessThanOrEqual(0.95)
      expect(Math.abs(y)).toBeLessThanOrEqual(0.95)
    }
    expect(Math.max(...shown.flat().map(Math.abs))).toBeGreaterThan(0.9)
  }
})

test('screenOf and groundAt agree', () => {
  const focus = { x: 10, z: 10 }
  const ground = groundAt(focus, 25, 1.4, [0.4, -0.3])!
  const [x, y] = screenOf(ground, focus, 25, 1.4)
  expect(x).toBeCloseTo(0.4)
  expect(y).toBeCloseTo(-0.3)
})

