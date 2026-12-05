import { afterEach, expect, it, vi } from 'vitest'
import { duck, startMusic } from './music'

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

afterEach(() => {
  vi.useRealTimers()
})

// Every node takes connections and records nothing, and the clock moves only when a test moves it.
function fakeContext() {
  const clock = { currentTime: 0 }
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
    cancelScheduledValues() {},
  })
  const node = () => ({
    gain: param(),
    frequency: param(),
    detune: param(),
    Q: param(),
    delayTime: param(),
    connect: (target: unknown) => target,
    disconnect() {},
    start() {},
    stop() {},
    setPeriodicWave() {},
  })
  const oscillators = vi.fn(node)
  const ctx = {
    get currentTime() {
      return clock.currentTime
    },
    sampleRate: 8000,
    createGain: node,
    createBiquadFilter: node,
    createDelay: node,
    createConvolver: node,
    createOscillator: oscillators,
    createPeriodicWave: node,
    createBuffer: (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
  }
  const advance = (seconds: number) => {
    for (let elapsed = 0; elapsed < seconds; elapsed += 0.4) {
      clock.currentTime += 0.4
      vi.advanceTimersByTime(400)
    }
  }
  return { ctx: ctx as unknown as BaseAudioContext, oscillators, advance }
}

it('music off schedules no notes, and turning it back on resumes them', () => {
  vi.useFakeTimers()
  const { ctx, oscillators, advance } = fakeContext()
  const music = startMusic(ctx, ctx.createGain(), 0.5)
  music.set('morning', 'clear')
  advance(2)
  const playing = oscillators.mock.calls.length
  expect(playing).toBeGreaterThan(0)

  music.level(0)
  const silenced = oscillators.mock.calls.length
  advance(6)
  expect(oscillators.mock.calls.length).toBe(silenced)

  music.set('dusk', 'rain')
  advance(6)
  expect(oscillators.mock.calls.length).toBe(silenced)

  music.level(0.5)
  advance(2)
  expect(oscillators.mock.calls.length).toBeGreaterThan(silenced)
})
