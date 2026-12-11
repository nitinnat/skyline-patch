import { expect, test } from 'vitest'
import { conform, type Graph } from './tla'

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
  expect(conform(graph, lamp(sound))).toEqual({ states: 3, transitions: 4, ignored: 2 })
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
