import { expect, test } from 'vitest'
import { conform, type Graph, restrict } from './tla'

// A lamp with a switch and a fuse: on and off toggle, blowing the fuse ends it, and nothing follows.
type Lamp = { lit: boolean; blown: boolean }
type Press = { type: 'toggle' | 'blow' }

const graph: Graph<Lamp, Press> = {
  spec: 'Lamp',
  init: [0],
  states: [
    { lit: false, blown: false },
    { lit: true, blown: false },
    { lit: false, blown: true },
  ],
  transitions: [
    [0, { type: 'toggle' }, 1],
    [1, { type: 'toggle' }, 0],
    [0, { type: 'blow' }, 2],
    [1, { type: 'blow' }, 2],
  ],
}

const lamp = (step: (lamp: Lamp, press: Press) => Lamp) => ({ start: (state: Lamp) => state, step, view: (at: Lamp) => at })

const sound = (at: Lamp, { type }: Press): Lamp =>
  at.blown ? at : type === 'blow' ? { lit: false, blown: true } : { ...at, lit: !at.lit }

test('an implementation that matches the spec replays every transition and ignores the rest', () => {
  expect(conform(graph, lamp(sound))).toEqual({ states: 3, transitions: 4, ignored: 2, replayed: 3 })
})

test('a step that lands on the wrong state fails', () => {
  const stuck = (at: Lamp, press: Press) => (press.type === 'blow' ? { ...at, blown: true } : sound(at, press))
  expect(() => conform(graph, lamp(stuck))).toThrow(/Lamp: from .* on \{"type":"blow"\} .* allows/)
})

test('a step the spec leaves out fails when the implementation takes it', () => {
  const relit = (at: Lamp, press: Press) => (at.blown && press.type === 'toggle' ? { ...at, lit: !at.lit } : sound(at, press))
  expect(() => conform(graph, lamp(relit))).toThrow(/ignores that action there/)
})

test('a spec state the implementation never reaches fails', () => {
  const widened = { ...graph, states: [...graph.states, { lit: true, blown: true }] }
  expect(() => conform(widened, lamp(sound))).toThrow('reached 3 of 4 states')
})

// A bulb that gives out for good after its third press, which the lamp's own state never shows.
type Worn = Lamp & { presses: number }
const worn = {
  start: (state: Lamp): Worn => ({ ...state, presses: 0 }),
  step: (at: Worn, press: Press): Worn => {
    const next = { ...sound(at, press), presses: at.presses + 1 }
    return next.presses > 2 ? { ...next, lit: false } : next
  },
  view: ({ lit, blown }: Worn): Lamp => ({ lit, blown }),
}

test('state the view leaves out is caught only when a spec state is replayed from more than one way in', () => {
  expect(conform(graph, worn).replayed).toBe(3)
  expect(() => conform(graph, { ...worn, routes: 2 })).toThrow(/Lamp: from .* on \{"type":"toggle"\} .* allows/)
})

test('more ways in replay more of a sound implementation, and still pass', () => {
  const replay = conform(graph, { ...lamp(sound), routes: 3 })

  expect(replay).toMatchObject({ states: 3, transitions: 4 })
  expect(replay.replayed).toBeGreaterThan(3)
})

test('a graph kept to some of its actions is what those actions alone can reach', () => {
  const fused = restrict(graph, ({ type }) => type === 'blow')

  expect(fused.states).toEqual([graph.states[0], graph.states[2]])
  expect(fused.transitions).toEqual([[0, { type: 'blow' }, 1]])
  expect(conform(fused, lamp(sound))).toMatchObject({ states: 2, transitions: 1, ignored: 1 })
})

// Nothing ties a `*.tla.json` to the spec it was exported from: a spec edited without a new export still replays
// green against the old graph. `specs/tools/tlc.py` would have to write a hash of the spec and its config into the
// graph for a test to check.
test.todo('a graph exported from an older version of its spec is refused')
