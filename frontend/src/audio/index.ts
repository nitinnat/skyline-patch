import { useSyncExternalStore } from 'react'
import { createEngine } from './engine'
import { createSettings } from './settings'

export type { Condition, Scene, Weather } from './ambience'
export type { AudioSettings } from './settings'
export { SOUNDS, type SoundName, type SoundOptions } from './voices'

export const audioSettings = createSettings(() => window.localStorage)

const engine = createEngine(
  audioSettings,
  () => (typeof AudioContext === 'undefined' ? null : new AudioContext({ latencyHint: 'interactive' })),
  import.meta.env.MODE !== 'test' && typeof window !== 'undefined',
)

export const sfx = { play: engine.play }
export const ambience = { set: engine.setAmbience, setWeather: engine.setWeather }

export const useAudioSettings = () => useSyncExternalStore(audioSettings.subscribe, audioSettings.get)
