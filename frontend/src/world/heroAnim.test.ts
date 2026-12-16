import { describe, expect, test } from 'vitest'
import {
  ACTION_SECONDS,
  FADE_SECONDS,
  STROLL,
  advance,
  blendPose,
  gait,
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
  test('in the air between two footfalls one leg trails and the other leads, and they change over a step on', () => {
    const [first, next] = [0.25, 0.75].map((cycle) => poseAt('walk', 0, { cycle, speed: STROLL, since: 0 }))
    expect(first.legL).toBeGreaterThan(0)
    expect(first.legR).toBeLessThan(-0.2)
    expect(first.legL - first.legR).toBeGreaterThan(0.5)
    expect(next.legL).toBeCloseTo(first.legR)
    expect(next.legR).toBeCloseTo(first.legL)
  })

  test('a faster pace takes quicker, longer steps, and a foot is always lifted before the other lands', () => {
    const [stroll, hurry] = [gait(STROLL), gait(STROLL / 0.6)]
    expect(hurry.cadence).toBeGreaterThan(stroll.cadence)
    expect(hurry.step).toBeGreaterThan(stroll.step)
    for (const stride of [stroll, hurry]) {
      expect(stride.cadence * stride.step).toBeCloseTo(stride === stroll ? STROLL : STROLL / 0.6)
      expect(stride.planted).toBeLessThan(0.8)
    }
  })

  test('at a stroll he walks briskly rather than lunging: the planted knee all but straight mid-step, the swinging knee under a right angle and the forearms below level', () => {
    const poses = Array.from({ length: 100 }, (_, k) => poseAt('walk', 0, { cycle: k / 100, speed: STROLL, since: 0 }))
    expect(poses[0].kneeL).toBeLessThan(0.35)
    for (const pose of poses) {
      expect(Math.max(pose.kneeL, pose.kneeR)).toBeLessThan(1.45)
      expect(Math.min(pose.legL, pose.legR)).toBeGreaterThan(-0.7)
      expect(pose.elbowR - pose.armRX).toBeLessThan(1.2)
      expect(pose.elbowL - pose.armLX).toBeLessThan(1.2)
    }
  })

  test('waving raises the free forearm from a bent elbow with the palm turned out, then lowers it, and the can stays put', () => {
    const at = (since: number) => poseAt('wave', 1, { cycle: 0, speed: STROLL, since })
    for (const since of [0.5, 0.8, 1.1]) {
      expect(at(since).armRZ).toBeGreaterThan(0.9)
      expect(at(since).foreRZ).toBeGreaterThan(1.1)
      expect(at(since).palmR).toBeCloseTo(Math.PI / 2)
    }
    expect(at(0.7).foreRZ).not.toBeCloseTo(at(0.9).foreRZ, 1)
    for (const since of [0, ACTION_SECONDS.wave]) expect(at(since).armRZ + at(since).foreRZ + at(since).palmR).toBe(0)
    expect(at(0.8).armLZ).toBe(poseAt('idle', 1).armLZ)
  })

  test('watering tips the can', () => {
    expect(poseAt('water', 1).canX).toBeGreaterThan(0.9)
    expect(poseAt('idle', 1).canX).toBe(0)
  })

  test('a blend lies between its two poses', () => {
    const half = blendPose({ idle: 0.5, water: 0.5 }, 1)
    expect(half.armLX).toBeCloseTo((poseAt('idle', 1).armLX + poseAt('water', 1).armLX) / 2)
  })
})
