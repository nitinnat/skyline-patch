export type AudioSettings = { muted: boolean; volume: number }

const KEY = 'garden-audio'
export const DEFAULTS: AudioSettings = { muted: false, volume: 0.7 }

const volumeOf = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : DEFAULTS.volume

export function createSettings(storage: () => Storage) {
  const listeners = new Set<() => void>()
  let current = DEFAULTS
  try {
    const saved = JSON.parse(storage().getItem(KEY) ?? '{}')
    current = { muted: saved.muted === true, volume: volumeOf(saved.volume) }
  } catch {
    // Private windows and blocked site data keep the defaults.
  }
  return {
    get: () => current,
    set(patch: Partial<AudioSettings>) {
      current = { muted: patch.muted ?? current.muted, volume: volumeOf(patch.volume ?? current.volume) }
      try {
        storage().setItem(KEY, JSON.stringify(current))
      } catch {
        // The choice still holds for this visit.
      }
      listeners.forEach((listener) => listener())
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export type Settings = ReturnType<typeof createSettings>
