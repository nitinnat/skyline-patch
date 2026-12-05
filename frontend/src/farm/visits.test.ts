import { expect, test } from 'vitest'
import { ACTION_SECONDS } from '../world/heroAnim'
import { demoFarm } from '../test/handlers'
import { act, actionFor, effectAt, heldShelter, stance, touching, type VisitState } from './visits'

const acting = (kind: VisitState['visit']['kind']): VisitState & { phase: 'acting' } => ({
  visit: { potId: 1, kind, care: kind === 'water' ? 'watered' : 'sheltered' },
  phase: 'acting',
  elapsed: 0,
})

const run = (state: VisitState & { phase: 'acting' }, step = 1 / 30) => {
  const landed: number[] = []
  let current: VisitState | null = state
  let t = 0
  while (current?.phase === 'acting') {
    const next = act(current, step)
    t += step
    if (next.land) landed.push(t)
    current = next.state
  }
  return { landed, ended: t }
}

test('watering tips the can and every other quest waves', () => {
  expect(actionFor('water')).toBe('water')
  expect(actionFor('protect')).toBe('wave')
  expect(actionFor('bring_out')).toBe('wave')
  expect(actionFor('look_in')).toBe('wave')
})

test('the splash lands once, part way through the water pose', () => {
  const { landed, ended } = run(acting('water'))
  expect(landed).toHaveLength(1)
  expect(landed[0]).toBeGreaterThan(0.3 * ACTION_SECONDS.water)
  expect(landed[0]).toBeLessThan(0.5 * ACTION_SECONDS.water)
  expect(ended).toBeCloseTo(ACTION_SECONDS.water, 1)
})

test('a cloche change lands once, as the action ends', () => {
  const { landed, ended } = run(acting('protect'))
  expect(landed).toHaveLength(1)
  expect(landed[0]).toBeCloseTo(ended)
  expect(effectAt('bring_out')).toBe(ACTION_SECONDS.wave)
})

test('a pot keeps the cloche it had before the answer until the action lands', () => {
  expect(heldShelter('protect')).toBe(false)
  expect(heldShelter('bring_out')).toBe(true)
  expect(heldShelter('water')).toBeNull()
  expect(heldShelter('look_in')).toBeNull()
})

test('he acts only from a tile touching the pot', () => {
  const pot = { ...demoFarm.pots[0], tiles: [[3, 3], [4, 3]] as [number, number][] }

  expect(touching({ x: 5, y: 3 }, pot)).toEqual({ x: 4, y: 3 })
  expect(touching({ x: 3, y: 2 }, pot)).toEqual({ x: 3, y: 3 })
  expect(touching({ x: 6, y: 3 }, pot)).toBeUndefined()
  expect(touching({ x: 5, y: 4 }, pot)).toBeUndefined()
})

const potAt = (x: number, y: number, w = 1, h = 1) => ({
  ...demoFarm.pots[0],
  tile_x: x,
  tile_y: y,
  w,
  h,
  tiles: Array.from({ length: w * h }, (_, i): [number, number] => [x + (i % w), y + Math.floor(i / w)]),
})
const everywhere = () => true

test('in front of a pot he steps to one side, so the camera sees the pot beside him, and turns to it', () => {
  const pot = potAt(5, 5)
  const { at, face } = stance({ x: 5, y: 6 }, pot, everywhere)

  expect(Math.abs(at.x - 5.5)).toBeGreaterThan(0.6)
  expect(at.z).toBeCloseTo(6.5)
  expect(Math.sign(Math.sin(face))).toBe(Math.sign(5.5 - at.x))
  expect(Math.cos(face)).toBeLessThan(0)
})

test('he steps aside to whichever side is free, and only a little when neither is', () => {
  const pot = potAt(5, 5)
  expect(stance({ x: 5, y: 6 }, pot, ({ x }) => x !== 6).at.x).toBeLessThan(5)
  expect(stance({ x: 5, y: 6 }, pot, ({ x }) => x !== 4).at.x).toBeGreaterThan(6)
  expect(Math.abs(stance({ x: 5, y: 6 }, pot, ({ x }) => x === 5).at.x - 5.5)).toBeLessThanOrEqual(0.25)
})

test('in front of a big pot he stands past its nearer edge, not in front of its middle', () => {
  const pot = potAt(9, 9, 2, 2)
  expect(stance({ x: 10, y: 11 }, pot, everywhere).at.x).toBeGreaterThan(11)
  expect(stance({ x: 9, y: 11 }, pot, everywhere).at.x).toBeLessThan(9)
})

test('beside a pot he stands a little towards the camera; behind it he stays where he is', () => {
  const pot = potAt(5, 5)
  const side = stance({ x: 6, y: 5 }, pot, everywhere).at
  expect(side.x).toBeCloseTo(6.5)
  expect(side.z).toBeGreaterThan(5.7)
  expect(stance({ x: 5, y: 4 }, pot, everywhere).at).toEqual({ x: 5.5, z: 4.5 })
})
