export type AudioSettings = { muted: boolean; volume: number; musicMuted: boolean; music: number; haptics: boolean }

const KEY = 'garden-audio'
export const DEFAULTS: AudioSettings = { muted: false, volume: 0.7, musicMuted: false, music: 0.5, haptics: true }

const levelOf = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback

const read = (saved: Partial<Record<keyof AudioSettings, unknown>>): AudioSettings => ({
  muted: saved.muted === true,
  volume: levelOf(saved.volume, DEFAULTS.volume),
  musicMuted: saved.musicMuted === true,
  music: levelOf(saved.music, DEFAULTS.music),
  haptics: saved.haptics !== false,
})

export function createSettings(storage: () => Storage) {
  const listeners = new Set<() => void>()
  let current = DEFAULTS
  try {
    current = read(JSON.parse(storage().getItem(KEY) ?? '{}') ?? {})
  } catch {
    // Private windows and blocked site data keep the defaults.
  }
  return {
    get: () => current,
    set(patch: Partial<AudioSettings>) {
      current = read({ ...current, ...patch })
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
