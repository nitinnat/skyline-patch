import type { Condition } from '../api/types'
import type { Phase } from '../world/sun'
import type { Chorus, Owl } from './night'
import { type Bus, noise, noiseBuffer, range, tone, type Voice } from './synth'

export type Scene = 'garden' | 'farm'
export type Weather = { condition: Condition; wind_mph: number; temperature_f: number | null }

const BEDS: Record<Phase, { wind: number; birds: number }> = {
  day: { wind: 0.25, birds: 1 },
  dusk: { wind: 0.25, birds: 0.25 },
  night: { wind: 0.24, birds: 0 },
}

// rain 0..1, how much of the day, dusk or night bed stays under it (rain drowns crickets and wind), how strongly the
// wind gusts, how often birds still sing, distant thunder, the snow hush.
type Mood = { rain: number; bed: number; gusts: number; birds: number; thunder?: true; hush?: true }
const WEATHER: Record<Condition, Mood> = {
  clear: { rain: 0, bed: 1, gusts: 1, birds: 1 },
  partly_cloudy: { rain: 0, bed: 1, gusts: 1, birds: 1 },
  cloudy: { rain: 0, bed: 1, gusts: 1, birds: 0.7 },
  fog: { rain: 0, bed: 0.5, gusts: 0.5, birds: 0.4 },
  drizzle: { rain: 0.35, bed: 0.9, gusts: 0.8, birds: 0.4 },
  rain: { rain: 0.65, bed: 0.7, gusts: 1, birds: 0.1 },
  heavy_rain: { rain: 1, bed: 0.35, gusts: 1, birds: 0 },
  snow: { rain: 0, bed: 0.35, gusts: 0.35, birds: 0, hush: true },
  storm: { rain: 0.85, bed: 0.35, gusts: 0.7, birds: 0, thunder: true },
  unknown: { rain: 0, bed: 1, gusts: 1, birds: 1 },
}

export const weatherMood = (condition: Condition) => WEATHER[condition]
export const dry = (condition: Condition) => !WEATHER[condition].rain && !WEATHER[condition].hush

const FADE_IN = 2.5
const FADE_OUT = 1.5
const WEATHER_IN = 2
const WEATHER_OUT = 3

const brownBuffers = new WeakMap<BaseAudioContext, AudioBuffer>()

function brown(ctx: BaseAudioContext) {
  let buffer = brownBuffers.get(ctx)
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < data.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02
      data[i] = last * 3.5
    }
    brownBuffers.set(ctx, buffer)
  }
  return buffer
}

type Filter = [BiquadFilterType, number, number]

function loop(ctx: BaseAudioContext, buffer: AudioBuffer, filters: Filter[], level: number) {
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  const amp = ctx.createGain()
  amp.gain.value = level
  const chain = filters.map(([type, freq, q]) => {
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = freq
    filter.Q.value = q
    return filter
  })
  let tail: AudioNode = source
  for (const filter of chain) tail = tail.connect(filter)
  tail.connect(amp)
  return { source, amp, filters: chain }
}

function lfo(ctx: BaseAudioContext, rate: number, depth: number, target: AudioParam) {
  const osc = ctx.createOscillator()
  osc.frequency.value = rate
  const gain = ctx.createGain()
  gain.gain.value = depth
  osc.connect(gain).connect(target)
  return osc
}

const run = (sources: AudioScheduledSourceNode[]) => {
  sources.forEach((node) => (node instanceof AudioBufferSourceNode ? node.start(0, Math.random() * 3) : node.start()))
  return () => sources.forEach((node) => node.stop())
}

function wind(ctx: BaseAudioContext, out: AudioNode, level: number) {
  const { source, amp, filters } = loop(ctx, brown(ctx), [['lowpass', 450, 0.6]], level)
  amp.connect(out)
  return run([source, lfo(ctx, 0.05, 220, filters[0].frequency), lfo(ctx, 0.11, level * 0.5, amp.gain)])
}

function repeat(ctx: BaseAudioContext, gap: () => number, act: () => void) {
  let timer = 0
  const next = () => {
    timer = window.setTimeout(() => {
      if (ctx.state === 'running') act()
      next()
    }, gap() * 1000)
  }
  next()
  return () => window.clearTimeout(timer)
}

function chirp(v: Voice, from: number, to: number, length: number, peak: number, pan: number, trill = 0) {
  tone(v, {
    freq: from,
    to,
    glide: length,
    peak,
    attack: 0.01,
    decay: length,
    pan,
    wet: 0.5,
    vibrato: trill ? { rate: trill, depth: from * 0.04 } : undefined,
  })
}

function birdCall(v: Voice) {
  const pan = range(-0.7, 0.7)
  const f = range(2600, 4200)
  const peak = 0.2
  const kind = Math.floor(Math.random() * 3)
  if (kind === 0) {
    chirp(v, f * 1.15, f * 0.95, 0.08, peak, pan)
    chirp({ ...v, at: v.at + 0.2 }, f * 0.9, f * 0.7, 0.14, peak * 0.8, pan)
  } else if (kind === 1) {
    const count = 4 + Math.floor(Math.random() * 4)
    for (let i = 0; i < count; i++) chirp({ ...v, at: v.at + i * 0.05 }, f, f * 1.3, 0.03, peak * 0.7, pan)
  } else chirp(v, f * 0.8, f * 1.25, 0.12, peak, pan, range(25, 40))
}

// Snowy tree crickets chirp eight pulses at about 3 kHz (https://songsofinsects.com/crickets/snowy-tree-cricket), all
// at the one rate the temperature sets.
function snowyTreeCrickets(ctx: BaseAudioContext, out: AudioNode, voices: number, perMinute: number) {
  const singers = Array.from({ length: voices }, () => {
    const osc = ctx.createOscillator()
    osc.frequency.value = range(2900, 3100)
    const gate = ctx.createGain()
    gate.gain.value = 0
    const panner = ctx.createStereoPanner()
    panner.pan.value = range(-0.8, 0.8)
    osc.connect(gate).connect(panner).connect(out)
    osc.start()
    return { osc, gate, lag: range(0, 0.03), level: range(0.02, 0.035) }
  })
  const stop = repeat(
    ctx,
    () => 60 / perMinute,
    () => {
      for (const { gate, lag, level } of singers)
        for (let i = 0; i < 8; i++) {
          const start = ctx.currentTime + 0.02 + lag + i * 0.016
          gate.gain.setValueAtTime(0, start)
          gate.gain.linearRampToValueAtTime(level, start + 0.004)
          gate.gain.linearRampToValueAtTime(0, start + 0.012)
        }
    },
  )
  return () => {
    stop()
    singers.forEach(({ osc }) => osc.stop())
  }
}

// The common true katydid's raspy "ka-ty-did", peaking near 3 to 4 kHz (https://orthsoc.org/sina/141a.htm).
function katydid(ctx: BaseAudioContext, out: AudioNode, wet: AudioNode) {
  const pan = range(-0.9, 0.9)
  const freq = range(3000, 4000)
  return repeat(
    ctx,
    () => range(1.1, 2),
    () => {
      const at = ctx.currentTime + 0.02
      const rasps = 2 + Math.floor(Math.random() * 2)
      for (let i = 0; i < rasps; i++)
        noise(
          { ctx, at: at + i * 0.13, pitch: 1, dry: out, wet },
          { filter: 'bandpass', freq, q: 6, peak: 0.09, attack: 0.008, hold: 0.04, decay: 0.03, pan, wet: 0.2 },
        )
    },
  )
}

// A great horned owl's low hoots, the second and third shorter (https://www.audubon.org/field-guide/bird/great-horned-owl);
// an eastern screech-owl's tremulous, descending wail or soft trill (https://www.audubon.org/field-guide/bird/eastern-screech-owl).
function owlCall(v: Voice, owl: Owl) {
  const pan = range(-0.6, 0.6)
  if (owl === 'great_horned_owl') {
    let at = v.at
    for (const length of [0.4, 0.15, 0.15, 0.4, 0.4]) {
      tone({ ...v, at }, { freq: 330, to: 300, peak: 0.07, attack: 0.06, decay: length, pan, wet: 0.7, filter: { type: 'lowpass', freq: 700, q: 0.5 } })
      at += length + 0.12
    }
  } else if (Math.random() < 0.5)
    tone(v, { freq: 900, to: 560, glide: 1.4, peak: 0.05, attack: 0.1, decay: 1.4, pan, wet: 0.6, vibrato: { rate: 11, depth: 40 } })
  else tone(v, { freq: 680, peak: 0.04, attack: 0.15, hold: 1.2, decay: 0.6, pan, wet: 0.6, vibrato: { rate: 14, depth: 25 } })
}

function rain(ctx: BaseAudioContext, out: AudioNode, wet: AudioNode, amount: number) {
  const hiss = loop(ctx, noiseBuffer(ctx), [['highpass', 1200, 0.5], ['lowpass', 6500, 0.5]], 0.42 * amount)
  const body = loop(ctx, brown(ctx), [['bandpass', 420, 0.6]], 0.5 * amount * amount)
  hiss.amp.connect(out)
  body.amp.connect(out)
  const stopLoops = run([hiss.source, body.source, lfo(ctx, 0.17, 0.05 * amount, hiss.amp.gain)])
  const stopDrops = repeat(
    ctx,
    () => 0.1,
    () => {
      const v: Voice = { ctx, at: ctx.currentTime + 0.02, pitch: 1, dry: out, wet }
      for (let i = Math.round(amount * range(2, 6)); i > 0; i--)
        noise(
          { ...v, at: v.at + range(0, 0.1) },
          {
            filter: 'bandpass',
            freq: range(2200, 5200),
            q: 3,
            peak: range(0.08, 0.2),
            attack: 0.001,
            decay: range(0.01, 0.03),
            pan: range(-0.8, 0.8),
          },
        )
      if (amount > 0.8 && Math.random() < 0.6)
        noise(
          { ...v, at: v.at + range(0, 0.1) },
          {
            filter: 'bandpass',
            freq: range(800, 1400),
            q: 2,
            peak: range(0.1, 0.2),
            attack: 0.002,
            decay: 0.04,
            pan: range(-0.6, 0.6),
            wet: 0.3,
          },
        )
    },
  )
  return () => {
    stopDrops()
    stopLoops()
  }
}

function gusts(ctx: BaseAudioContext, out: AudioNode, strength: number) {
  const base = 0.25 * strength
  const { source, amp, filters } = loop(ctx, noiseBuffer(ctx), [['bandpass', 450, 0.7]], base)
  amp.connect(out)
  const [filter] = filters
  const stopLoop = run([source])
  const stopGusts = repeat(
    ctx,
    () => range(5, 12) / (0.5 + strength),
    () => {
      const at = ctx.currentTime
      const rise = range(1, 2)
      amp.gain.setTargetAtTime(strength * range(1, 1.5), at, rise / 3)
      amp.gain.setTargetAtTime(base, at + rise, range(2, 3.5) / 3)
      filter.frequency.setTargetAtTime(450 + 700 * strength, at, rise / 3)
      filter.frequency.setTargetAtTime(450, at + rise, 1)
    },
  )
  return () => {
    stopGusts()
    stopLoop()
  }
}

function thunder(ctx: BaseAudioContext, out: AudioNode) {
  let waited = false
  return repeat(
    ctx,
    () => {
      const gap = waited ? range(20, 45) : range(4, 10)
      waited = true
      return gap
    },
    () => {
      const { source, amp } = loop(ctx, brown(ctx), [['lowpass', range(110, 170), 0.7]], 0)
      amp.connect(out)
      const at = ctx.currentTime + 0.05
      amp.gain.setValueAtTime(0, at)
      let t = at
      for (const peak of [1.8, 1, 1.45, 0.55]) {
        t += range(0.3, 0.9)
        amp.gain.linearRampToValueAtTime(peak * range(0.6, 1), t)
      }
      amp.gain.linearRampToValueAtTime(0, t + range(1.5, 2.5))
      source.start(at, Math.random() * 3)
      source.stop(t + 2.6)
    },
  )
}

function hush(ctx: BaseAudioContext, out: AudioNode) {
  const { source, amp } = loop(ctx, noiseBuffer(ctx), [['lowpass', 900, 0.5]], 0.12)
  amp.connect(out)
  return run([source, lfo(ctx, 0.07, 0.04, amp.gain)])
}

function fader(ctx: BaseAudioContext, out: AudioNode, fadeIn: number, fadeOut: number, stops: (() => void)[]) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, ctx.currentTime)
  gain.gain.linearRampToValueAtTime(1, ctx.currentTime + fadeIn)
  gain.connect(out)
  return {
    gain,
    stop() {
      gain.gain.cancelScheduledValues(ctx.currentTime)
      gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime)
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + fadeOut)
      window.setTimeout(() => stops.forEach((stop) => stop()), fadeOut * 1000 + 100)
    },
  }
}

export function startBed(
  ctx: BaseAudioContext,
  bus: Bus,
  scene: Scene,
  phase: Phase,
  birdChance: () => number,
  { snowy, katydids, owls }: Chorus,
) {
  const bed = BEDS[phase]
  const open = scene === 'farm' ? 1 : 0.6
  const stops: (() => void)[] = []
  const { gain, stop } = fader(ctx, bus.trim, FADE_IN, FADE_OUT, stops)
  stops.push(wind(ctx, gain, bed.wind * (scene === 'farm' ? 1 : 0.8)))
  if (bed.birds) {
    const voice = (): Voice => ({ ctx, at: ctx.currentTime + 0.02, pitch: 1, dry: gain, wet: bus.wet })
    const gap = () => range(1.5, 6.5) / (bed.birds * open)
    stops.push(
      repeat(ctx, gap, () => {
        if (Math.random() < birdChance()) birdCall(voice())
      }),
    )
  }
  const voices = Math.round(3 * open)
  if (snowy) stops.push(snowyTreeCrickets(ctx, gain, voices, snowy))
  if (katydids) for (let i = 0; i < voices - 1; i++) stops.push(katydid(ctx, gain, bus.wet))
  for (const { key, often } of owls)
    stops.push(repeat(ctx, () => range(25, 70) / often, () => owlCall({ ctx, at: ctx.currentTime + 0.02, pitch: 1, dry: gain, wet: bus.wet }, key)))
  return stop
}

export function startWeather(ctx: BaseAudioContext, bus: Bus, { condition, wind_mph }: Weather) {
  const mood = WEATHER[condition]
  const stops: (() => void)[] = []
  const { gain, stop } = fader(ctx, bus.bed, WEATHER_IN, WEATHER_OUT, stops)
  const strength = Math.min(1, Math.max(0, (wind_mph - 5) / 25)) * mood.gusts
  if (mood.rain) stops.push(rain(ctx, gain, bus.wet, mood.rain))
  if (strength > 0) stops.push(gusts(ctx, gain, strength))
  if (mood.thunder) stops.push(thunder(ctx, gain))
  if (mood.hush) stops.push(hush(ctx, gain))
  return stop
}
