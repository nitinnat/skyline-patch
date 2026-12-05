import { describe, expect, it, vi } from 'vitest'
import { createSettings, DEFAULTS } from './settings'

const memory = (saved?: string) => {
  const store = new Map<string, string>(saved === undefined ? [] : [['garden-audio', saved]])
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: () => null,
    length: store.size,
  }
}

describe('audio settings', () => {
  it('starts gentle and unmuted', () => {
    expect(createSettings(() => memory()).get()).toEqual(DEFAULTS)
    expect(DEFAULTS).toEqual({ muted: false, volume: 0.7, musicMuted: false, music: 0.5, haptics: true })
  })

  it('keeps a change for the next visit', () => {
    const storage = memory()
    createSettings(() => storage).set({ muted: true, volume: 0.4, musicMuted: true, music: 0.2, haptics: false })
    expect(createSettings(() => storage).get()).toEqual({
      muted: true,
      volume: 0.4,
      musicMuted: true,
      music: 0.2,
      haptics: false,
    })
  })

  it('changes one field without losing the other', () => {
    const settings = createSettings(() => memory())
    settings.set({ volume: 0.2 })
    settings.set({ muted: true })
    expect(settings.get()).toEqual({ ...DEFAULTS, muted: true, volume: 0.2 })
  })

  it('holds the volume between silent and full', () => {
    const settings = createSettings(() => memory())
    settings.set({ volume: 3 })
    expect(settings.get().volume).toBe(1)
    settings.set({ volume: -1 })
    expect(settings.get().volume).toBe(0)
    settings.set({ volume: Number.NaN })
    expect(settings.get().volume).toBe(DEFAULTS.volume)
    settings.set({ music: 2 })
    expect(settings.get().music).toBe(1)
  })

  it('falls back to the defaults on damaged or odd saved values', () => {
    expect(createSettings(() => memory('{not json')).get()).toEqual(DEFAULTS)
    expect(createSettings(() => memory('null')).get()).toEqual(DEFAULTS)
    expect(createSettings(() => memory('{"muted":"yes","volume":"loud","haptics":"no"}')).get()).toEqual(DEFAULTS)
    expect(createSettings(() => memory('{"muted":false,"volume":0.3}')).get()).toEqual({ ...DEFAULTS, volume: 0.3 })
  })

  it('works when storage is blocked', () => {
    const settings = createSettings(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(settings.get()).toEqual(DEFAULTS)
    settings.set({ muted: true })
    expect(settings.get().muted).toBe(true)
  })

  it('tells subscribers about each change until they leave', () => {
    const settings = createSettings(() => memory())
    const listener = vi.fn()
    const leave = settings.subscribe(listener)
    settings.set({ muted: true })
    leave()
    settings.set({ muted: false })
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
