import { hall, MUSIC_LEVEL, player } from './music'
import type { Mood, Sky } from './score'
import { buildBus, MASTER } from './synth'
import { type SoundName, type SoundOptions, voice } from './voices'

const RATE = 44100
const SECONDS = 2.5
const QUIET = 10 ** (-50 / 20)

function loudness(rendered: AudioBuffer) {
  let peak = 0
  let sum = 0
  let end = 0
  for (let channel = 0; channel < rendered.numberOfChannels; channel++) {
    rendered.getChannelData(channel).forEach((sample, i) => {
      const size = Math.abs(sample)
      peak = Math.max(peak, size)
      sum += sample * sample
      if (size > QUIET) end = Math.max(end, i)
    })
  }
  return { peak, rms: Math.sqrt(sum / ((end + 1) * rendered.numberOfChannels)), seconds: end / RATE }
}

// Renders one sound through the real bus at full volume and reports its peak, loudness and how long it lasts above
// -50 dB.
export async function measure(name: SoundName, options: SoundOptions = {}) {
  const ctx = new OfflineAudioContext(2, RATE * SECONDS, RATE)
  const bus = buildBus(ctx)
  bus.master.gain.value = MASTER
  voice(name, { ctx, at: 0, dry: bus.sfx, wet: bus.wet }, { ...options, foot: 1 })
  return loudness(await ctx.startRendering())
}

// Renders the music of one mood and sky through the real bus at the given main and music volumes.
export async function measureMusic(mood: Mood, sky: Sky, seconds: number, volume: number, music: number) {
  const ctx = new OfflineAudioContext(2, RATE * seconds, RATE)
  const bus = buildBus(ctx)
  bus.master.gain.value = volume * MASTER
  const level = ctx.createGain()
  level.gain.value = music * MUSIC_LEVEL
  level.connect(bus.master)
  const wet = hall(ctx)
  wet.connect(level)
  const band = player(ctx, level, wet, mood, sky, 0.01)
  band.fill(seconds)
  const rendered = await ctx.startRendering()
  band.stop(0)
  return { ...loudness(rendered), rendered }
}
