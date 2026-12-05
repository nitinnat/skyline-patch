import { type Bar, barSeconds, composer, type Mood, pitch, SKIES, type Sky, STYLES, type Style, voicing } from './score'

export const MUSIC_LEVEL = 1.2
const ARRIVE = 4
const CROSSFADE = 8
const LOOKAHEAD = 1.5
const TICK_MS = 400
const DUCK = 0.3

const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)

type Waves = { pad: PeriodicWave; bass: PeriodicWave }
const waves = new WeakMap<BaseAudioContext, Waves>()

// A soft, rounded saw for the pad and a sine with a little second harmonic for the low notes, so neither needs its own
// filter.
function wavesFor(ctx: BaseAudioContext) {
  let found = waves.get(ctx)
  if (!found) {
    const wave = (partials: number[]) => {
      const real = new Float32Array([0, ...partials])
      return ctx.createPeriodicWave(real, new Float32Array(real.length))
    }
    found = { pad: wave([1, 0.42, 0.2, 0.1, 0.05, 0.025]), bass: wave([1, 0.3, 0.06]) }
    waves.set(ctx, found)
  }
  return found
}

export function hall(ctx: BaseAudioContext) {
  const length = Math.floor(ctx.sampleRate * 2.8)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    let dark = 0
    for (let i = 0; i < length; i++) {
      dark += 0.35 * (Math.random() * 2 - 1 - dark)
      data[i] = dark * Math.exp((-4.5 * i) / length)
    }
  }
  const reverb = ctx.createConvolver()
  reverb.buffer = buffer
  return reverb
}

function lowpass(ctx: BaseAudioContext, freq: number, out: AudioNode) {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = freq
  filter.Q.value = 0.4
  filter.connect(out)
  return filter
}

type Parts = { ctx: BaseAudioContext; pad: AudioNode; lead: AudioNode; low: AudioNode }

function padNote({ ctx, pad }: Parts, note: number, at: number, length: number, peak: number) {
  const release = 1.8
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0, at)
  amp.gain.linearRampToValueAtTime(peak, at + Math.min(1.2, length * 0.4))
  amp.gain.setValueAtTime(peak, at + length)
  amp.gain.setTargetAtTime(0, at + length, release / 5)
  amp.connect(pad)
  for (const detune of [-6, 6]) {
    const osc = ctx.createOscillator()
    osc.setPeriodicWave(wavesFor(ctx).pad)
    osc.frequency.value = hz(note)
    osc.detune.value = detune
    osc.connect(amp)
    osc.start(at)
    osc.stop(at + length + release)
  }
}

// A soft FM mallet: bright for an instant, then a near sine that rings out over `release` seconds.
function mallet({ ctx, lead }: Parts, note: number, at: number, peak: number, release: number, bright: number) {
  const freq = hz(note)
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0, at)
  amp.gain.linearRampToValueAtTime(peak, at + 0.008)
  amp.gain.setTargetAtTime(0, at + 0.008, release / 4)
  amp.connect(lead)
  const carrier = ctx.createOscillator()
  carrier.frequency.value = freq
  const mod = ctx.createOscillator()
  mod.frequency.value = freq * 2
  const depth = ctx.createGain()
  depth.gain.setValueAtTime(freq * (0.3 + bright), at)
  depth.gain.exponentialRampToValueAtTime(freq * 0.04, at + 0.35)
  mod.connect(depth).connect(carrier.frequency)
  carrier.connect(amp)
  for (const osc of [carrier, mod]) {
    osc.start(at)
    osc.stop(at + release * 1.25)
  }
}

function lowNote({ ctx, low }: Parts, note: number, at: number, length: number) {
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0, at)
  amp.gain.linearRampToValueAtTime(0.1, at + 0.05)
  amp.gain.setTargetAtTime(0, at + 0.05, length / 3)
  amp.connect(low)
  const osc = ctx.createOscillator()
  osc.setPeriodicWave(wavesFor(ctx).bass)
  osc.frequency.value = hz(note)
  osc.connect(amp)
  osc.start(at)
  osc.stop(at + length * 1.6)
}

function playBar(parts: Parts, style: Style, sky: Sky, bar: Bar, at: number) {
  const { lift, bright } = SKIES[sky]
  const length = barSeconds(style)
  const beat = length / 4
  const chord = voicing(style, bar.chord, style.tonic + 3 + lift / 2)
  chord.forEach((note) => padNote(parts, note, at, length, 0.05 / chord.length))
  const root = pitch(style, bar.chord)
  const octave = Math.round((style.tonic + 9 - root) / 12)
  for (const [when, step, beats] of bar.melody) {
    const note = pitch(style, bar.chord + 7 * octave + step) + lift
    const swing = (Math.random() - 0.5) * 0.02
    const release = Math.max(style.release, beats * beat)
    mallet(parts, note, at + when * beat + swing, 0.15 * (0.8 + Math.random() * 0.2), release, style.bright * bright)
  }
  if (bar.bass) lowNote(parts, root + 12 * Math.round((style.tonic - 19 - root) / 12), at, length)
}

export function player(ctx: BaseAudioContext, dry: AudioNode, wet: AudioNode, mood: Mood, sky: Sky, fadeIn: number) {
  const style = STYLES[mood]
  const bright = style.bright * SKIES[sky].bright
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, ctx.currentTime)
  gain.gain.linearRampToValueAtTime(1, ctx.currentTime + fadeIn)
  gain.connect(dry)
  const send = ctx.createGain()
  send.gain.value = 0.55
  gain.connect(send).connect(wet)
  const lead = lowpass(ctx, 1400 + 4200 * bright, gain)
  const echo = ctx.createDelay(2)
  echo.delayTime.value = (barSeconds(style) / 4) * 0.75
  const feedback = ctx.createGain()
  feedback.gain.value = 0.3
  lead.connect(echo).connect(lowpass(ctx, 2200, feedback))
  feedback.connect(echo)
  feedback.connect(gain)
  const parts: Parts = { ctx, lead, pad: lowpass(ctx, 500 + 1500 * bright, gain), low: gain }
  const phrase = composer(style, sky, Math.random)
  let queue: Bar[] = []
  let at = ctx.currentTime + 0.1
  const fill = (until: number) => {
    at = Math.max(at, ctx.currentTime + 0.05)
    while (at < until) {
      if (!queue.length) queue = phrase()
      const bar = queue.shift()
      if (bar) playBar(parts, style, sky, bar, at)
      at += barSeconds(style)
    }
  }
  const schedule = () => fill(ctx.currentTime + LOOKAHEAD)
  schedule()
  const timer = window.setInterval(schedule, TICK_MS)
  return {
    fill,
    stop(seconds: number, keepScheduling = true) {
      const now = ctx.currentTime
      gain.gain.cancelScheduledValues(now)
      gain.gain.setValueAtTime(gain.gain.value, now)
      gain.gain.linearRampToValueAtTime(0, now + seconds)
      if (!keepScheduling) window.clearInterval(timer)
      window.setTimeout(() => {
        window.clearInterval(timer)
        gain.disconnect()
        feedback.disconnect()
      }, seconds * 1000 + 100)
    },
  }
}

type Ramps = {
  cancelScheduledValues(at: number): unknown
  setTargetAtTime(value: number, at: number, constant: number): unknown
}

export function duck(gain: Ramps, at: number) {
  gain.cancelScheduledValues(at)
  gain.setTargetAtTime(DUCK, at, 0.03)
  gain.setTargetAtTime(1, at + 0.5, 0.4)
}

// volume -> duck -> shown -> out, with a long dark hall of its own that the players send to.
export function startMusic(ctx: BaseAudioContext, out: AudioNode, level: number) {
  const volume = ctx.createGain()
  volume.gain.value = level * MUSIC_LEVEL
  const ducker = ctx.createGain()
  const shown = ctx.createGain()
  volume.connect(ducker).connect(shown).connect(out)
  const wet = hall(ctx)
  wet.connect(volume)
  let audible = level > 0
  let mood: Mood | null = null
  let sky: Sky = 'clear'
  let current: ReturnType<typeof player> | null = null
  let playing = ''
  // With the music off nothing is composed, so the player stops scheduling at once and only its last notes ring out.
  const sync = () => {
    const next = mood && audible ? { mood, sky } : null
    const key = next ? `${next.mood}:${next.sky}` : ''
    if (key === playing) return
    playing = key
    current?.stop(next ? CROSSFADE : 2, next !== null)
    current = next && player(ctx, volume, wet, next.mood, next.sky, current ? CROSSFADE : ARRIVE)
  }
  return {
    set(next: Mood | null, nextSky: Sky) {
      mood = next
      sky = nextSky
      sync()
    },
    duck: () => duck(ducker.gain, ctx.currentTime),
    level(value: number) {
      audible = value > 0
      volume.gain.setTargetAtTime(value * MUSIC_LEVEL, ctx.currentTime, 0.05)
      sync()
    },
    show: (on: boolean) => shown.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, on ? 0.8 : 0.25),
  }
}

export type Music = ReturnType<typeof startMusic>
