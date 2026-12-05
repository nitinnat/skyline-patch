import { afterEach, describe, expect, it, vi } from 'vitest'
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

afterEach(() => {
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
})
