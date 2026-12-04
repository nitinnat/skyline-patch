import { expect, test } from 'vitest'
import type { Quest, QuestKind, TodayPot } from '../api/types'
import { demoToday } from '../test/handlers'
import { POT_DIMS } from '../world'
import {
  cameraBasis,
  cellAt,
  cornersOf,
  clampOrbit,
  facingYaw,
  type Footprint,
  footprintCentre,
  footprintOf,
  fits,
  fitCamera,
  HOME,
  hitTarget,
  LIMITS,
  moveTo,
  type Orbit,
  orbitCamera,
  panBy,
  plantScale,
  plantSpots,
  type Point,
  POT_SCALE,
  potAt,
  potLabel,
  potScale,
  rectFrom,
  type ScenePot,
  skyFor,
  todayPots,
} from './sceneModel'

const [front] = demoToday.areas
const quest = (kind: QuestKind, status: Quest['status'] = 'open'): Quest => ({ ...demoToday.quests[0], kind, status })
const basil: TodayPot = front.pots[0]

test('each pot keeps its cell, size, cover and plants', () => {
  const [pot] = todayPots([basil], [])
  expect(pot).toMatchObject({ id: 1, x: 0, y: 0, size: 'M', sheltered: false, mark: null })
  expect(pot.plants[0]).toMatchObject({ name: 'Basil', model: 'basil', form: 'bushy_herb', stage: 'growing' })
})

test.each<[QuestKind[], string]>([
  [['water', 'protect'], 'protect'],
  [['look_in', 'bring_out', 'water'], 'water'],
  [['look_in', 'bring_out'], 'bring_out'],
  [['look_in'], 'look_in'],
])('open %s quests mark the pot with %s', (kinds, mark) => {
  expect(todayPots([basil], kinds.map((kind) => quest(kind)))[0].mark).toBe(mark)
})

test('a resting pot shows the rest leaf only when no quest is open', () => {
  const resting = { ...basil, rest_reason: 'You found the soil still wet.' }
  expect(todayPots([resting], [])[0].mark).toBe('rest')
  expect(todayPots([resting], [quest('water', 'done')])[0].mark).toBe('rest')
  expect(todayPots([resting], [quest('look_in')])[0].mark).toBe('look_in')
})

test('quests of other pots and finished quests leave a pot unmarked', () => {
  const others = [{ ...quest('water'), pot_id: 2 }, quest('protect', 'done'), quest('water', 'expired')]
  expect(todayPots([basil], others)[0].mark).toBeNull()
})

test('labels name the plants and the cell', () => {
  expect(potLabel(todayPots(front.pots, [])[1])).toBe('Tomato, Marigold, column 3, row 2')
  expect(potLabel({ plants: [], x: 0, y: 2 })).toBe('Empty pot, column 1, row 3')
})

test('the area turns so its open side faces where it faces', () => {
  expect(facingYaw('S')).toBe(0)
  expect(facingYaw('E')).toBeCloseTo(Math.PI / 2)
  expect(facingYaw('W')).toBeCloseTo(-Math.PI / 2)
  expect(Math.abs(facingYaw('N'))).toBeCloseTo(Math.PI)
  const [x, , z] = cameraBasis(facingYaw('E'), Math.PI / 2).back
  expect(x).toBeCloseTo(1)
  expect(z).toBeCloseTo(0)
})

test('one plant stands in the middle, several share the pot side by side', () => {
  expect(plantSpots(1)).toEqual([[0, 0]])
  const [left, right] = plantSpots(2)
  expect(left[0]).toBeCloseTo(-0.5)
  expect(right[0]).toBeCloseTo(0.5)
  expect(left[1]).toBeCloseTo(0)
  for (const [x, z] of plantSpots(3)) expect(Math.hypot(x, z)).toBeCloseTo(0.5)
})

test('a point on the floor maps to its cell, outside the area to none', () => {
  expect(cellAt(-4.9, -1.4, 10, 3)).toEqual({ x: 0, y: 0 })
  expect(cellAt(4.9, 1.4, 10, 3)).toEqual({ x: 9, y: 2 })
  expect(cellAt(0.2, 0, 10, 3)).toEqual({ x: 5, y: 1 })
  expect(cellAt(5.1, 0, 10, 3)).toBeNull()
  expect(cellAt(0, -1.6, 10, 3)).toBeNull()
})

function onScreen(points: Point[], fov: number, aspect: number, angle: number) {
  const fit = fitCamera(points, { fov, aspect, angle })
  const { forward, right, up } = cameraBasis(angle)
  const tanV = Math.tan((fov * Math.PI) / 360)
  return points.map((point) => {
    const p = point.map((v, i) => v - fit.position[i])
    const depth = p[0] * forward[0] + p[1] * forward[1] + p[2] * forward[2]
    return [
      (p[0] * right[0] + p[1] * right[1] + p[2] * right[2]) / (depth * tanV * aspect),
      (p[0] * up[0] + p[1] * up[1] + p[2] * up[2]) / (depth * tanV),
    ]
  })
}

const floor = (width: number, depth: number): Point[] => [
  [-width / 2, 0, -depth / 2],
  [width / 2, 0, -depth / 2],
  [-width / 2, -0.3, depth / 2],
  [width / 2, -0.3, depth / 2],
]

test.each<[string, Point[], number, number]>([
  ['a long balcony on a phone', [...floor(10, 3), ...cornersOf({ min: [-0.5, 0, 0], max: [0.5, 3.4, 1] })], 358 / 354, 0],
  ['a square balcony on a laptop', [...floor(9, 9), [0, 2.2, 0], [3.5, 1.5, 3.5]], 1408 / 522, 0],
  ['a turned bed', [...floor(6, 4), ...cornersOf({ min: [-3, 0.45, -2], max: [-2, 2.4, -1] })], 1.2, 0.5],
])('the camera fits %s inside the margin, fills it and sits it on the bottom edge', (_, points, aspect, angle) => {
  const screen = onScreen(points, 35, aspect, angle)
  const xs = screen.map(([x]) => x)
  const ys = screen.map(([, y]) => y)
  for (const v of [...xs, ...ys]) expect(Math.abs(v)).toBeLessThanOrEqual(0.92)
  expect(Math.max(...xs.map(Math.abs), ...ys.map(Math.abs))).toBeCloseTo(0.9, 1)
  expect(Math.max(...xs) + Math.min(...xs)).toBeCloseTo(0, 1)
  expect(Math.min(...ys)).toBeCloseTo(-0.9, 1)
})

const pot = (id: number, x: number, y: number, w?: number, h?: number): ScenePot => ({
  ...todayPots([basil], [])[0],
  id,
  x,
  y,
  w,
  h,
})
const balcony = { width_ft: 6, depth_ft: 4 }
const crowd = [pot(1, 0, 0), pot(2, 2, 1, 2, 2)]

test('a drag selects the rectangle between its first and last cell, in any direction', () => {
  expect(rectFrom({ x: 1, y: 1 }, { x: 1, y: 1 })).toEqual({ x: 1, y: 1, w: 1, h: 1 })
  expect(rectFrom({ x: 1, y: 0 }, { x: 3, y: 2 })).toEqual({ x: 1, y: 0, w: 3, h: 3 })
  expect(rectFrom({ x: 4, y: 3 }, { x: 2, y: 1 })).toEqual({ x: 2, y: 1, w: 3, h: 3 })
})

test('a dragged pointer outside the area is held at the edge cell', () => {
  expect(cellAt(-9, 9, 6, 4, true)).toEqual({ x: 0, y: 3 })
  expect(cellAt(9, -9, 6, 4, true)).toEqual({ x: 5, y: 0 })
})

test('a pot without w and h covers one cell; footprints find the pot on any of their cells', () => {
  expect(footprintOf(pot(1, 2, 3))).toEqual({ x: 2, y: 3, w: 1, h: 1 })
  expect(potAt(crowd, { x: 3, y: 2 })?.id).toBe(2)
  expect(potAt(crowd, { x: 2, y: 1 })?.id).toBe(2)
  expect(potAt(crowd, { x: 4, y: 1 })).toBeUndefined()
})

test.each<[string, Footprint, number | null, boolean]>([
  ['free cells', { x: 4, y: 0, w: 2, h: 2 }, null, true],
  ['a rectangle over a pot', { x: 1, y: 0, w: 2, h: 2 }, null, false],
  ['a rectangle touching a pot edge', { x: 0, y: 1, w: 2, h: 1 }, null, true],
  ['a rectangle leaving the area', { x: 5, y: 3, w: 2, h: 1 }, null, false],
  ['a negative corner', { x: -1, y: 0, w: 1, h: 1 }, null, false],
  ['a pot over its own old place', { x: 3, y: 1, w: 2, h: 2 }, 2, true],
  ['a pot onto another pot', { x: 0, y: 0, w: 2, h: 2 }, 2, false],
])('%s: legal is %s', (_, rect, ignore, legal) => {
  expect(fits(rect, balcony, crowd, ignore)).toBe(legal)
})

test('a dragged pot follows the pointer by whole cells from where it was grabbed', () => {
  const start = { x: 2, y: 1, w: 2, h: 2 }
  expect(moveTo(start, { x: 3, y: 2 }, { x: 3, y: 2 })).toEqual(start)
  expect(moveTo(start, { x: 3, y: 2 }, { x: 5, y: 3 })).toEqual({ x: 4, y: 2, w: 2, h: 2 })
  expect(moveTo(start, { x: 2, y: 1 }, { x: 0, y: 0 })).toEqual({ x: 0, y: 0, w: 2, h: 2 })
})

test('a footprint is drawn centred over its rectangle, and a big footprint makes a big planter', () => {
  expect(footprintCentre({ x: 0, y: 0, w: 1, h: 1 }, 6, 4)).toEqual([-2.5, -1.5])
  expect(footprintCentre({ x: 2, y: 1, w: 2, h: 2 }, 6, 4)).toEqual([0, 0])
  expect(footprintCentre({ x: 4, y: 0, w: 2, h: 1 }, 6, 4)).toEqual([2, -1.5])
  const [x1, y1, z1] = potScale('M', { x: 0, y: 0, w: 1, h: 1 })
  const [x2, y2, z2] = potScale('M', { x: 0, y: 0, w: 2, h: 2 })
  expect([x1, y1, z1]).toEqual([POT_SCALE.M, POT_SCALE.M, POT_SCALE.M])
  expect(x2).toBeCloseTo(2 * x1)
  expect(z2).toBeCloseTo(2 * z1)
  expect(y2).toBeGreaterThan(y1)
  expect(y2).toBeLessThan(2 * y1)
  const [wide, , deep] = potScale('L', { x: 0, y: 0, w: 3, h: 1 })
  expect(POT_DIMS.L.radius * 2.2 * wide).toBeLessThanOrEqual(3)
  expect(wide / deep).toBeCloseTo(3)
  expect(plantScale({ x: 0, y: 0, w: 2, h: 2 })).toBeGreaterThan(plantScale({ x: 0, y: 0, w: 1, h: 1 }))
})

const fitted = fitCamera(floor(6, 4), { fov: 26, aspect: 1.5, angle: 0 })

test('the camera stays within its limits: never under the floor, never behind the wall, never off the area', () => {
  const wild: Orbit = { angle: 9, tilt: 3, zoom: 40, pan: [50, -50] }
  const held = clampOrbit(wild, 6, 4, fitted)
  expect(held.angle).toBe(LIMITS.angle)
  expect(held.tilt).toBe(LIMITS.tilt[1])
  expect(held.zoom).toBe(LIMITS.zoom[1])
  const { target } = orbitCamera(fitted, held)
  expect(target[0]).toBeCloseTo(3)
  expect(target[2]).toBeCloseTo(-2)
  for (const angle of [-LIMITS.angle, 0, LIMITS.angle])
    for (const tilt of LIMITS.tilt)
      for (const zoom of LIMITS.zoom) {
        const corner = clampOrbit({ angle, tilt, zoom, pan: [-50, -50] }, 6, 4, fitted)
        const { position } = orbitCamera(fitted, corner)
        expect(position[1]).toBeGreaterThan(0.3)
        expect(position[2]).toBeGreaterThan(-2)
      }
  expect(clampOrbit({ ...HOME, zoom: 0.01 }, 6, 4, fitted).zoom).toBe(LIMITS.zoom[0])
})

test('home is the fitted view, and zooming in moves towards the middle of the content', () => {
  const home = orbitCamera(fitted, HOME)
  expect(home.position.map((v) => +v.toFixed(6))).toEqual(fitted.position.map((v) => +v.toFixed(6)))
  const near = orbitCamera(fitted, { ...HOME, zoom: 2 })
  expect(near.distance).toBeCloseTo(fitted.distance / 2)
  expect(near.target[1]).toBeCloseTo((fitted.centre[1] + fitted.target[1]) / 2)
})

test('panning drags the ground with the pointer', () => {
  const right = panBy(HOME, 100, 0, 0.01)
  expect(right.pan[0]).toBeCloseTo(-1)
  expect(right.pan[1]).toBeCloseTo(0)
  const down = panBy(HOME, 0, 100, 0.01)
  expect(down.pan[1]).toBeCloseTo(-1)
  const turned = panBy({ ...HOME, angle: Math.PI / 2 }, 100, 0, 0.01)
  expect(turned.pan[1]).toBeCloseTo(1)
})

test('the camera looks down on the area from the front, about 35 degrees up', () => {
  const fit = fitCamera(floor(4, 2), { fov: 35, aspect: 1, angle: 0 })
  const [dx, dy, dz] = fit.position.map((v, i) => v - fit.target[i])
  expect(dx).toBeCloseTo(0)
  expect(dz).toBeGreaterThan(0)
  const elevation = (Math.atan2(dy, dz) * 180) / Math.PI
  expect(elevation).toBeGreaterThanOrEqual(30)
  expect(elevation).toBeLessThanOrEqual(40)
})

test('pots grow for readability but stay inside their one-foot cell', () => {
  for (const size of ['S', 'M', 'L'] as const) {
    expect(POT_SCALE[size]).toBeGreaterThanOrEqual(1)
    expect(POT_DIMS[size].radius * 1.1 * 2 * POT_SCALE[size]).toBeLessThanOrEqual(0.95)
  }
  expect(POT_DIMS.S.radius * POT_SCALE.S).toBeLessThan(POT_DIMS.M.radius * POT_SCALE.M)
  expect(POT_DIMS.M.radius * POT_SCALE.M).toBeLessThan(POT_DIMS.L.radius * POT_SCALE.L)
})

test('the sky follows the time of day', () => {
  expect(skyFor({ day: 1, dusk: 0, night: 0 })).toBe('linear-gradient(#86c9fb, #cfeaff 60%, #f6eedd)')
  expect(skyFor({ day: 0.2, dusk: 0.7, night: 0.1 })).toContain('#e79a68')
  expect(skyFor({ day: 0, dusk: 0.2, night: 0.8 })).toContain('#0e1430')
})

test('a small pot on screen still gets a 48 pixel target around its centre', () => {
  expect(hitTarget({ left: 100, top: 200, right: 120, bottom: 230 })).toEqual({ left: 86, top: 191, width: 48, height: 48 })
})

test('a pot drawn larger than 48 pixels keeps its own size', () => {
  expect(hitTarget({ left: 10, top: 20, right: 90, bottom: 40 })).toEqual({ left: 10, top: 6, width: 80, height: 48 })
  expect(hitTarget({ left: 10, top: 20, right: 90, bottom: 140 })).toEqual({ left: 10, top: 20, width: 80, height: 120 })
})
