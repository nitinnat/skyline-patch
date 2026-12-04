import { expect, test } from 'vitest'
import type { Quest, QuestKind, TodayPot } from '../api/types'
import { demoToday } from '../test/handlers'
import { POT_DIMS } from '../world'
import {
  cameraBasis,
  cellAt,
  cornersOf,
  facingYaw,
  fitCamera,
  hitTarget,
  plantSpots,
  type Point,
  POT_SCALE,
  potLabel,
  skyFor,
  todayPots,
  turn,
  TURN_LIMIT,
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

test('dragging sideways turns the view, within the limit', () => {
  expect(turn(0, 0, 400)).toBe(0)
  expect(turn(0, -100, 400)).toBeCloseTo(0.4)
  expect(turn(0.2, 100, 400)).toBeCloseTo(-0.2)
  expect(turn(0, -4000, 400)).toBe(TURN_LIMIT)
  expect(turn(0, 4000, 400)).toBe(-TURN_LIMIT)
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

test('zooming in keeps a short area in view, sitting on the bottom edge while it still fits', () => {
  const points = [...floor(10, 3), [0, 2, 0] as Point]
  const fov = 26
  const tanV = Math.tan((fov * Math.PI) / 360) * 0.9
  const screenAt = (zoom: number) => {
    const fit = fitCamera(points, { fov, aspect: 1, angle: 0, zoom })
    const { forward, up } = cameraBasis(0)
    return points.map((point) => {
      const p = point.map((v, i) => v - fit.position[i])
      const depth = p[0] * forward[0] + p[1] * forward[1] + p[2] * forward[2]
      return ((p[0] * up[0] + p[1] * up[1] + p[2] * up[2]) / (depth * tanV)) * zoom
    })
  }
  for (const zoom of [1, 1.5, 2.2]) {
    const ys = screenAt(zoom)
    expect(Math.min(...ys)).toBeCloseTo(-1, 1)
    expect(Math.max(...ys)).toBeLessThan(1)
  }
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
