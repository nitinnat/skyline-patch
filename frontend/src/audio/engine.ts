import type { Phase } from '../world/sun'
import { dry, type Scene, startBed, startWeather, type Weather, weatherMood } from './ambience'
import { duck, type Music, startMusic } from './music'
import { chorus } from './night'
import { moodOf, skyOf } from './score'
import type { Settings } from './settings'
import { type Bus, buildBus, MASTER } from './synth'
import { type SoundName, type SoundOptions, voice } from './voices'

const GESTURES = ['pointerdown', 'keydown', 'touchend'] as const
const REPEAT_MS = 35
const HIDE_MS = 1000
const DUCKED: SoundName[] = ['coin', 'coins', 'levelup', 'grow', 'wrapup', 'season', 'water', 'look', 'shelter', 'buy']
// Sounds of the farm itself (the chime, the frog): they never duck the music, and they duck with it under a reward.
const AMBIENT: SoundName[] = ['chime', 'croak', 'hive', 'cluster', 'cluck']

// Nothing touches Web Audio until a gesture, a play or an unmute arrives while sound is on, so browsers that block
// autoplay never see a context created too early, and a muted player never gets one at all. Coming back to the tab
// only resumes a context that already exists.
export function createEngine(settings: Settings, make: () => AudioContext | null) {
  let ctx: AudioContext | null = null
  let bus: Bus | null = null
  let missing = false
  let wanted: { scene: Scene; phase: Phase } | null = null
  let weather: Weather = { condition: 'clear', wind_mph: 0, temperature_f: null }
  let playing = ''
  let playingWeather = ''
  let stopBed: (() => void) | null = null
  let stopWeather: (() => void) | null = null
  let music: Music | null = null
  let hiding = 0
  let foot = 1
  const last = new Map<SoundName, number>()
  const level = () => settings.get().volume * MASTER
  const musicLevel = () => (settings.get().musicMuted ? 0 : settings.get().music)

  const resume = (context: AudioContext) =>
    context.resume().catch((error: unknown) => console.warn('[audio] could not resume', error))
  const suspend = (context: AudioContext | null) =>
    context?.suspend().catch((error: unknown) => console.warn('[audio] could not suspend', error))
  let wasMuted = settings.get().muted

  function wake() {
    if (missing || settings.get().muted) return
    if (!ctx) {
      ctx = make()
      if (!ctx) {
        missing = true
        return
      }
      bus = buildBus(ctx)
      bus.master.gain.value = level()
      music = startMusic(ctx, bus.master, musicLevel())
      applyAmbience()
    }
    if (ctx.state !== 'running' && !document.hidden) void resume(ctx)
  }

  // The weather plays only under a bed, and restarts only when its condition or its gust strength (in 5 mph steps)
  // changes, so small wind updates never interrupt it.
  function applyAmbience() {
    if (!ctx || !bus) return
    const now = new Date()
    music?.set(wanted && moodOf(wanted.phase, now.getHours()), skyOf(weather.condition))
    const night = wanted && chorus(wanted.phase, now.getMonth() + 1, weather.temperature_f, dry(weather.condition))
    const key = wanted ? `${wanted.scene}:${wanted.phase}:${JSON.stringify(night)}` : ''
    if (key !== playing) {
      stopBed?.()
      stopBed = wanted && night && startBed(ctx, bus, wanted.scene, wanted.phase, () => weatherMood(weather.condition).birds, night)
      playing = key
    }
    const weatherKey = wanted ? `${weather.condition}:${Math.round(weather.wind_mph / 5)}` : ''
    if (weatherKey === playingWeather) return
    stopWeather?.()
    stopWeather = wanted && startWeather(ctx, bus, weather)
    playingWeather = weatherKey
    bus.trim.gain.setTargetAtTime(weatherMood(weather.condition).bed, ctx.currentTime, 0.6)
  }

  GESTURES.forEach((type) => window.addEventListener(type, wake, { capture: true, passive: true }))
  // The music fades out before the context is suspended, and back in once it resumes.
  document.addEventListener('visibilitychange', () => {
    window.clearTimeout(hiding)
    music?.show(!document.hidden)
    if (document.hidden) hiding = window.setTimeout(() => void suspend(ctx), HIDE_MS)
    else if (ctx && !settings.get().muted) void resume(ctx)
  })
  settings.subscribe(() => {
    const { muted } = settings.get()
    const unmuted = wasMuted && !muted
    wasMuted = muted
    if (ctx && bus) bus.master.gain.setTargetAtTime(muted ? 0 : level(), ctx.currentTime, 0.03)
    music?.level(musicLevel())
    if (unmuted) wake()
    else if (!muted && ctx && ctx.state !== 'running' && !document.hidden) void resume(ctx)
    else if (muted)
      window.setTimeout(() => {
        if (settings.get().muted) void suspend(ctx)
      }, 200)
  })

  return {
    play(name: SoundName, options: SoundOptions = {}) {
      if (settings.get().muted) return
      wake()
      if (!ctx || !bus || document.hidden) return
      const now = performance.now()
      if (now - (last.get(name) ?? -Infinity) < REPEAT_MS) return
      last.set(name, now)
      if (name === 'step') foot = -foot
      if (DUCKED.includes(name)) {
        music?.duck()
        duck(bus.ambient.gain, ctx.currentTime)
      }
      const dry = AMBIENT.includes(name) ? bus.ambient : bus.sfx
      voice(name, { ctx, at: ctx.currentTime + 0.005, dry, wet: bus.wet }, { ...options, foot })
    },
    setAmbience(scene: Scene | null, phase: Phase) {
      wanted = scene && { scene, phase }
      applyAmbience()
    },
    setWeather(next: Weather) {
      weather = next
      applyAmbience()
    },
  }
}
