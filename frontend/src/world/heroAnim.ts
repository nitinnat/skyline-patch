export type Move = 'idle' | 'walk' | 'sit' | 'sitGround'
export type Action = 'water' | 'wave' | 'pet' | 'scatter' | 'listen'
export type Pose = Move | Action

export const ACTION_SECONDS: Record<Action, number> = { water: 2.6, wave: 1.8, pet: 2.6, scatter: 2.4, listen: 3.2 }
// When in a scatter each handful of grain leaves his hand.
export const TOSSES = [0.55, 1.35]
export const FADE_SECONDS = 0.25

export interface AnimState {
  base: Move
  action: Action | null
  actionLeft: number
  pose: Pose
  from: Pose
  blend: number
}

export const initialAnim = (): AnimState => ({
  base: 'idle',
  action: null,
  actionLeft: 0,
  pose: 'idle',
  from: 'idle',
  blend: 1,
})

function retarget(previous: AnimState, next: AnimState): AnimState {
  const pose = next.action ?? next.base
  if (pose === previous.pose) return next
  return { ...next, pose, from: previous.blend < 0.5 ? previous.from : previous.pose, blend: 0 }
}

export function setMoving(state: AnimState, moving: boolean) {
  const base = moving ? 'walk' : 'idle'
  return base === state.base ? state : retarget(state, { ...state, base })
}

export const startAction = (state: AnimState, action: Action) =>
  retarget(state, { ...state, action, actionLeft: ACTION_SECONDS[action] })

const isMove = (pose: Pose): pose is Move => pose === 'idle' || pose === 'walk' || pose === 'sit' || pose === 'sitGround'

// A move ends any action still playing: he stops pouring the moment he walks off or is told to stand.
export const play = (state: AnimState, pose: Pose) =>
  isMove(pose) ? retarget(state, { ...state, base: pose, action: null, actionLeft: 0 }) : startAction(state, pose)

export function advance(state: AnimState, dt: number): AnimState {
  const blend = Math.min(1, state.blend + dt / FADE_SECONDS)
  if (!state.action) return blend === state.blend ? state : { ...state, blend }
  const actionLeft = state.actionLeft - dt
  if (actionLeft > 0) return { ...state, actionLeft, blend }
  return retarget({ ...state, blend }, { ...state, blend, action: null, actionLeft: 0 })
}

export function weights(state: AnimState): Partial<Record<Pose, number>> {
  const k = state.blend * state.blend * (3 - 2 * state.blend)
  if (state.from === state.pose || k === 1) return { [state.pose]: 1 }
  return { [state.from]: 1 - k, [state.pose]: k }
}

export interface Joints {
  bodyY: number
  bodyX: number
  // How far his hips ride above their standing height on the sculpted figure's long legs.
  hips: number
  neckX: number
  neckY: number
  neckZ: number
  legL: number
  legR: number
  armLX: number
  armLZ: number
  armRX: number
  // His free arm lifted out from his side, its forearm raised on from there, both turned to show the palm, and the
  // hand's own rock at the wrist.
  armRZ: number
  foreRZ: number
  palmR: number
  wristR: number
  canX: number
  kneeL: number
  kneeR: number
  // A foot's pitch off level, toes down.
  footL: number
  footR: number
  elbowL: number
  elbowR: number
}

// What a pose needs besides the time: where he is in his stride (one cycle is a step of each foot), how fast the ground
// passes under him in his own lengths a second, and how long an action has played.
export interface Clip {
  cycle: number
  speed: number
  since: number
}

// The ground a stroll covers, in his own lengths a second: a step a tile by the walker, at the size it draws him.
export const STROLL = 3.45

const smooth = (low: number, high: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - low) / (high - low)))
  return t * t * (3 - 2 * t)
}

// His leg as it was sculpted: hip to knee, knee to ankle, the ankle over the sole, the toe he pushes off from ahead of
// the ankle, and his hip joints over the ground when he stands.
const THIGH = 0.37
const SHIN = 0.335
const ANKLE = 0.065
const TOE = 0.15
const HIP = 0.77
const REACH = 0.99 * (THIGH + SHIN)
// How far a foot tips onto its toe before it leaves the ground.
const PUSH = 0.6
// How far his hips dip at the least between two footfalls.
const BOB = 0.012

// At the walker's speeds he walks briskly: each foot is planted for a stretch of ground, his hips riding up over it on
// a leg all but straight and dipping between footfalls, so he never sinks into a crouch. A faster pace takes quicker
// and longer steps. `planted` is the share of a step a foot is down for, `front` how far ahead of his hip its toe
// lands, and his hips ride `high` over a planted foot and `low` between two.
interface Stride {
  cadence: number
  step: number
  contact: number
  front: number
  planted: number
}

type Gait = Stride & { high: number; low: number }

export function gait(speed: number): Gait {
  const cadence = 2.9 + 0.22 * speed
  const step = speed / cadence
  const contact = Math.min(0.4 + 0.03 * speed, 0.8 * step)
  const front = 0.55 * contact
  const planted = contact / step
  const stride: Stride = { cadence, step, contact, front, planted }
  const vault = (along: number) => {
    const { z, y } = down(stride, along)
    return Math.sqrt(REACH ** 2 - z ** 2) + y
  }
  const high = vault(0)
  let low = high - BOB
  for (let k = 0; k <= 8; k++) {
    const along = ((k / 8 - 0.5) * planted) / 2
    const rise = hipRise(along)
    if (rise < 1) low = Math.min(low, (vault(along) - high * rise) / (1 - rise))
  }
  return { ...stride, high, low }
}

// How far up from `low` to `high` his hips ride at a point in his stride, highest over each footfall.
const hipRise = (cycle: number) => (1 + Math.cos(4 * Math.PI * cycle)) / 2

// A planted foot `along` its footfall, from -1/4 to 1/4 of its share of a step: its toe moves back under him at exactly
// the ground's speed, and it tips onto the toe at the end.
function down({ step, contact, front, planted }: Stride, along: number) {
  const half = planted / 4
  const toe = -along * 2 * step + front - contact / 2
  const pitch = PUSH * smooth(0.5, 1, (along + half) / (2 * half))
  return { z: toe - TOE * Math.cos(pitch) + ANKLE * Math.sin(pitch), y: ANKLE * Math.cos(pitch) + TOE * Math.sin(pitch), pitch }
}

// One leg through the stride: its thigh's swing and its knee's bend, solved to put the ankle where the foot must be,
// and the foot's pitch.
function leg(stride: Gait, speed: number, cycle: number, hips: number) {
  const { contact, front, planted, cadence } = stride
  const along = cycle - Math.floor(cycle + 0.5)
  const half = planted / 4
  let z: number
  let y: number
  let pitch: number
  if (Math.abs(along) <= half) ({ z, y, pitch } = down(stride, along))
  else {
    const u = ((along < 0 ? along + 1 : along) - half) / (1 - 2 * half)
    const from = front - contact - TOE * Math.cos(PUSH) + ANKLE * Math.sin(PUSH)
    const to = front - TOE
    const pull = (-speed * (2 - planted)) / cadence
    const [a, b] = [u * u * (3 - 2 * u), u * u * (u - 1)]
    z = from + (to - from) * a + 0.25 * pull * (u * (1 - u) ** 2) + 0.35 * pull * b
    pitch = PUSH * (1 - smooth(0, 0.55, u)) - 0.2 * Math.sin(Math.PI * smooth(0.55, 1, u))
    const lift = 0.05 * Math.sin(Math.PI * u) + (0.05 + 0.015 * speed) * Math.sin(Math.PI * u ** 0.8) ** 2
    y = ANKLE + (ANKLE * (Math.cos(PUSH) - 1) + TOE * Math.sin(PUSH)) * (1 - smooth(0, 0.35, u)) + lift
  }
  const below = hips - y
  const far = Math.min(THIGH + SHIN - 1e-4, Math.hypot(z, below))
  const knee = Math.PI - Math.acos((THIGH ** 2 + SHIN ** 2 - far ** 2) / (2 * THIGH * SHIN))
  const swing = Math.atan2(-z, below) - Math.acos((THIGH ** 2 + far ** 2 - SHIN ** 2) / (2 * THIGH * far))
  return { swing, knee, pitch }
}

// Sitting, his thighs run forward a little below level onto the seat and his shins drop straight to the ground, so his
// hips come down by as much as his knees are now below where they stood.
const SIT_THIGH = 1.35
const SIT_HIPS = SHIN + ANKLE + THIGH * Math.cos(SIT_THIGH) - HIP
// Sat on the grass his knees are up and his feet out in front, his hips just off the ground.
const GROUND_THIGH = 2.2
const GROUND_SHIN = 0.8
const GROUND_HIPS = SHIN * Math.cos(GROUND_SHIN) + ANKLE + THIGH * Math.cos(GROUND_THIGH) - HIP

// How far into a wave his elbow is out and his hand starts to rock.
const WAVE_UP = 0.4

const STILL: Clip = { cycle: 0, speed: STROLL, since: 0 }

export function poseAt(pose: Pose, t: number, { cycle, speed, since }: Clip = STILL): Joints {
  const look = { neckX: Math.sin(t * 0.8) * 0.025, neckY: Math.sin(t * 0.5) * 0.1, neckZ: 0 }
  const sway = Math.sin(t * 2) * 0.005
  const rest = {
    bodyY: sway,
    bodyX: 0,
    hips: sway,
    legL: 0,
    legR: 0,
    armLX: 0.02,
    armLZ: -0.1,
    armRX: 0.02,
    armRZ: 0,
    foreRZ: 0,
    palmR: 0,
    wristR: 0,
    canX: 0,
    kneeL: 0,
    kneeR: 0,
    footL: 0,
    footR: 0,
    elbowL: 0.14,
    elbowR: 0.14,
  }
  if (pose === 'walk') {
    const stride = gait(speed)
    const hips = stride.low + (stride.high - stride.low) * hipRise(cycle)
    const [left, right] = [leg(stride, speed, cycle, hips), leg(stride, speed, cycle + 0.5, hips)]
    const swing = Math.sin(2 * Math.PI * cycle)
    return {
      ...rest,
      ...look,
      bodyY: Math.abs(swing) * 0.03,
      bodyX: 0.05 + 0.008 * speed,
      hips: hips - HIP,
      legL: left.swing,
      legR: right.swing,
      kneeL: left.knee,
      kneeR: right.knee,
      footL: left.pitch,
      footR: right.pitch,
      // His arms swing against his legs, the one with the can less.
      armLX: -swing * 0.24,
      armRX: swing * 0.32,
      elbowL: 0.45 + 0.15 * Math.max(0, swing),
      elbowR: 0.6 - 0.15 * swing,
    }
  }
  if (pose === 'sit')
    return {
      ...rest,
      ...look,
      hips: SIT_HIPS + sway,
      bodyX: -0.05,
      legL: -SIT_THIGH,
      legR: -SIT_THIGH + 0.06,
      kneeL: SIT_THIGH + 0.04,
      kneeR: SIT_THIGH - 0.1,
      armLX: -0.3,
      armRX: -0.36,
      elbowL: 0.5,
      elbowR: 0.55,
    }
  if (pose === 'sitGround')
    return {
      ...rest,
      ...look,
      hips: GROUND_HIPS + sway,
      bodyX: -0.12,
      legL: -GROUND_THIGH,
      legR: -GROUND_THIGH + 0.08,
      kneeL: GROUND_THIGH - GROUND_SHIN,
      kneeR: GROUND_THIGH - GROUND_SHIN + 0.08,
      footL: -0.3,
      footR: -0.3,
      armLX: -0.85,
      armRX: -0.9,
      elbowL: 0.9,
      elbowR: 0.95,
    }
  if (pose === 'water') return { ...rest, ...look, bodyX: 0.08, neckX: 0.3, armLX: -0.9, canX: 1 + Math.sin(t * 3) * 0.06, elbowL: 0.4 }
  if (pose === 'wave') {
    // The hand comes up beside his shoulder first, the elbow down and the palm turning to whoever he greets; then the
    // elbow comes out, the hand rocks from the elbow and the wrist, and it all comes down the way it went up. The
    // forearm is up before the arm is out and stays up until the arm is back, so the arm is never out straight. The can
    // stays in his other hand.
    const lift = smooth(0, 0.25, since) * (1 - smooth(1.55, ACTION_SECONDS.wave - 0.02, since))
    const up = smooth(0.18, WAVE_UP, since) * (1 - smooth(1.25, 1.5, since))
    const rock = Math.sin((since - WAVE_UP) * 16)
    return {
      ...rest,
      ...look,
      neckY: 0.15 * up,
      neckZ: -0.06 * up,
      armRZ: 1.05 * up,
      foreRZ: lift * (2.3 - 0.8 * up) + 0.3 * up * rock,
      palmR: (Math.PI / 2) * smooth(0, 0.6, lift),
      wristR: 0.22 * up * Math.sin((since - WAVE_UP) * 16 - 0.7),
      elbowR: 0.14 + 0.1 * up,
    }
  }
  if (pose === 'pet') {
    // Down on his haunches, leaning in, he rubs the cat's belly with his free hand.
    const rub = Math.sin(since * 8) * smooth(0.3, 0.6, since)
    return {
      ...rest,
      neckX: 0.4,
      neckY: 0,
      neckZ: 0,
      bodyX: 0.45,
      hips: -0.22,
      legL: -0.9,
      legR: -0.9,
      kneeL: 1.6,
      kneeR: 1.6,
      armRX: -0.65 + 0.1 * rub,
      armRZ: 0.1,
      elbowR: 0.3 + 0.08 * rub,
    }
  }
  if (pose === 'scatter') {
    // His free hand dips to his hip for a handful, then swings forward and out low to throw it, twice, his eyes on the
    // ground where it falls.
    const held = smooth(0, 0.3, since) * (1 - smooth(1.9, ACTION_SECONDS.scatter, since))
    const cast = Math.max(...TOSSES.map((at) => smooth(at - 0.15, at + 0.05, since) * (1 - smooth(at + 0.2, at + 0.55, since))))
    return {
      ...rest,
      neckX: 0.3 * held,
      neckY: 0,
      neckZ: 0,
      bodyX: 0.06 * held + 0.1 * cast,
      armRX: 0.2 * held * (1 - cast) - 0.95 * cast,
      armRZ: 0.4 * cast,
      elbowR: 0.14 + 0.75 * held * (1 - cast),
    }
  }
  if (pose === 'listen') {
    // He bends at the waist toward the hive and turns his head to bring an ear to it, and holds still.
    const lean = smooth(0, 0.5, since) * (1 - smooth(2.6, ACTION_SECONDS.listen, since))
    return { ...rest, bodyX: 0.38 * lean, neckX: 0.1 * lean, neckZ: 0.3 * lean, neckY: 0.2 * lean, kneeL: 0.12 * lean, kneeR: 0.12 * lean }
  }
  return { ...rest, ...look }
}

const POSES: Pose[] = ['idle', 'walk', 'sit', 'sitGround', 'water', 'wave', 'pet', 'scatter', 'listen']
const JOINTS = [
  'bodyY',
  'bodyX',
  'hips',
  'neckX',
  'neckY',
  'neckZ',
  'legL',
  'legR',
  'armLX',
  'armLZ',
  'armRX',
  'armRZ',
  'foreRZ',
  'palmR',
  'wristR',
  'canX',
  'kneeL',
  'kneeR',
  'footL',
  'footR',
  'elbowL',
  'elbowR',
] as const

export function blendPose(mix: Partial<Record<Pose, number>>, t: number, clip?: Clip): Joints {
  const out: Joints = {
    bodyY: 0,
    bodyX: 0,
    hips: 0,
    neckX: 0,
    neckY: 0,
    neckZ: 0,
    legL: 0,
    legR: 0,
    armLX: 0,
    armLZ: 0,
    armRX: 0,
    armRZ: 0,
    foreRZ: 0,
    palmR: 0,
    wristR: 0,
    canX: 0,
    kneeL: 0,
    kneeR: 0,
    footL: 0,
    footR: 0,
    elbowL: 0,
    elbowR: 0,
  }
  for (const pose of POSES) {
    const weight = mix[pose]
    if (!weight) continue
    const joints = poseAt(pose, t, clip)
    for (const key of JOINTS) out[key] += joints[key] * weight
  }
  return out
}
