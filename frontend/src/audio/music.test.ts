import { expect, it } from 'vitest'
import { duck } from './music'

// Enough of an AudioParam to follow setTargetAtTime curves, the only kind the duck schedules.
function param() {
  let targets: { value: number; at: number; constant: number }[] = []
  const valueAt = (time: number) =>
    targets.reduce((value, target, i) => {
      if (time <= target.at) return value
      const until = Math.min(time, targets[i + 1]?.at ?? time)
      return target.value + (value - target.value) * Math.exp(-(until - target.at) / target.constant)
    }, 1)
  return {
    valueAt,
    cancelScheduledValues: (at: number) => {
      targets = targets.filter((target) => target.at < at)
    },
    setTargetAtTime: (value: number, at: number, constant: number) => {
      targets.push({ value, at, constant })
    },
  }
}

it('ducks the music bus under a reward sound and brings it back within a second and a half', () => {
  const gain = param()
  duck(gain, 10)
  expect(gain.valueAt(10)).toBe(1)
  expect(gain.valueAt(10.15)).toBeLessThan(0.35)
  expect(gain.valueAt(10.45)).toBeLessThan(0.35)
  expect(gain.valueAt(11)).toBeGreaterThan(0.5)
  expect(gain.valueAt(12)).toBeGreaterThan(0.95)
})

it('a second reward while ducked keeps the music down without a jump', () => {
  const gain = param()
  duck(gain, 10)
  duck(gain, 10.3)
  expect(gain.valueAt(10.6)).toBeLessThan(0.35)
  expect(gain.valueAt(10.3001)).toBeCloseTo(gain.valueAt(10.2999), 2)
})
