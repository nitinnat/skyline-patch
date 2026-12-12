import * as THREE from 'three'
import { expect, test } from 'vitest'
import {
  approach,
  clampDistance,
  eyeFor,
  farthestFor,
  fitDistance,
  fogFor,
  footprint,
  frameGround,
  GIVE,
  groundAt,
  HERO_TALL,
  HORIZON,
  nearestFor,
  reach,
  RIM,
  rubberBand,
  screenOf,
  settle,
  shortestTurn,
  SLACK,
  TILT,
  viewLimits,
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


const SCREENS = [430 / 932, 390 / 844, 1280 / 800, 1280 / 606]

test('zoom stays between the nearest and farthest distances for the screen and the map', () => {
  expect(clampDistance(1, 1.6, 40, 30)).toBeCloseTo(nearestFor(1.6))
  expect(clampDistance(500, 1.6, 40, 30)).toBeCloseTo(farthestFor(1.6, 40, 30))
  expect(clampDistance(20, 1.6, 40, 30)).toBe(20)
})

test('wherever the view rests, at any zoom, the whole screen shows the map or the woods round it with room for the rubber band', () => {
  for (const aspect of SCREENS) {
    const [near, far] = [nearestFor(aspect), farthestFor(aspect, 40, 30)]
    for (const distance of [near, (near + far) / 2, far]) {
      const { x, z } = viewLimits(distance, aspect, 40, 30)
      for (const focus of [x[0], x[1]].flatMap((fx) => [z[0], z[1]].map((fz) => ({ x: fx, z: fz })))) {
        for (const ndc of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as [number, number][]) {
          const seen = groundAt(focus, distance, aspect, ndc)!
          expect(seen.x).toBeGreaterThanOrEqual(GIVE - RIM - 1e-6)
          expect(seen.x).toBeLessThanOrEqual(40 + RIM - GIVE + 1e-6)
          expect(seen.z).toBeGreaterThanOrEqual(GIVE - RIM - SLACK - 1e-6)
          expect(seen.z).toBeLessThanOrEqual(30 + RIM - GIVE + 1e-6)
        }
      }
    }
  }
})

test('the zoom-out limit follows the screen: a portrait phone runs out of depth, a laptop runs out of width', () => {
  const span = ([low, high]: [number, number]) => high - low
  const phone = viewLimits(farthestFor(430 / 932, 40, 30), 430 / 932, 40, 30)
  expect(span(phone.z)).toBeCloseTo(0)
  expect(span(phone.x)).toBeGreaterThan(5)
  const laptop = viewLimits(farthestFor(1.6, 40, 30), 1.6, 40, 30)
  expect(span(laptop.x)).toBeCloseTo(0)
  expect(span(laptop.z)).toBeGreaterThan(1)
  expect(farthestFor(430 / 932, 40, 30)).toBeGreaterThan(farthestFor(1.6, 40, 30))
  expect(farthestFor(1.6, 80, 30)).toBeGreaterThan(farthestFor(1.6, 40, 30))
})

test('the screen shows more ground across its far edge than its near one, and all of it grows with distance', () => {
  const one = footprint(10, 1.6)
  const two = footprint(20, 1.6)
  expect(one.far).toBeLessThan(0)
  expect(one.near).toBeGreaterThan(0)
  expect(one.half).toBeGreaterThan(groundAt({ x: 0, z: 0 }, 10, 1.6, [1, -1])!.x)
  expect(two.half).toBeCloseTo(one.half * 2)
  expect(two.near - two.far).toBeCloseTo((one.near - one.far) * 2)
})

test('the closest zoom shows a whole 2 by 2 pot with a margin and the gardener head to toe, on a phone too', () => {
  for (const aspect of SCREENS) {
    const near = nearestFor(aspect)
    const { x, z } = reach(near, 35, aspect)
    expect(Math.min(x, z) * 2).toBeGreaterThanOrEqual(3.2 - 1e-6)
    const eye = eyeFor({ x: 0, z: 0 }, near)
    const camera = new THREE.PerspectiveCamera(35, aspect)
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const head = new THREE.Vector3(0, HERO_TALL, 0).project(camera)
    expect(head.y).toBeLessThanOrEqual(2 / 3 + 1e-6)
  }
  expect(nearestFor(1.6)).toBeGreaterThan(8)
  expect(nearestFor(0.46)).toBeGreaterThan(nearestFor(1.6))
  expect(clampDistance(15, 1.6, 40, 30)).toBe(15)
})

test('a fling glides on, slows down and comes to rest a finite distance away', () => {
  let state = { at: 0, velocity: 10 }
  const first = settle(state.at, state.velocity, [-100, 100], 1 / 60)
  expect(first.at).toBeGreaterThan(0)
  expect(first.velocity).toBeLessThan(10)
  for (let k = 0; k < 600; k++) state = settle(state.at, state.velocity, [-100, 100], 1 / 60)
  expect(Math.abs(state.velocity)).toBeLessThan(0.01)
  expect(state.at).toBeCloseTo(10 / 4, 1)
})

test('a fling past the edge goes out a little, by less than the give, and springs back without overshooting', () => {
  for (const speed of [5, 20, 50, 90]) {
    let state = { at: 10, velocity: speed }
    let farthest = 10
    let crossed = false
    for (let k = 0; k < 240; k++) {
      state = settle(state.at, state.velocity, [0, 10], 1 / 60)
      farthest = Math.max(farthest, state.at)
      if (state.at < 10 - 1e-9) crossed = true
    }
    expect(farthest - 10).toBeGreaterThan(0)
    expect(farthest - 10).toBeLessThan(GIVE)
    expect(crossed).toBe(false)
    expect(state.at).toBeCloseTo(10, 2)
  }
})

test('under cloud the far woods fade into the haze of the horizon, while what the view looks at stays clear', () => {
  const focus = { x: 20, z: 6 }
  const depthOf = (z: number, distance: number) => distance + (focus.z - z) * Math.sin(TILT)
  for (const distance of [12, 30, 60]) {
    const [clear, overcast] = [0, 1].map((cloud) => {
      const fog = { near: 0, far: 0 }
      fogFor(fog, focus, distance, cloud)
      return (z: number) => Math.max(0, (depthOf(z, distance) - fog.near) / (fog.far - fog.near))
    })

    expect(overcast(HORIZON.edge), 'the far woods').toBeGreaterThan(0.45)
    expect(overcast(focus.z), 'what the view looks at').toBe(0)
    expect(overcast(HORIZON.edge)).toBeGreaterThan(clear(HORIZON.edge) + 0.2)
  }
  const fog = { near: 0, far: 0 }
  fogFor(fog, focus, 60, 0)
  expect(fog).toEqual({ near: 90, far: 240 })
})
