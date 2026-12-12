import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { startInterior } from '../interior/InteriorScene'
import { demoFarm, demoWeatherNow } from '../test/handlers'
import { only } from '../world/season'
import { createTheatre } from '../world/stage'
import { bridge } from './bridge'
import { startFarm } from './FarmScene3D'
import { FADE_MS, RESTORE_MS, startWorld } from './world'

const stopFarm = vi.fn()
const stopInterior = vi.fn()
vi.mock('./FarmScene3D', () => ({ startFarm: vi.fn(() => stopFarm) }))
vi.mock('../interior/InteriorScene', () => ({ startInterior: vi.fn(() => stopInterior) }))
const theatre = { dispose: vi.fn() }
vi.mock('../world/stage', () => ({ createTheatre: vi.fn(() => theatre) }))

const WHERE = { latitude: 40, longitude: -100, timezone: 'America/Chicago' }
const START = { editing: false, placing: null, season: { season: 'winter' as const, progress: 0.5, mix: only('winter') } }
let stop = () => {}
const offs: (() => void)[] = []

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})
afterEach(() => {
  stop()
  offs.splice(0).forEach((off) => off())
  vi.useRealTimers()
})

function world() {
  const parent = document.createElement('div')
  stop = startWorld(parent, demoFarm, WHERE, START)
  const places = vi.fn()
  offs.push(bridge.on('place-changed', places))
  return { parent, places, veil: () => parent.lastElementChild as HTMLElement }
}

const enter = () => {
  bridge.emit('enter-building', 'cottage')
  vi.advanceTimersByTime(FADE_MS)
}

test('the farm runs alone until he walks in; the fade covers the swap, then the cottage runs alone', () => {
  const { places, veil } = world()
  expect(startFarm).toHaveBeenCalledExactlyOnceWith(theatre, demoFarm, WHERE, START)

  bridge.emit('enter-building', 'cottage')
  expect(veil().style.opacity).toBe('1')
  expect(stopFarm).not.toHaveBeenCalled()

  vi.advanceTimersByTime(FADE_MS)
  expect(stopFarm).toHaveBeenCalledOnce()
  expect(startInterior).toHaveBeenCalledExactlyOnceWith(theatre, 'cottage', demoFarm, WHERE, expect.objectContaining({ furnishing: null, arranging: false }))
  expect(places).toHaveBeenCalledExactlyOnceWith({ kind: 'inside', key: 'cottage', name: 'Cottage' })

  vi.advanceTimersByTime(100)
  expect(veil().style.opacity).toBe('0')
})

test('started again while he was in the shop, the world begins inside it and walks out to its door', () => {
  const places = vi.fn()
  offs.push(bridge.on('place-changed', places))
  stop = startWorld(document.createElement('div'), demoFarm, WHERE, START, 'shop')

  expect(startFarm).not.toHaveBeenCalled()
  expect(startInterior).toHaveBeenCalledExactlyOnceWith(theatre, 'shop', demoFarm, WHERE, expect.anything())
  expect(places).toHaveBeenCalledExactlyOnceWith({ kind: 'inside', key: 'shop', name: 'Shop' })

  bridge.emit('leave-building', null)
  vi.advanceTimersByTime(FADE_MS)
  expect(stopInterior).toHaveBeenCalledOnce()
  expect(startFarm).toHaveBeenCalledWith(theatre, demoFarm, WHERE, expect.objectContaining({ at: expect.anything() }))
})

test('the page hears the veil is down from the start of a fade until it has lifted', () => {
  world()
  const veiled = vi.fn()
  offs.push(bridge.on('veiled', veiled))

  bridge.emit('enter-building', 'cottage')
  expect(veiled).toHaveBeenLastCalledWith(true)
  vi.advanceTimersByTime(FADE_MS + 100)
  expect(veiled).toHaveBeenLastCalledWith(true)

  vi.advanceTimersByTime(FADE_MS)
  expect(veiled).toHaveBeenLastCalledWith(false)
  bridge.emit('leave-building', null)
  expect(veiled).toHaveBeenLastCalledWith(true)
})

test('leaving the cottage starts the farm again with him on its doorstep, and the page hears he is back outside', () => {
  const { places } = world()
  enter()

  bridge.emit('leave-building', null)
  vi.advanceTimersByTime(FADE_MS)

  expect(stopInterior).toHaveBeenCalledOnce()
  expect(startFarm).toHaveBeenLastCalledWith(theatre, demoFarm, WHERE, { ...START, at: { x: 5, y: 5 } })
  expect(places).toHaveBeenLastCalledWith({ kind: 'farm' })
})

test.each([
  ['shed', 'Shed', { x: 11, y: 5 }],
  ['shop', 'Shop', { x: 27, y: 5 }],
] as const)('the %s is walked into and back out of like the cottage, coming out on its own doorstep', (to, name, door) => {
  const { places } = world()

  bridge.emit('enter-building', to)
  vi.advanceTimersByTime(FADE_MS)
  expect(startInterior).toHaveBeenCalledExactlyOnceWith(theatre, to, demoFarm, WHERE, expect.objectContaining({ season: START.season }))
  expect(places).toHaveBeenLastCalledWith({ kind: 'inside', key: to, name })

  bridge.emit('leave-building', null)
  vi.advanceTimersByTime(FADE_MS)
  expect(stopInterior).toHaveBeenCalledOnce()
  expect(startFarm).toHaveBeenLastCalledWith(theatre, demoFarm, WHERE, { ...START, at: door })
  expect(places).toHaveBeenLastCalledWith({ kind: 'farm' })
})

test('placing furniture from the shop walks him out of it and on into the cottage with the piece in hand', () => {
  world()
  bridge.emit('enter-building', 'shop')
  vi.advanceTimersByTime(FADE_MS)
  const mode = { id: 4, turns: 0, at: null }

  bridge.emit('set-furnish-mode', mode)
  vi.advanceTimersByTime(FADE_MS)
  expect(startFarm).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(30 + FADE_MS)

  expect(startInterior).toHaveBeenLastCalledWith(expect.anything(), 'cottage', demoFarm, WHERE, expect.objectContaining({ furnishing: mode }))
})

test('a walk out begun the moment he arrives keeps the veil down until the farm is back', () => {
  const { veil } = world()
  enter()

  bridge.emit('leave-building', null)
  vi.advanceTimersByTime(30)
  expect(veil().style.opacity).toBe('1')

  vi.advanceTimersByTime(FADE_MS - 30)
  expect(startFarm).toHaveBeenCalledTimes(2)
  expect(veil().style.opacity).toBe('1')
  vi.advanceTimersByTime(30)
  expect(veil().style.opacity).toBe('0')
})

test('turning the piece on the way out of the shop still walks him on into the cottage', () => {
  world()
  bridge.emit('enter-building', 'shop')
  vi.advanceTimersByTime(FADE_MS + 30)

  bridge.emit('set-furnish-mode', { id: 4, turns: 0, at: null })
  vi.advanceTimersByTime(100)
  bridge.emit('set-furnish-mode', { id: 4, turns: 1, at: null })
  vi.advanceTimersByTime(FADE_MS + 30 + FADE_MS)

  expect(startInterior).toHaveBeenLastCalledWith(expect.anything(), 'cottage', demoFarm, WHERE, expect.anything())
})

test.each(['shed', 'shop'] as const)(
  'furniture picked while he is walking into the %s is carried in, back out and on into the cottage',
  (to) => {
    const { veil } = world()
    const mode = { id: 4, turns: 0, at: null }
    bridge.emit('enter-building', to)
    vi.advanceTimersByTime(100)

    bridge.emit('set-furnish-mode', mode)
    vi.advanceTimersByTime(FADE_MS - 100)
    expect(startInterior).toHaveBeenLastCalledWith(expect.anything(), to, demoFarm, WHERE, expect.objectContaining({ furnishing: mode }))

    vi.advanceTimersByTime(30 + FADE_MS)
    expect(startFarm).toHaveBeenCalledTimes(2)
    expect(veil().style.opacity).toBe('1')

    vi.advanceTimersByTime(30 + FADE_MS)
    expect(startInterior).toHaveBeenLastCalledWith(expect.anything(), 'cottage', demoFarm, WHERE, expect.objectContaining({ furnishing: mode }))
    vi.advanceTimersByTime(30)
    expect(veil().style.opacity).toBe('0')
  },
)

test('a second walk in during the fade, or a leave from the farm, does nothing', () => {
  world()
  bridge.emit('leave-building', null)
  bridge.emit('enter-building', 'cottage')
  bridge.emit('enter-building', 'cottage')
  vi.advanceTimersByTime(FADE_MS * 3)

  expect(startInterior).toHaveBeenCalledOnce()
  expect(startFarm).toHaveBeenCalledOnce()
})

test('the scene started after a fade hears the latest weather and the latest farm, and a building waits for the page to say what covers it', () => {
  world()
  const farm = { ...structuredClone(demoFarm), coins: 999 }
  bridge.emit('set-farm', farm)
  bridge.emit('set-weather', demoWeatherNow)
  bridge.emit('set-view-inset', { left: 10, right: 0, top: 20, bottom: 30 })
  const weather = vi.fn()
  const inset = vi.fn()
  offs.push(bridge.on('set-weather', weather), bridge.on('set-view-inset', inset))

  enter()

  expect(startInterior).toHaveBeenCalledWith(expect.anything(), 'cottage', farm, WHERE, expect.anything())
  expect(weather).toHaveBeenCalledExactlyOnceWith(demoWeatherNow)
  expect(inset).not.toHaveBeenCalled()
  bridge.emit('leave-building', null)
  vi.advanceTimersByTime(FADE_MS)
  expect(inset).toHaveBeenCalledExactlyOnceWith({ left: 10, right: 0, top: 20, bottom: 30 })
})

test('arranging from inside walks him out to the farm in Arrange', () => {
  world()
  enter()

  bridge.emit('set-edit-mode', true)
  vi.advanceTimersByTime(FADE_MS)

  expect(startFarm).toHaveBeenLastCalledWith(expect.anything(), demoFarm, WHERE, expect.objectContaining({ editing: true, at: { x: 5, y: 5 } }))
})

test.each([
  ['Arrange', () => bridge.emit('set-edit-mode', true)],
  ['a decoration to place', () => bridge.emit('set-place-mode', { id: 4, at: null, turns: 0 })],
  ['a walk out', () => bridge.emit('leave-building', null)],
])('%s asked for while he is walking in takes him back out to the farm once he has arrived', (_, ask) => {
  const { veil } = world()
  bridge.emit('enter-building', 'shed')
  vi.advanceTimersByTime(100)

  ask()
  vi.advanceTimersByTime(FADE_MS - 100)
  expect(startInterior).toHaveBeenCalledOnce()
  expect(veil().style.opacity).toBe('1')

  vi.advanceTimersByTime(30 + FADE_MS)
  expect(stopInterior).toHaveBeenCalledOnce()
  expect(startFarm).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(30)
  expect(veil().style.opacity).toBe('0')
  expect(startInterior).toHaveBeenCalledOnce()
})

test('Arrange asked for on his way to the cottage with a piece in hand keeps him on the farm', () => {
  const { veil } = world()
  bridge.emit('enter-building', 'shop')
  vi.advanceTimersByTime(FADE_MS + 30)
  bridge.emit('set-furnish-mode', { id: 4, turns: 0, at: null })
  vi.advanceTimersByTime(100)

  bridge.emit('set-edit-mode', true)
  vi.advanceTimersByTime(FADE_MS + 30 + FADE_MS)

  expect(startInterior).toHaveBeenCalledOnce()
  expect(startFarm).toHaveBeenLastCalledWith(expect.anything(), demoFarm, WHERE, expect.objectContaining({ editing: true }))
  expect(veil().style.opacity).toBe('0')
})

test('placing a piece of furniture from the farm walks him into the cottage with the piece in hand', () => {
  world()
  const mode = { id: 4, turns: 1, at: null }

  bridge.emit('set-furnish-mode', mode)
  vi.advanceTimersByTime(FADE_MS)

  expect(startInterior).toHaveBeenCalledWith(expect.anything(), 'cottage', demoFarm, WHERE, expect.objectContaining({ furnishing: mode }))
})

test('every scene of a visit plays in the one theatre, on its one canvas, until the world stops', () => {
  const { parent } = world()
  enter()
  bridge.emit('leave-building', null)
  vi.advanceTimersByTime(FADE_MS)

  expect(createTheatre).toHaveBeenCalledExactlyOnceWith(parent.querySelector('canvas'), expect.anything())
  expect(vi.mocked(startFarm).mock.calls.map(([stage]) => stage)).toEqual([theatre, theatre])
  expect(startInterior).toHaveBeenCalledExactlyOnceWith(theatre, 'cottage', demoFarm, WHERE, expect.anything())
  expect(parent.querySelectorAll('canvas')).toHaveLength(1)
  expect(theatre.dispose).not.toHaveBeenCalled()

  stop()
  stop = () => {}
  expect(theatre.dispose).toHaveBeenCalledOnce()
})

test('a lost context is told to the page at once, as gone once it has not soon come back, and its return however late', () => {
  world()
  const heard = vi.fn()
  offs.push(bridge.on('scene-context', heard))
  const [, context] = vi.mocked(createTheatre).mock.calls[0]

  context?.lost?.()
  expect(heard.mock.calls).toEqual([['lost']])
  vi.advanceTimersByTime(RESTORE_MS - 1)
  expect(heard).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(1)
  expect(heard).toHaveBeenLastCalledWith('gone')

  context?.restored?.()
  expect(heard).toHaveBeenLastCalledWith('back')
})

test('a context restored in time, or a world stopped while it waits, is never told to the page as gone', () => {
  world()
  const heard = vi.fn()
  offs.push(bridge.on('scene-context', heard))
  const [, context] = vi.mocked(createTheatre).mock.calls[0]

  context?.lost?.()
  vi.advanceTimersByTime(RESTORE_MS - 1)
  context?.restored?.()
  context?.lost?.()
  stop()
  stop = () => {}
  vi.advanceTimersByTime(RESTORE_MS * 2)

  expect(heard.mock.calls).toEqual([['lost'], ['back'], ['lost']])
})

test.each([
  ['Arrange', (on: boolean) => bridge.emit('set-edit-mode', on)],
  ['A decoration to place', (on: boolean) => bridge.emit('set-place-mode', on ? { id: 4, at: null, turns: 0 } : null)],
])('%s switched on and off again while he is walking in leaves him inside', (_, set) => {
  const { veil } = world()
  bridge.emit('enter-building', 'shed')
  vi.advanceTimersByTime(100)

  set(true)
  set(false)
  vi.advanceTimersByTime(FADE_MS - 100 + 30)

  expect(veil().style.opacity).toBe('0')
  vi.advanceTimersByTime(FADE_MS * 2)
  expect(stopInterior).not.toHaveBeenCalled()
  expect(startFarm).toHaveBeenCalledOnce()
})

test('Arrange switched off while a decoration is still to be placed keeps the walk out', () => {
  world()
  bridge.emit('enter-building', 'shed')
  vi.advanceTimersByTime(100)

  bridge.emit('set-edit-mode', true)
  bridge.emit('set-place-mode', { id: 4, at: null, turns: 0 })
  bridge.emit('set-edit-mode', false)
  vi.advanceTimersByTime(FADE_MS + 30 + FADE_MS)

  expect(startFarm).toHaveBeenCalledTimes(2)
})

test('stopping the world stops the running scene and removes the veil', () => {
  const { parent } = world()
  enter()

  stop()
  stop = () => {}

  expect(stopInterior).toHaveBeenCalledOnce()
  expect(parent.children).toHaveLength(0)
})
