import type { Condition } from '../api/types'
import type { Phase } from '../world/sun'

export type Mood = 'morning' | 'afternoon' | 'dusk' | 'night'
export type Sky = 'clear' | 'rain' | 'storm' | 'snow'

// A melody note: its beat in the bar, its pitch in scale steps above the chord's root, and its length in beats.
export type Note = [beat: number, step: number, beats: number]
export type Bar = { chord: number; melody: Note[]; bass: boolean }

export type Style = {
  tonic: number
  scale: number[]
  bpm: number
  stack: number[]
  progressions: number[][]
  phrases: Note[][]
  cadences: Note[][]
  melody: number
  bass: number
  release: number
  bright: number
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11]
const MINOR = [0, 2, 3, 5, 7, 8, 10]

const LILTING: Note[][] = [
  [[0, 4, 1], [1, 2, 0.5], [1.5, 4, 0.5], [2, 7, 1.5]],
  [[0, 7, 0.5], [0.5, 6, 0.5], [1, 4, 1], [2.5, 2, 1.5]],
  [[0.5, 2, 0.5], [1, 4, 0.5], [1.5, 5, 0.5], [2, 4, 2]],
  [[0, 4, 1.5], [1.5, 5, 0.5], [2, 4, 0.5], [2.5, 2, 0.5], [3, 0, 1]],
  [[0, 9, 1], [1, 7, 1], [2, 4, 2]],
  [[1, 2, 0.5], [1.5, 3, 0.5], [2, 4, 1], [3, 7, 1]],
]
const SPARSE: Note[][] = [
  [[0, 4, 3]],
  [[0, 7, 2], [2, 4, 2]],
  [[1, 2, 1], [2, 4, 2]],
  [[0, 2, 1.5], [1.5, 4, 2.5]],
  [[2, 7, 2]],
  [[0.5, 4, 1], [1.5, 2, 2.5]],
]
const RESOLVING: Note[][] = [
  [[0, 2, 1], [1, 1, 1], [2, 0, 2]],
  [[0, 4, 2], [2, 2, 2]],
  [[0, 0, 4]],
  [[0, 4, 1], [1, 2, 3]],
]

export const STYLES: Record<Mood, Style> = {
  morning: {
    tonic: 62,
    scale: MAJOR,
    bpm: 88,
    stack: [0, 2, 4],
    progressions: [[0, 4, 5, 3], [0, 3, 5, 4], [3, 0, 4, 5], [0, 2, 3, 4], [5, 3, 0, 4], [3, 4, 2, 5]],
    phrases: [...LILTING, ...SPARSE.slice(0, 3)],
    cadences: RESOLVING,
    melody: 0.85,
    bass: 0.5,
    release: 1.4,
    bright: 1,
  },
  afternoon: {
    tonic: 65,
    scale: MAJOR,
    bpm: 74,
    stack: [0, 2, 4, 8],
    progressions: [[0, 5, 3, 4], [3, 4, 2, 5], [0, 3, 1, 4], [5, 1, 4, 0], [0, 2, 5, 3], [3, 0, 1, 4]],
    phrases: [...LILTING.slice(2), ...SPARSE],
    cadences: RESOLVING,
    melody: 0.7,
    bass: 0.55,
    release: 1.8,
    bright: 0.8,
  },
  dusk: {
    tonic: 63,
    scale: MAJOR,
    bpm: 64,
    stack: [0, 2, 4, 6],
    progressions: [[0, 3, 2, 5], [3, 2, 1, 0], [5, 1, 4, 0], [0, 5, 1, 4], [1, 4, 0, 5], [3, 4, 2, 5]],
    phrases: [...SPARSE, LILTING[4]],
    cadences: RESOLVING.slice(1),
    melody: 0.5,
    bass: 0.6,
    release: 2.6,
    bright: 0.6,
  },
  night: {
    tonic: 57,
    scale: MINOR,
    bpm: 54,
    stack: [0, 4, 6, 8],
    progressions: [[0, 5, 2, 6], [0, 3, 5, 0], [5, 6, 0, 0], [0, 6, 5, 6], [3, 5, 0, 4], [0, 2, 5, 3]],
    phrases: [SPARSE[0], SPARSE[1], SPARSE[4], SPARSE[5]],
    cadences: [RESOLVING[2], [[0, 4, 4]]],
    melody: 0.35,
    bass: 0.45,
    release: 3.6,
    bright: 0.4,
  },
}

// How the sky changes the hour's music: how often the melody plays, how often a low note sounds, the melody's octave
// and how much of its brightness is left.
export const SKIES: Record<Sky, { melody: number; bass: number; lift: number; bright: number }> = {
  clear: { melody: 1, bass: 1, lift: 0, bright: 1 },
  rain: { melody: 0.45, bass: 1, lift: 0, bright: 0.45 },
  storm: { melody: 0, bass: 1.6, lift: 0, bright: 0.35 },
  snow: { melody: 0.5, bass: 0.3, lift: 12, bright: 0.8 },
}

const SKY_OF: Record<Condition, Sky> = {
  clear: 'clear',
  partly_cloudy: 'clear',
  cloudy: 'clear',
  fog: 'clear',
  drizzle: 'rain',
  rain: 'rain',
  heavy_rain: 'rain',
  snow: 'snow',
  storm: 'storm',
  unknown: 'clear',
}

export const skyOf = (condition: Condition) => SKY_OF[condition]

export const moodOf = (phase: Phase, hour: number): Mood =>
  phase === 'day' ? (hour < 12 ? 'morning' : 'afternoon') : phase

export const barSeconds = (style: Style) => 240 / style.bpm

export function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// MIDI note of a scale degree counted from the tonic, any number of octaves up or down.
export function pitch(style: Style, degree: number) {
  const octave = Math.floor(degree / 7)
  return style.tonic + 12 * octave + style.scale[degree - 7 * octave]
}

// The chord's notes folded into the octave around `centre`, so each chord sits where the last one did.
export const voicing = (style: Style, chord: number, centre: number) =>
  style.stack.map((step) => {
    const note = pitch(style, chord + step)
    return note + 12 * Math.round((centre - note) / 12)
  })

// Four-bar phrases from the mood's hand-written banks: a progression, a melody fragment per bar (the last one
// resolving), and an occasional low note. A phrase never repeats the one before it.
export function composer(style: Style, sky: Sky, random: () => number) {
  const { melody, bass } = SKIES[sky]
  const pick = <T>(items: T[], not?: T) => {
    const choices = items.length > 1 ? items.filter((item) => item !== not) : items
    return choices[Math.floor(random() * choices.length)]
  }
  let last = ''
  let progression: number[] | undefined
  return function phrase(): Bar[] {
    for (;;) {
      progression = pick(style.progressions, progression)
      let fragment: Note[] | undefined
      const bars = progression.map((chord, i) => {
        fragment = pick(i === 3 ? style.cadences : style.phrases, fragment)
        return { chord, melody: random() < style.melody * melody ? fragment : [], bass: random() < style.bass * bass }
      })
      const key = JSON.stringify(bars)
      if (key === last) continue
      last = key
      return bars
    }
  }
}
