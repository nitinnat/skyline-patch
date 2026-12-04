import { expect, test } from 'vitest'
import { lightFor } from './light'
import { sunPhase } from './sun'

const at = (iso: string) => lightFor(sunPhase(40, -100, new Date(iso)))

test('day is brighter than dusk, and dusk than night', () => {
  const day = at('2026-06-21T18:42:00Z')
  const dusk = at('2026-06-22T02:50:00Z')
  const night = at('2026-06-21T06:42:00Z')
  expect(day.power).toBeGreaterThan(dusk.power)
  expect(dusk.power).toBeGreaterThan(night.power)
  expect(day.hemi).toBeGreaterThan(night.hemi)
  expect(day.env).toBeGreaterThan(dusk.env)
  expect(dusk.env).toBeGreaterThan(night.env)
})

test('lamps glow only once the sun is going down', () => {
  expect(at('2026-06-21T18:42:00Z').glow).toBe(0)
  expect(at('2026-06-22T02:50:00Z').glow).toBeGreaterThan(0.3)
  expect(at('2026-06-21T06:42:00Z').glow).toBe(1)
})

test('the light always comes from above and is a unit vector', () => {
  for (let hour = 0; hour < 24; hour++) {
    const { direction } = at(`2026-03-20T${String(hour).padStart(2, '0')}:00:00Z`)
    expect(Math.hypot(...direction)).toBeCloseTo(1, 9)
    expect(direction[1]).toBeGreaterThan(0.2)
  }
})

test('morning light comes from the east and evening light from the west', () => {
  expect(at('2026-03-20T14:30:00Z').direction[0]).toBeGreaterThan(0.3)
  expect(at('2026-03-20T22:30:00Z').direction[0]).toBeLessThan(-0.3)
})

test('noon light in the northern hemisphere comes from the south', () => {
  expect(at('2026-06-21T18:42:00Z').direction[2]).toBeGreaterThan(0)
})

test('night is warm purple, not blue-green', () => {
  const night = at('2026-06-21T06:42:00Z')
  const [r, g, b] = [16, 8, 0].map((shift) => (night.sky >> shift) & 255)
  expect(b).toBeGreaterThan(g)
  expect(r).toBeGreaterThan(g * 0.8)
  expect(r + g + b).toBeLessThan(3 * 128)
})
