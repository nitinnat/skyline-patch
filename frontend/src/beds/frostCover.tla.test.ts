import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { conform, loadGraph } from '../test/tla'
import { FrostCovers, type Tunnel } from './frostCover'

// specs/frost_cover/FrostCover.tla, replayed against FrostCovers for one bed. The class keeps its mode to itself, so
// each spec state is read off a fresh replay of the steps that led to it: what is on the bed now, then what the
// cover does next.
const motion = vi.hoisted(() => ({ reduced: false, steps: new Set<(seconds: number) => boolean>() }))
vi.mock('../world/motion', () => ({
  reducedMotion: () => motion.reduced,
  play: (step: (seconds: number) => boolean) => {
    motion.steps.add(step)
    return () => motion.steps.delete(step)
  },
}))

const FULL = 2
const POT = 1
// The spec reads only how far a cover is unrolled, so the tunnel is as small as one gets: each replay builds its cloth.
const TUNNEL: Tunnel = { length: 1, span: 1, rim: 1, soil: 0.8, top: 2, across: false }
const EARLY_S = 0.1
const MID_S = 0.001
const LATE_S = 10

type State = { mode: 'unseen' | 'off' | 'covering' | 'on' | 'uncovering'; shown: number; reduced: boolean }

type Action = { type: 'frame' | 'finish' | 'sweep' } | { type: 'place'; sheltered: boolean } | { type: 'motion'; reduced: boolean }

type Run = { reduced: boolean; path: Action[] }

function view({ reduced, path }: Run): State {
  motion.reduced = reduced
  motion.steps.clear()
  const covers = new FrostCovers()
  const body = new THREE.Object3D()
  const frame = (seconds: number) => {
    for (const step of [...motion.steps]) if (!step(seconds)) motion.steps.delete(step)
  }
  // A build draws every bed still there, then sweeps the covers of the ones that are gone.
  const build = (sheltered?: boolean) => {
    if (sheltered !== undefined) covers.place(POT, body, sheltered, TUNNEL, () => {})
    covers.sweep()
  }
  const cover = () => body.getObjectByName('bed-cover')
  const shown = () => {
    const stretch = cover()?.scale.z ?? 0
    return stretch === 1 ? FULL : stretch > 0.001 ? 1 : 0
  }
  for (const action of path) {
    if (action.type === 'place') build(action.sheltered)
    else if (action.type === 'sweep') build()
    else if (action.type === 'motion') motion.reduced = action.reduced
    else if (action.type === 'finish') frame(LATE_S)
    // The spec has no clock: part way along, a frame either moves nothing it can see or is the finish. So a frame
    // part way along comes too soon after the roll began to end it, however short a roll turned round has become.
    else frame(shown() === 1 ? MID_S : EARLY_S)
  }
  const state = { shown: shown(), reduced: motion.reduced }
  const rolling = motion.steps.size
  const worn = cover() !== undefined
  expect(rolling).toBeLessThanOrEqual(1)

  let mode: State['mode']
  if (rolling) {
    frame(LATE_S)
    mode = cover() ? 'covering' : 'uncovering'
  } else if (worn) mode = 'on'
  else {
    motion.reduced = false
    build(true)
    mode = motion.steps.size ? 'off' : 'unseen'
  }
  covers.dispose()
  return { ...state, mode }
}

test('a frost cover takes every step the spec allows, to the same state, and ignores every step it leaves out', () => {
  const replayed = conform(loadGraph<State, Action>('src/beds/frostCover.tla.json'), {
    start: ({ reduced }): Run => ({ reduced, path: [] }),
    step: (run, action) => ({ ...run, path: [...run.path, action] }),
    view,
    routes: 3,
  })

  expect(replayed.states).toBe(18)
  expect(replayed.replayed).toBeGreaterThan(40)
  expect(replayed.transitions).toBeGreaterThan(70)
  expect(replayed.ignored).toBeGreaterThan(20)
})
