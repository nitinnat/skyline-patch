import { describe, expect, test } from 'vitest'
import {
  ACTION_SECONDS,
  FADE_SECONDS,
  advance,
  blendPose,
  initialAnim,
  play,
  poseAt,
  setMoving,
  startAction,
  weights,
} from './heroAnim'

const run = (state: ReturnType<typeof initialAnim>, seconds: number, step = 1 / 60) => {
  for (let t = 0; t < seconds; t += step) state = advance(state, step)
  return state
}

describe('hero animation states', () => {
  test('starts idle at full weight', () => {
    expect(weights(initialAnim())).toEqual({ idle: 1 })
  })

  test('walking crossfades from idle and settles', () => {
    let state = setMoving(initialAnim(), true)
    expect(state.pose).toBe('walk')
    expect(weights(state)).toEqual({ idle: 1, walk: 0 })
    state = advance(state, FADE_SECONDS / 2)
    const mid = weights(state)
    expect(mid.idle).toBeCloseTo(0.5)
    expect(mid.walk).toBeCloseTo(0.5)
    state = advance(state, FADE_SECONDS)
    expect(weights(state)).toEqual({ walk: 1 })
  })

  test('asking for the same move again changes nothing', () => {
    const walking = run(setMoving(initialAnim(), true), 1)
    expect(setMoving(walking, true)).toBe(walking)
  })

  test('watering plays for its length and then returns to idle', () => {
    let state = startAction(initialAnim(), 'water')
    expect(state.pose).toBe('water')
    state = run(state, ACTION_SECONDS.water - 0.1)
    expect(state.pose).toBe('water')
    state = run(state, 0.2)
    expect(state.action).toBeNull()
    expect(state.pose).toBe('idle')
    expect(state.from).toBe('water')
    expect(weights(run(state, 1))).toEqual({ idle: 1 })
  })

  test('an action while walking returns to walking, even if the walk began during it', () => {
    let state = startAction(initialAnim(), 'wave')
    state = setMoving(state, true)
    expect(state.pose).toBe('wave')
    state = run(state, ACTION_SECONDS.wave + 0.05)
    expect(state.pose).toBe('walk')
  })

  test('a change in mid fade starts from the pose that was showing most', () => {
    let state = setMoving(initialAnim(), true)
    state = advance(state, FADE_SECONDS * 0.2)
    state = startAction(state, 'wave')
    expect(state.from).toBe('idle')
    state = run(startAction(run(setMoving(initialAnim(), true), FADE_SECONDS * 0.8), 'water'), 0)
    expect(state.from).toBe('walk')
  })

  test('play maps moves to the base and actions to one-off actions', () => {
    expect(play(initialAnim(), 'walk')).toMatchObject({ base: 'walk', pose: 'walk', action: null })
    expect(play(play(initialAnim(), 'walk'), 'idle')).toMatchObject({ base: 'idle', pose: 'idle' })
    expect(play(initialAnim(), 'wave')).toMatchObject({ base: 'idle', pose: 'wave', action: 'wave' })
  })

  test('a move cuts a playing action short', () => {
    expect(play(play(initialAnim(), 'water'), 'walk')).toMatchObject({ base: 'walk', pose: 'walk', action: null })
    expect(play(play(initialAnim(), 'wave'), 'idle')).toMatchObject({ base: 'idle', pose: 'idle', action: null })
  })

  test('weights always sum to one', () => {
    let state = setMoving(initialAnim(), true)
    for (let k = 0; k < 40; k++) {
      state = advance(k === 10 ? startAction(state, 'water') : state, 0.03)
      const total = Object.values(weights(state)).reduce((a, b) => a + b, 0)
      expect(total).toBeCloseTo(1, 9)
    }
  })
})

describe('poses', () => {
  test('walking swings the legs in opposition', () => {
    const pose = poseAt('walk', 0.2)
    expect(pose.legL).toBeCloseTo(-pose.legR)
    expect(Math.abs(pose.legL)).toBeGreaterThan(0.1)
  })

  test('waving lifts the arm overhead and watering tips the can', () => {
    expect(poseAt('wave', 1).armLZ).toBeLessThan(-2)
    expect(poseAt('water', 1).canX).toBeGreaterThan(0.9)
    expect(poseAt('idle', 1).canX).toBe(0)
  })

  test('a blend lies between its two poses', () => {
    const half = blendPose({ idle: 0.5, water: 0.5 }, 1)
    expect(half.armLX).toBeCloseTo((poseAt('idle', 1).armLX + poseAt('water', 1).armLX) / 2)
  })
})
