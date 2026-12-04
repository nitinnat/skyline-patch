import { expect, test } from 'vitest'
import type { Quest, QuestKind, TodayPot } from '../api/types'
import { demoToday } from '../test/handlers'
import {
  type Box,
  cameraBasis,
  cellAt,
  facingYaw,
  fitCamera,
  hitTarget,
  plantSpots,
  potLabel,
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

function onScreen(box: Box, fov: number, aspect: number, angle: number) {
  const fit = fitCamera(box, { fov, aspect, angle })
  const { forward, right, up } = cameraBasis(angle)
  const tanV = Math.tan((fov * Math.PI) / 360)
  return [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
    const p = [k & 1 ? box.max[0] : box.min[0], k & 2 ? box.max[1] : box.min[1], k & 4 ? box.max[2] : box.min[2]].map(
      (v, i) => v - fit.position[i],
    )
    const depth = p[0] * forward[0] + p[1] * forward[1] + p[2] * forward[2]
    return [
      (p[0] * right[0] + p[1] * right[1] + p[2] * right[2]) / (depth * tanV * aspect),
      (p[0] * up[0] + p[1] * up[1] + p[2] * up[2]) / (depth * tanV),
    ]
  })
}

test.each([
  ['a long balcony on a phone', { min: [-5.25, -0.2, -1.5], max: [5.25, 2.6, 1.75] } as Box, 390 / 288, 0],
  ['a square balcony on a laptop', { min: [-4.75, -0.2, -4.5], max: [4.75, 1.8, 4.75] } as Box, 544 / 384, 0],
  ['a turned bed', { min: [-3.2, 0.25, -2], max: [3.2, 2, 2.2] } as Box, 1.2, 0.5],
])('the camera fits %s inside the margin and fills it', (_, box, aspect, angle) => {
  const points = onScreen(box, 35, aspect, angle)
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  for (const v of [...xs, ...ys]) expect(Math.abs(v)).toBeLessThanOrEqual(0.94 + 1e-6)
  expect(Math.max(...xs.map(Math.abs), ...ys.map(Math.abs))).toBeCloseTo(0.94, 2)
  expect(Math.max(...xs) + Math.min(...xs)).toBeCloseTo(0, 1)
  expect(Math.max(...ys) + Math.min(...ys)).toBeCloseTo(0, 1)
})

test('the camera looks down on the area from the front', () => {
  const fit = fitCamera({ min: [-2, 0, -1], max: [2, 1, 1] }, { fov: 35, aspect: 1, angle: 0 })
  expect(fit.position[1]).toBeGreaterThan(fit.target[1])
  expect(fit.position[2]).toBeGreaterThan(fit.target[2])
  expect(fit.position[0]).toBeCloseTo(fit.target[0])
})

test('a small pot on screen still gets a 48 pixel target around its centre', () => {
  expect(hitTarget({ left: 100, top: 200, right: 120, bottom: 230 })).toEqual({ left: 86, top: 191, width: 48, height: 48 })
})

test('a pot drawn larger than 48 pixels keeps its own size', () => {
  expect(hitTarget({ left: 10, top: 20, right: 90, bottom: 40 })).toEqual({ left: 10, top: 6, width: 80, height: 48 })
  expect(hitTarget({ left: 10, top: 20, right: 90, bottom: 140 })).toEqual({ left: 10, top: 20, width: 80, height: 120 })
})
