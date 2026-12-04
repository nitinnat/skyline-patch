import { buildBus, MASTER } from './synth'
import { type SoundName, type SoundOptions, voice } from './voices'

const RATE = 44100
const SECONDS = 2.5
const QUIET = 10 ** (-50 / 20)

// Renders one sound through the real bus at full volume and reports its peak, loudness and how long it lasts above
// -50 dB.
export async function measure(name: SoundName, options: SoundOptions = {}) {
  const ctx = new OfflineAudioContext(2, RATE * SECONDS, RATE)
  const bus = buildBus(ctx)
  bus.master.gain.value = MASTER
  voice(name, { ctx, at: 0, dry: bus.sfx, wet: bus.wet }, { ...options, foot: 1 })
  const rendered = await ctx.startRendering()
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
