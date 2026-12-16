import { expect, test } from 'vitest'
import { type Creature, creature, MEET } from './flock'
import { passing } from './passing'

const out = (x: number): Creature => ({ ...creature('bird', 0, 0.5), mode: 'ground', shown: 1, x })
const HERO = { x: 0, y: 0, z: 0 }

test('each visitor walked up to is counted once a visit, and afresh when it comes again', () => {
  const pass = passing()
  const robin = out(MEET - 0.1)
  const far = out(MEET + 1)
  const found: unknown[] = []
  const step = () => pass.step([robin, far], HERO, (c) => found.push(c))

  step()
  step()
  expect(found).toEqual([robin])

  robin.mode = 'away'
  step()
  robin.mode = 'ground'
  step()
  expect(found).toEqual([robin, robin])
})

test('a visitor still arriving or already leaving is not counted', () => {
  const pass = passing()
  const found: unknown[] = []
  pass.step([{ ...out(0), shown: 0.5 }, { ...out(0), mode: 'leaving' }], HERO, (c) => found.push(c))

  expect(found).toEqual([])
})

test('a count beginning beside a visitor already walked up to counts it afresh', () => {
  const pass = passing()
  const robin = out(1)
  const found: unknown[] = []
  pass.step([robin], HERO, (c) => found.push(c))
  pass.afresh()
  pass.step([robin], HERO, (c) => found.push(c))

  expect(found).toEqual([robin, robin])
})
