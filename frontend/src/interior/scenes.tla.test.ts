import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { bridge } from '../farm/bridge'
import { startFarm } from '../farm/FarmScene3D'
import { startWorld } from '../farm/world'
import { demoFarm } from '../test/handlers'
import { conform, loadGraph } from '../test/tla'
import { only } from '../world/season'
import { startInterior } from './InteriorScene'
import type { InteriorKey } from './plan'
import { type SceneEvent, type SceneState, sceneStep } from './scenes'

// specs/scenes/Scenes.tla, replayed against the scene reducer and against the world that runs it on timers.
vi.mock('../farm/FarmScene3D', () => ({ startFarm: vi.fn() }))
vi.mock('./InteriorScene', () => ({ startInterior: vi.fn() }))
vi.mock('../world/stage', () => ({ createTheatre: () => ({ dispose() {} }) }))

type Place = InteriorKey | 'farm'

type State = {
  scene: SceneState['kind']
  where: Place
  live: Place[]
  dark: boolean
  fading: boolean
  settle: 'none' | 'lift' | 'cottage' | 'farm'
  then: 'none' | 'cottage' | 'farm'
}

type Action = { type: 'leave' | 'stay' | 'furnish' | 'timer' } | { type: 'enter'; to: InteriorKey }

const graph = loadGraph<State, Action>('src/interior/scenes.tla.json')

function sceneOf({ scene, where }: State): SceneState {
  if (where === 'farm') return { kind: 'farm' }
  if (scene === 'entering') return { kind: 'entering', to: where }
  return scene === 'leaving' ? { kind: 'leaving', from: where } : { kind: 'inside', at: where }
}

test('the scene reducer takes every step of the reducer the spec has, and ignores every step it leaves out', () => {
  const events: SceneEvent[] = [
    { type: 'leave' },
    { type: 'faded' },
    ...(['cottage', 'shed', 'shop'] as const).map((to): SceneEvent => ({ type: 'enter', to })),
  ]
  // The world sends `faded` when its fade timer fires, and its other timer sends the reducer nothing new.
  const eventOf = (from: State, action: Action): SceneEvent | null => {
    if (action.type === 'enter') return action
    if (action.type === 'leave') return { type: 'leave' }
    return action.type === 'timer' && from.fading ? { type: 'faded' } : null
  }
  const key = (event: SceneEvent | null) => (event?.type === 'enter' ? `enter ${event.to}` : event?.type)
  let ignored = 0
  graph.states.forEach((from, index) => {
    for (const event of events) {
      const steps = graph.transitions.filter(([source, action]) => source === index && key(eventOf(from, action)) === key(event))
      const next = sceneStep(sceneOf(from), event)
      if (steps.length) for (const [, , to] of steps) expect(next).toEqual(sceneOf(graph.states[to]))
      else {
        expect(next).toEqual(sceneOf(from))
        ignored += 1
      }
    }
  })
  expect(ignored).toBeGreaterThan(40)
})

const WHERE = { latitude: 40, longitude: -100, timezone: 'America/Chicago' }
const START = { editing: false, placing: null, season: { season: 'winter' as const, progress: 0.5, mix: only('winter') } }

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

// The world keeps its state to itself, so each spec state is read off a fresh replay of the steps that led to it:
// which scenes run and whether the veil is down now, then what its timers go on to do.
function view(path: Action[]): State {
  const live: Place[] = []
  const running = (key: Place) => {
    live.push(key)
    return () => void live.splice(live.indexOf(key), 1)
  }
  vi.mocked(startFarm).mockImplementation(() => running('farm'))
  vi.mocked(startInterior).mockImplementation((_parent, key) => running(key))
  const parent = document.createElement('div')
  const stop = startWorld(parent, demoFarm, WHERE, START)
  const dark = () => parent.querySelector<HTMLElement>(':scope > div:last-child')?.style.opacity === '1'
  const at = () => [...live].sort()

  for (const action of path) {
    if (action.type === 'enter') bridge.emit('enter-building', action.to)
    else if (action.type === 'leave') bridge.emit('set-edit-mode', true)
    else if (action.type === 'stay') bridge.emit('set-edit-mode', false)
    else if (action.type === 'furnish') bridge.emit('set-furnish-mode', { id: 1, turns: 0, at: null })
    else vi.advanceTimersToNextTimer()
  }
  const now = { live: at(), dark: dark() }
  const outside = now.live.join() === 'farm'
  const here = now.live[0]

  vi.advanceTimersToNextTimer()
  const swapped = at().join() !== now.live.join()
  const arrived = at()[0]
  const lifted = !dark()
  // A walk on from the farm goes into the cottage. One from inside goes back out, and then into the cottage or no
  // further.
  const walk = (from: Place) => {
    if (from === 'farm') return 'cottage'
    vi.advanceTimersToNextTimer()
    vi.advanceTimersToNextTimer()
    return dark() ? 'cottage' : 'farm'
  }
  const state = (): State => {
    if (!swapped)
      return {
        ...now,
        then: 'none',
        scene: outside ? 'farm' : 'inside',
        where: here,
        fading: false,
        settle: !now.dark ? 'none' : lifted ? 'lift' : walk(here),
      }
    vi.advanceTimersToNextTimer()
    return {
      ...now,
      settle: 'none',
      then: dark() ? walk(arrived) : 'none',
      scene: outside ? 'entering' : 'leaving',
      where: outside ? arrived : here,
      fading: true,
    }
  }
  const read = state()
  stop()
  vi.clearAllTimers()
  return read
}

test('the world takes every step the spec allows, to the same state, and ignores every step it leaves out', () => {
  const replayed = conform(graph, {
    start: (): Action[] => [],
    step: (path, action) => [...path, action],
    view,
    routes: 3,
  })

  expect(replayed.states).toBe(28)
  expect(replayed.replayed).toBeGreaterThan(50)
  expect(replayed.transitions).toBeGreaterThan(40)
  expect(replayed.ignored).toBeGreaterThan(40)
})
