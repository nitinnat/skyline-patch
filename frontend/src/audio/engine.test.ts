import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeAudioContext } from '../test/audioContext'
import { createEngine } from './engine'
import { createSettings } from './settings'

const settingsWith = (saved: object = {}) => {
  const store = new Map([['garden-audio', JSON.stringify(saved)]])
  return createSettings(() => ({
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: () => null,
    length: store.size,
  }))
}

const gesture = () => window.dispatchEvent(new Event('pointerdown'))

const tab = (hidden: boolean) => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden)
  document.dispatchEvent(new Event('visibilitychange'))
}

function playing(saved: object = {}) {
  vi.useFakeTimers()
  const audio = fakeAudioContext()
  const settings = settingsWith(saved)
  return { ...audio, settings, engine: createEngine(settings, () => audio.ctx) }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('audio engine', () => {
  it('makes no audio context until the first gesture', () => {
    const make = vi.fn(() => null)
    const engine = createEngine(settingsWith(), make)
    engine.setAmbience('farm', 'day')
    expect(make).not.toHaveBeenCalled()
    gesture()
    expect(make).toHaveBeenCalledTimes(1)
  })

  it('stays silent and stops asking when Web Audio is missing', () => {
    const make = vi.fn(() => null)
    const engine = createEngine(settingsWith(), make)
    gesture()
    gesture()
    expect(() => engine.play('coin')).not.toThrow()
    expect(() => engine.setAmbience('garden', 'night')).not.toThrow()
    expect(make).toHaveBeenCalledTimes(1)
  })

  it('makes nothing while muted, and wakes when the player unmutes', () => {
    const make = vi.fn(() => null)
    const settings = settingsWith({ muted: true })
    const engine = createEngine(settings, make)
    gesture()
    engine.play('tap')
    expect(make).not.toHaveBeenCalled()
    settings.set({ muted: false })
    expect(make).toHaveBeenCalledTimes(1)
  })

  it('coming back to the tab before any gesture makes no audio context', () => {
    const make = vi.fn(() => null)
    createEngine(settingsWith(), make)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(make).not.toHaveBeenCalled()
  })

  it('a volume change makes no audio context; only unmuting does', () => {
    const make = vi.fn(() => null)
    const settings = settingsWith()
    createEngine(settings, make)
    settings.set({ volume: 0.3 })
    expect(make).not.toHaveBeenCalled()
  })

  it('the first gesture resumes the new context', () => {
    const { fake } = playing()
    gesture()
    expect(fake.state).toBe('running')
  })

  it('a sound starts a source at the present moment', () => {
    const { engine, fake, started } = playing()
    gesture()
    fake.currentTime = 12
    const before = started.length
    engine.play('coin')
    const sources = started.slice(before)
    expect(sources.length).toBeGreaterThan(0)
    expect(Math.min(...sources)).toBeGreaterThanOrEqual(12)
    expect(Math.min(...sources)).toBeLessThan(12.1)
  })

  it('a sound asked for twice within a few milliseconds plays once', () => {
    const { engine, started } = playing()
    gesture()
    engine.play('tap')
    const once = started.length
    engine.play('tap')
    expect(started.length).toBe(once)
    vi.advanceTimersByTime(40)
    engine.play('tap')
    expect(started.length).toBeGreaterThan(once)
  })

  it('a muted player hears nothing, and no sound starts while the tab is hidden', () => {
    const { engine, settings, started } = playing()
    gesture()
    settings.set({ muted: true })
    const before = started.length
    engine.play('coin')
    expect(started.length).toBe(before)

    settings.set({ muted: false })
    tab(true)
    engine.play('coin')
    expect(started.length).toBe(before)
  })

  it('muting suspends the context after its fade, and unmuting resumes it', () => {
    const { fake, settings } = playing()
    gesture()
    settings.set({ muted: true })
    expect(fake.state).toBe('running')
    vi.advanceTimersByTime(250)
    expect(fake.state).toBe('suspended')

    settings.set({ muted: false })
    expect(fake.state).toBe('running')
  })

  it('a mute taken back during its fade never suspends the context', () => {
    const { fake, settings } = playing()
    gesture()
    settings.set({ muted: true })
    settings.set({ muted: false })
    vi.advanceTimersByTime(250)
    expect(fake.suspended).toBe(0)
  })

  it('hiding the tab suspends the context after the music fades, and coming back resumes it', () => {
    const { fake } = playing()
    gesture()
    tab(true)
    expect(fake.state).toBe('running')
    vi.advanceTimersByTime(1100)
    expect(fake.state).toBe('suspended')

    tab(false)
    expect(fake.state).toBe('running')
  })

  it('coming back to the tab while muted leaves the context suspended', () => {
    const { fake, settings } = playing()
    gesture()
    settings.set({ muted: true })
    tab(true)
    vi.advanceTimersByTime(1100)
    tab(false)
    expect(fake.state).toBe('suspended')
  })

  it('a warm August night starts the crickets and katydids, a cold one does not', () => {
    vi.stubGlobal('AudioBufferSourceNode', class {})
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const night = (temperature_f: number) => {
      const { engine, started } = playing()
      vi.setSystemTime(new Date(2026, 7, 10, 22))
      engine.setWeather({ condition: 'rain', wind_mph: 0, temperature_f })
      gesture()
      const before = started.length
      engine.setAmbience('farm', 'night')
      return started.length - before
    }
    expect(night(75)).toBeGreaterThan(night(35))
  })

  it('a muted player gets no night chorus', () => {
    const make = vi.fn(() => null)
    const engine = createEngine(settingsWith({ muted: true }), make)
    engine.setWeather({ condition: 'clear', wind_mph: 0, temperature_f: 75 })
    engine.setAmbience('farm', 'night')
    gesture()
    expect(make).not.toHaveBeenCalled()
  })
})
