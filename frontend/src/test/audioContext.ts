// Enough of an AudioContext for the engine to build its bus and play through: every node takes connections, the
// context remembers each source that was started, and suspend and resume move its state the way a browser's do.
export function fakeAudioContext() {
  const started: number[] = []
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
    setTargetAtTime() {},
    cancelScheduledValues() {},
  })
  const node = () => ({
    gain: param(),
    frequency: param(),
    detune: param(),
    Q: param(),
    delayTime: param(),
    pan: param(),
    playbackRate: param(),
    connect: (target: unknown) => target,
    disconnect() {},
    start: (at = 0) => void started.push(at),
    stop() {},
    setPeriodicWave() {},
  })
  const fake = {
    state: 'suspended',
    currentTime: 0,
    sampleRate: 8000,
    destination: node(),
    suspended: 0,
    resumed: 0,
    suspend() {
      fake.suspended++
      fake.state = 'suspended'
      return Promise.resolve()
    },
    resume() {
      fake.resumed++
      fake.state = 'running'
      return Promise.resolve()
    },
    createGain: node,
    createBiquadFilter: node,
    createDelay: node,
    createConvolver: node,
    createWaveShaper: node,
    createStereoPanner: node,
    createOscillator: node,
    createBufferSource: node,
    createPeriodicWave: node,
    createBuffer: (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
  }
  return { fake, started, ctx: fake as unknown as AudioContext }
}
