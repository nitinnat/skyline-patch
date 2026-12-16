import type { Season } from '../world/season'
import { bell, noise, range, tone, type Voice } from './synth'

export type SoundOptions = { surface?: 'grass' | 'path'; bell?: boolean; gain?: number; pan?: number; season?: Season }

type Recipe = (v: Voice, options: SoundOptions & { foot: number }) => void

export const SOUNDS = [
  'tap',
  'open',
  'close',
  'toggle',
  'coin',
  'coins',
  'water',
  'look',
  'shelter',
  'pick',
  'drop',
  'deny',
  'plant',
  'remove',
  'buy',
  'place',
  'hammer',
  'step',
  'door',
  'levelup',
  'flutter',
  'hum',
  'mew',
  'grow',
  'wrapup',
  'chime',
  'croak',
  'season',
  'crackle',
  'rustle',
  'collected',
  'meet',
  'hive',
  'cluster',
  'cluck',
] as const

export type SoundName = (typeof SOUNDS)[number]

const C6 = 1046.5
const CHIME = [1174.7, 1318.5, 1480, 1760, 1975.5]
const TUBE: [number, number, number][] = [
  [1, 1, 2.8],
  [2.76, 0.32, 1.3],
  [5.4, 0.1, 0.5],
]
const E6 = 1318.5
// Each season's turn: a held chord under a short melody, then a bell. Spring rises, summer lingers, autumn falls and
// winter rings out sparse and high.
const PHRASES: Record<Season, { chord: number[]; melody: number[]; step: number; bell: number }> = {
  spring: { chord: [392, 587.33], melody: [783.99, 880, 987.77, 1174.66, 1318.51], step: 0.16, bell: 1567.98 },
  summer: { chord: [349.23, 523.25], melody: [880, 987.77, 1046.5, 1318.51], step: 0.26, bell: 1396.91 },
  autumn: { chord: [293.66, 440], melody: [880, 783.99, 698.46, 587.33], step: 0.24, bell: 1174.66 },
  winter: { chord: [329.63, 493.88], melody: [1318.51, 987.77, 1661.22], step: 0.42, bell: 1975.53 },
}

const recipes: Record<SoundName, Recipe> = {
  crackle: (v, { gain = 1, pan = 0 }) => {
    let delay = 0
    for (let pops = 3 + Math.floor(Math.random() * 4); pops > 0; pops--) {
      const peak = 0.07 * gain * range(0.4, 1)
      noise(v, { delay, filter: 'bandpass', freq: range(1800, 4200), q: 2.5, peak, attack: 0.001, decay: range(0.008, 0.03), pan })
      delay += range(0.03, 0.22)
    }
    noise(v, { filter: 'lowpass', freq: 380, peak: 0.03 * gain, attack: 0.15, hold: 0.3, decay: 0.5, pan })
  },
  rustle: (v, { gain = 1, pan = 0 }) => {
    for (let i = 0; i < 5; i++)
      noise(v, {
        delay: i * 0.06 + range(0, 0.03),
        filter: 'bandpass',
        freq: range(2400, 4800),
        q: 1.2,
        peak: 0.06 * gain * (1 - i * 0.12),
        attack: 0.01,
        decay: range(0.06, 0.14),
        pan: pan + range(-0.2, 0.2),
      })
  },
  collected: (v) => {
    ;[1318.5, 1568, 2093].forEach((freq, i) => bell(v, freq, i * 0.11, 0.07, 0.9, 0.45))
  },
  tap: (v) => {
    tone(v, { type: 'triangle', freq: 1250, to: 820, glide: 0.03, peak: 0.12, attack: 0.002, decay: 0.07, wet: 0.05 })
    noise(v, { filter: 'bandpass', freq: 3200, q: 1.2, peak: 0.03, attack: 0.001, decay: 0.012 })
  },
  open: (v) => {
    noise(v, {
      filter: 'bandpass',
      freq: 380,
      to: 1900,
      glide: 0.26,
      q: 0.9,
      peak: 0.34,
      attack: 0.09,
      decay: 0.2,
      wet: 0.2,
    })
    tone(v, { freq: 523, to: 784, glide: 0.18, peak: 0.04, attack: 0.04, decay: 0.2, wet: 0.3 })
  },
  close: (v) => {
    noise(v, {
      filter: 'bandpass',
      freq: 1700,
      to: 340,
      glide: 0.22,
      q: 0.9,
      peak: 0.3,
      attack: 0.04,
      decay: 0.2,
      wet: 0.15,
    })
    tone(v, { freq: 659, to: 440, glide: 0.16, peak: 0.035, attack: 0.03, decay: 0.18, wet: 0.25 })
  },
  toggle: (v) => {
    tone(v, { freq: 740, to: 1100, glide: 0.035, peak: 0.14, attack: 0.003, decay: 0.09, wet: 0.08 })
    tone(v, { delay: 0.045, freq: 1100, peak: 0.07, attack: 0.003, decay: 0.08, wet: 0.1 })
  },
  coin: (v) => {
    bell(v, 987.8, 0, 0.2, 0.3)
    bell(v, E6, 0.075, 0.2, 0.55)
  },
  coins: (v) => {
    ;[C6, 1174.7, E6, 1568, 1760, 2093].forEach((freq, i) =>
      bell(v, freq, i * 0.06 + range(0, 0.015), 0.12, i === 5 ? 0.6 : 0.28),
    )
  },
  water: (v) => {
    noise(v, {
      filter: 'bandpass',
      freq: 1100,
      to: 800,
      glide: 0.6,
      q: 1.4,
      peak: 0.44,
      attack: 0.08,
      hold: 0.25,
      decay: 0.3,
      wet: 0.2,
    })
    noise(v, { filter: 'lowpass', freq: 500, peak: 0.28, attack: 0.06, hold: 0.2, decay: 0.25 })
    for (let i = 0; i < 9; i++) {
      const freq = range(500, 1200)
      tone(v, {
        delay: range(0.03, 0.5),
        freq,
        to: freq * 2.2,
        glide: 0.04,
        peak: range(0.1, 0.2),
        attack: 0.003,
        decay: 0.05,
        wet: 0.3,
      })
    }
  },
  look: (v) => {
    tone(v, { freq: 659.3, peak: 0.13, attack: 0.02, decay: 0.45, wet: 0.35, fm: { ratio: 3, index: 0.25 } })
    tone(v, { delay: 0.12, freq: 880, peak: 0.1, attack: 0.02, decay: 0.6, wet: 0.35, fm: { ratio: 3, index: 0.2 } })
  },
  shelter: (v) => {
    for (const [ratio, peak, decay] of [
      [1, 0.12, 0.35],
      [2.32, 0.06, 0.22],
      [4.25, 0.035, 0.12],
    ])
      tone(v, { freq: 1700 * ratio, peak, attack: 0.001, decay, wet: 0.35 })
    noise(v, { filter: 'lowpass', freq: 350, peak: 0.2, attack: 0.004, decay: 0.06 })
  },
  pick: (v) => {
    tone(v, { type: 'triangle', freq: 220, to: 330, glide: 0.07, peak: 0.22, attack: 0.004, decay: 0.12, wet: 0.08 })
    noise(v, { filter: 'bandpass', freq: 900, to: 1600, q: 1.5, peak: 0.12, attack: 0.01, decay: 0.08 })
  },
  drop: (v) => {
    tone(v, { freq: 160, to: 70, glide: 0.09, peak: 0.28, attack: 0.003, decay: 0.16, wet: 0.08 })
    noise(v, { filter: 'lowpass', freq: 600, q: 0.8, peak: 0.18, attack: 0.002, decay: 0.06 })
    tone(v, { delay: 0.004, freq: 940, peak: 0.035, attack: 0.002, decay: 0.12, wet: 0.2 })
  },
  deny: (v) => {
    for (const [delay, freq] of [
      [0, 196],
      [0.09, 147],
    ])
      tone(v, {
        type: 'triangle',
        delay,
        freq,
        to: freq * 0.9,
        glide: 0.08,
        peak: 0.21,
        attack: 0.006,
        decay: 0.1,
        filter: { type: 'lowpass', freq: 700, q: 0.7 },
      })
  },
  plant: (v) => {
    for (let i = 0; i < 5; i++)
      noise(v, {
        delay: i * 0.035 + range(0, 0.02),
        filter: 'bandpass',
        freq: range(2500, 4500),
        q: 1.2,
        peak: range(0.06, 0.11),
        decay: 0.05,
      })
    for (const delay of [0.22, 0.34]) {
      noise(v, { delay, filter: 'lowpass', freq: 320, q: 1, peak: 0.35, attack: 0.003, decay: 0.07 })
      tone(v, { delay, freq: 110, to: 70, glide: 0.06, peak: 0.2, attack: 0.003, decay: 0.08 })
    }
  },
  remove: (v) => {
    tone(v, { freq: 784, to: 392, glide: 0.38, peak: 0.14, attack: 0.02, decay: 0.42, wet: 0.25 })
    tone(v, { freq: 1176, to: 588, glide: 0.38, peak: 0.03, attack: 0.02, decay: 0.3 })
  },
  buy: (v) => {
    noise(v, { filter: 'highpass', freq: 3500, peak: 0.1, attack: 0.002, decay: 0.07 })
    tone(v, {
      delay: 0.01,
      freq: 2093,
      peak: 0.16,
      attack: 0.002,
      decay: 0.6,
      wet: 0.3,
      fm: { ratio: 3.01, index: 0.5 },
    })
    ;[1568, 2093, 2637, 3136].forEach((freq, i) => bell(v, freq, 0.08 + i * 0.045, 0.06, 0.25))
  },
  place: (v) => {
    tone(v, { freq: 130, to: 75, glide: 0.08, peak: 0.28, attack: 0.003, decay: 0.12 })
    noise(v, { filter: 'lowpass', freq: 900, peak: 0.18, attack: 0.002, decay: 0.05 })
    tone(v, { delay: 0.1, freq: 150, to: 90, glide: 0.05, peak: 0.12, attack: 0.003, decay: 0.08 })
    noise(v, { delay: 0.1, filter: 'bandpass', freq: 2200, q: 1, peak: 0.04, decay: 0.06 })
  },
  hammer: (v) => {
    for (const delay of [0, 0.26, 0.5]) {
      tone(v, { delay, freq: 520, to: 300, glide: 0.04, peak: 0.16, attack: 0.002, decay: 0.07 })
      noise(v, { delay, filter: 'bandpass', freq: 1800, q: 2, peak: 0.12, attack: 0.001, decay: 0.04 })
      tone(v, { delay: delay + 0.01, freq: 140, to: 90, glide: 0.05, peak: 0.1, attack: 0.003, decay: 0.08 })
    }
  },
  step: (v, { surface, foot }) => {
    const pan = foot * 0.12
    if (surface === 'path') {
      noise(v, { filter: 'lowpass', freq: 1100 + foot * 60, q: 0.9, peak: 0.12, attack: 0.003, decay: 0.045, pan })
      noise(v, { filter: 'bandpass', freq: 3200, q: 1.5, peak: 0.03, attack: 0.001, decay: 0.018, pan })
      noise(v, { delay: 0.014, filter: 'bandpass', freq: 4300, q: 1.5, peak: 0.02, attack: 0.001, decay: 0.015, pan })
    } else {
      noise(v, { filter: 'lowpass', freq: 480 + foot * 30, q: 0.7, peak: 0.13, attack: 0.007, decay: 0.07, pan })
      noise(v, { filter: 'bandpass', freq: 2200, q: 0.6, peak: 0.014, attack: 0.012, decay: 0.05, pan })
    }
  },
  door: (v, options) => {
    tone(v, { freq: 1700, peak: 0.08, attack: 0.001, decay: 0.03 })
    noise(v, { filter: 'highpass', freq: 2500, peak: 0.07, attack: 0.001, decay: 0.015 })
    tone(v, { delay: 0.05, freq: 1200, peak: 0.05, attack: 0.001, decay: 0.03 })
    tone(v, {
      delay: 0.08,
      type: 'sawtooth',
      freq: 110,
      to: 92,
      glide: 0.35,
      peak: 0.1,
      attack: 0.08,
      hold: 0.12,
      decay: 0.18,
      wet: 0.15,
      vibrato: { rate: 7, depth: 9 },
      filter: { type: 'bandpass', freq: 1100, q: 5 },
    })
    if (options.bell) [2637, 3520].forEach((freq, i) => bell(v, freq, 0.12 + i * 0.09, 0.07, 0.5))
  },
  levelup: (v) => {
    ;[523.25, 659.25, 783.99].forEach((freq, i) =>
      tone(v, { delay: i * 0.09, type: 'triangle', freq, peak: 0.14, attack: 0.006, decay: 0.18, wet: 0.2 }),
    )
    tone(v, {
      delay: 0.27,
      type: 'triangle',
      freq: 1046.5,
      peak: 0.16,
      attack: 0.01,
      hold: 0.2,
      decay: 0.45,
      wet: 0.3,
      vibrato: { rate: 5.5, depth: 6 },
    })
    bell(v, 2093, 0.27, 0.05, 0.5)
  },
  flutter: (v) => {
    for (let i = 0; i < 6; i++)
      noise(v, {
        delay: i * 0.045 + range(0, 0.012),
        filter: 'bandpass',
        freq: range(900, 1500) - i * 60,
        q: 0.8,
        peak: 0.07 * (1 - i * 0.12),
        attack: 0.006,
        decay: 0.035,
        pan: range(-0.3, 0.3),
      })
  },
  hum: (v) => {
    tone(v, {
      type: 'sawtooth',
      freq: 218,
      to: 232,
      glide: 0.9,
      peak: 0.022,
      attack: 0.25,
      hold: 0.5,
      decay: 0.45,
      vibrato: { rate: 11, depth: 7 },
      filter: { type: 'lowpass', freq: 900, q: 0.7 },
    })
  },
  mew: (v) => {
    tone(v, {
      type: 'triangle',
      freq: 520,
      to: 760,
      glide: 0.12,
      peak: 0.035,
      attack: 0.03,
      hold: 0.06,
      decay: 0.16,
      vibrato: { rate: 26, depth: 30 },
      filter: { type: 'lowpass', freq: 1600, q: 0.8 },
      wet: 0.15,
    })
    tone(v, { delay: 0.17, type: 'triangle', freq: 700, to: 600, glide: 0.12, peak: 0.02, attack: 0.02, decay: 0.14, filter: { type: 'lowpass', freq: 1400, q: 0.7 }, wet: 0.15 })
  },
  grow: (v) => {
    noise(v, { filter: 'bandpass', freq: 900, to: 3600, glide: 0.5, q: 1.1, peak: 0.12, attack: 0.12, decay: 0.4, wet: 0.25 })
    ;[783.99, 880, 1046.5, 1174.7, 1568].forEach((freq, i) =>
      tone(v, { delay: 0.08 + i * 0.075, type: 'triangle', freq, peak: 0.1, attack: 0.008, decay: 0.22, wet: 0.3 }),
    )
    bell(v, 2349.3, 0.47, 0.06, 0.7)
  },
  wrapup: (v) => {
    tone(v, { type: 'sine', freq: 261.63, peak: 0.09, attack: 0.25, hold: 0.5, decay: 1.2, wet: 0.4 })
    tone(v, { type: 'sine', freq: 392, peak: 0.06, attack: 0.3, hold: 0.4, decay: 1.1, wet: 0.4 })
    ;[659.25, 587.33, 523.25].forEach((freq, i) =>
      tone(v, { delay: 0.1 + i * 0.16, type: 'triangle', freq, peak: 0.11, attack: 0.012, decay: 0.42, wet: 0.35 }),
    )
    bell(v, 1568, 0.56, 0.05, 0.9, 0.45)
  },
  season: (v, { season = 'spring' }) => {
    const { chord, melody, step, bell: last } = PHRASES[season]
    const length = melody.length * step
    chord.forEach((freq, i) =>
      tone(v, { type: 'sine', freq, peak: 0.07 - i * 0.02, attack: 0.4, hold: length, decay: 1.6, wet: 0.45 }),
    )
    melody.forEach((freq, i) =>
      tone(v, { delay: 0.2 + i * step, type: 'triangle', freq, peak: 0.1, attack: 0.012, decay: step * 2.4, wet: 0.4 }),
    )
    bell(v, last, 0.2 + length, 0.06, 1.4, 0.5)
  },
  chime: (v, { gain = 1, pan = 0 }) => {
    let delay = 0
    for (let strikes = 1 + Math.floor(Math.random() * 3); strikes > 0; strikes--) {
      const freq = CHIME[Math.floor(Math.random() * CHIME.length)]
      const peak = 0.08 * gain * range(0.6, 1)
      for (const [ratio, share, decay] of TUBE)
        tone(v, { freq: freq * ratio, delay, peak: peak * share, attack: 0.003, decay, wet: 0.45, pan })
      delay += range(0.12, 0.32)
    }
  },
  croak: (v, { gain = 1, pan = 0 }) => {
    for (const [start, pulses] of [
      [0, 4],
      [0.24, 6],
    ])
      for (let i = 0; i < pulses; i++)
        tone(v, {
          type: 'sawtooth',
          delay: start + i * 0.028,
          freq: 150,
          to: 118,
          glide: 0.03,
          peak: 0.14 * gain,
          attack: 0.004,
          decay: 0.03,
          pan,
          wet: 0.2,
          filter: { type: 'bandpass', freq: 520, q: 3 },
        })
  },
  hive: (v, { gain = 1, pan = 0 }) => {
    for (const [freq, share] of [
      [232, 1],
      [247, 0.7],
      [262, 0.5],
    ])
      tone(v, {
        type: 'sawtooth',
        freq: freq * range(0.98, 1.02),
        peak: 0.018 * share * gain,
        attack: 0.5,
        hold: 0.8,
        decay: 0.9,
        vibrato: { rate: range(9, 13), depth: 6 },
        filter: { type: 'lowpass', freq: 1100, q: 0.7 },
        pan,
      })
  },
  cluster: (v, { gain = 1, pan = 0 }) => {
    tone(v, {
      type: 'sawtooth',
      freq: 148,
      peak: 0.02 * gain,
      attack: 1.2,
      hold: 1.6,
      decay: 1.4,
      vibrato: { rate: 4, depth: 2 },
      filter: { type: 'lowpass', freq: 420, q: 0.6 },
      pan,
    })
  },
  cluck: (v, { gain = 1, pan = 0 }) => {
    let delay = 0
    for (let notes = 2 + Math.floor(Math.random() * 3); notes > 0; notes--) {
      tone(v, {
        type: 'square',
        delay,
        freq: range(420, 520),
        to: range(330, 380),
        glide: 0.06,
        peak: 0.05 * gain,
        attack: 0.005,
        decay: 0.07,
        filter: { type: 'bandpass', freq: 900, q: 2.2 },
        pan,
        wet: 0.15,
      })
      delay += range(0.12, 0.2)
    }
  },
  meet: (v) => {
    ;[1318.5, 1975.5].forEach((freq, i) =>
      tone(v, { delay: i * 0.14, type: 'sine', freq, peak: 0.06, attack: 0.012, decay: 0.7, wet: 0.45 }),
    )
    bell(v, 2637, 0.3, 0.025, 0.9, 0.5)
  },
}

const SPREAD: Partial<Record<SoundName, number>> = {
  deny: 0.2,
  step: 1.2,
  drop: 0.8,
  place: 0.8,
  chime: 0.1,
  croak: 2,
  crackle: 1.5,
  rustle: 1.5,
  cluck: 1.5,
}

export function voice(name: SoundName, v: Omit<Voice, 'pitch'>, options: SoundOptions & { foot: number }) {
  const cents = (Math.random() * 2 - 1) * 45 * (SPREAD[name] ?? 1)
  recipes[name]({ ...v, pitch: 2 ** (cents / 1200) }, options)
}
