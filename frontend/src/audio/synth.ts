export type Voice = {
  ctx: BaseAudioContext
  at: number
  pitch: number
  dry: AudioNode
  wet: AudioNode
}

type Shape = { delay?: number; peak: number; attack?: number; hold?: number; decay: number; wet?: number; pan?: number }

type Tone = Shape & {
  freq: number
  to?: number
  glide?: number
  type?: OscillatorType
  fm?: { ratio: number; index: number }
  vibrato?: { rate: number; depth: number }
  filter?: { type: BiquadFilterType; freq: number; q: number }
}

type Noise = Shape & { filter: BiquadFilterType; freq: number; to?: number; glide?: number; q?: number }

export const MASTER = 1
const FLOOR = 0.0001

export const range = (low: number, high: number) => low + Math.random() * (high - low)

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>()

export function noiseBuffer(ctx: BaseAudioContext) {
  let buffer = noiseBuffers.get(ctx)
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    noiseBuffers.set(ctx, buffer)
  }
  return buffer
}

function room(ctx: BaseAudioContext) {
  const length = Math.floor(ctx.sampleRate * 0.9)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 4
  }
  return buffer
}

// Straight below 0.6, then bending smoothly towards 1. A compressor would do this too, but Chrome's starts each context
// clamped down and adds its own make-up gain, so the first sound after waking came out a quarter as loud.
function softClip() {
  const curve = new Float32Array(2049)
  curve.forEach((_, i) => {
    const x = i / 1024 - 1
    const size = Math.abs(x)
    curve[i] = Math.sign(x) * (size < 0.6 ? size : 0.6 + 0.4 * Math.tanh((size - 0.6) / 0.4))
  })
  return curve
}

// master -> warm lowpass -> soft clip -> speakers, with a short synthetic room as the shared send.
export function buildBus(ctx: BaseAudioContext) {
  const master = ctx.createGain()
  const warm = ctx.createBiquadFilter()
  warm.type = 'lowpass'
  warm.frequency.value = 9000
  warm.Q.value = 0.5
  const clip = ctx.createWaveShaper()
  clip.curve = softClip()
  master.connect(warm).connect(clip).connect(ctx.destination)
  const wet = ctx.createBiquadFilter()
  wet.type = 'lowpass'
  wet.frequency.value = 3800
  const reverb = ctx.createConvolver()
  reverb.buffer = room(ctx)
  wet.connect(reverb).connect(master)
  const sfx = ctx.createGain()
  sfx.gain.value = 1.5
  sfx.connect(master)
  const bed = ctx.createGain()
  bed.connect(master)
  const trim = ctx.createGain()
  trim.connect(bed)
  const ambient = ctx.createGain()
  ambient.connect(sfx)
  return { master, sfx, bed, trim, ambient, wet }
}

export type Bus = ReturnType<typeof buildBus>

function envelope(v: Voice, { delay = 0, peak, attack = 0.005, hold = 0, decay }: Shape) {
  const start = v.at + delay
  const gain = v.ctx.createGain()
  gain.gain.setValueAtTime(FLOOR, start)
  gain.gain.exponentialRampToValueAtTime(peak, start + attack)
  gain.gain.setValueAtTime(peak, start + attack + hold)
  gain.gain.exponentialRampToValueAtTime(FLOOR, start + attack + hold + decay)
  return { gain, start, end: start + attack + hold + decay + 0.02 }
}

function send(v: Voice, node: AudioNode, { wet = 0, pan }: Shape) {
  let out = node
  if (pan) {
    const panner = v.ctx.createStereoPanner()
    panner.pan.value = pan
    out = node.connect(panner)
  }
  out.connect(v.dry)
  if (!wet) return
  const amount = v.ctx.createGain()
  amount.gain.value = wet
  out.connect(amount).connect(v.wet)
}

export function tone(v: Voice, t: Tone) {
  const { ctx } = v
  const { gain, start, end } = envelope(v, t)
  const osc = ctx.createOscillator()
  osc.type = t.type ?? 'sine'
  const freq = t.freq * v.pitch
  osc.frequency.setValueAtTime(freq, start)
  if (t.to) osc.frequency.exponentialRampToValueAtTime(t.to * v.pitch, start + (t.glide ?? t.decay))
  const sources: OscillatorNode[] = [osc]
  if (t.fm) {
    const mod = ctx.createOscillator()
    mod.frequency.value = freq * t.fm.ratio
    const depth = ctx.createGain()
    depth.gain.setValueAtTime(freq * t.fm.index, start)
    depth.gain.exponentialRampToValueAtTime(freq * t.fm.index * 0.1, end)
    mod.connect(depth).connect(osc.frequency)
    sources.push(mod)
  }
  if (t.vibrato) {
    const lfo = ctx.createOscillator()
    lfo.frequency.value = t.vibrato.rate
    const depth = ctx.createGain()
    depth.gain.value = t.vibrato.depth
    lfo.connect(depth).connect(osc.frequency)
    sources.push(lfo)
  }
  if (t.filter) {
    const filter = ctx.createBiquadFilter()
    filter.type = t.filter.type
    filter.frequency.value = t.filter.freq
    filter.Q.value = t.filter.q
    osc.connect(filter).connect(gain)
  } else osc.connect(gain)
  send(v, gain, t)
  sources.forEach((source) => {
    source.start(start)
    source.stop(end)
  })
}

export function noise(v: Voice, n: Noise) {
  const { ctx } = v
  const { gain, start, end } = envelope(v, n)
  const source = ctx.createBufferSource()
  source.buffer = noiseBuffer(ctx)
  source.loop = true
  const filter = ctx.createBiquadFilter()
  filter.type = n.filter
  filter.frequency.setValueAtTime(n.freq * v.pitch, start)
  if (n.to) filter.frequency.exponentialRampToValueAtTime(n.to * v.pitch, start + (n.glide ?? n.decay))
  filter.Q.value = n.q ?? 0.7
  source.connect(filter).connect(gain)
  send(v, gain, n)
  source.start(start, Math.random() * 1.5)
  source.stop(end)
}

export const bell = (v: Voice, freq: number, delay: number, peak: number, decay: number, wet = 0.3) =>
  tone(v, { freq, delay, peak, attack: 0.002, decay, wet, fm: { ratio: 2, index: 0.45 } })
