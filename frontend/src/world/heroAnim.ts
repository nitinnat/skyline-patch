export type Move = 'idle' | 'walk'
export type Action = 'water' | 'wave'
export type Pose = Move | Action

export const ACTION_SECONDS: Record<Action, number> = { water: 2.6, wave: 1.8 }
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

// A move ends any action still playing: he stops pouring the moment he walks off or is told to stand.
export const play = (state: AnimState, pose: Pose) =>
  pose === 'idle' || pose === 'walk' ? retarget(state, { ...state, base: pose, action: null, actionLeft: 0 }) : startAction(state, pose)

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
  neckX: number
  neckY: number
  neckZ: number
  legL: number
  legR: number
  armLX: number
  armLZ: number
  armRX: number
  canX: number
  kneeL: number
  kneeR: number
  elbowL: number
  elbowR: number
}

export function poseAt(pose: Pose, t: number): Joints {
  const c = t * 7
  const look = { neckX: Math.sin(t * 0.8) * 0.025, neckY: Math.sin(t * 0.5) * 0.1, neckZ: 0 }
  const rest = { bodyY: Math.sin(t * 2) * 0.005, bodyX: 0, legL: 0, legR: 0, armLX: 0.02, armLZ: -0.1, armRX: 0.02, canX: 0, kneeL: 0, kneeR: 0, elbowL: 0.14, elbowR: 0.14 }
  if (pose === 'walk')
    return {
      ...look,
      bodyY: Math.abs(Math.sin(c)) * 0.03,
      bodyX: 0.05,
      legL: -Math.sin(c) * 0.5,
      legR: Math.sin(c) * 0.5,
      armLX: Math.sin(c) * 0.3,
      armLZ: -0.1,
      armRX: -Math.sin(c) * 0.45,
      canX: 0,
      // A knee folds while its leg swings forward under him and is straight while he stands on it.
      kneeL: 0.08 + 0.75 * Math.max(0, Math.cos(c)) ** 2,
      kneeR: 0.08 + 0.75 * Math.max(0, -Math.cos(c)) ** 2,
      elbowL: 0.3 + 0.2 * Math.max(0, -Math.sin(c)),
      elbowR: 0.3 + 0.3 * Math.max(0, Math.sin(c)),
    }
  if (pose === 'water') return { ...rest, ...look, bodyX: 0.08, neckX: 0.3, armLX: -0.9, canX: 1 + Math.sin(t * 3) * 0.06, elbowL: 0.4 }
  if (pose === 'wave') return { ...rest, ...look, neckY: 0.15, neckZ: 0.08, armLZ: -2.55 + Math.sin(t * 8) * 0.25, elbowL: 0.25 }
  return { ...rest, ...look }
}

const POSES: Pose[] = ['idle', 'walk', 'water', 'wave']
const JOINTS = ['bodyY', 'bodyX', 'neckX', 'neckY', 'neckZ', 'legL', 'legR', 'armLX', 'armLZ', 'armRX', 'canX', 'kneeL', 'kneeR', 'elbowL', 'elbowR'] as const

export function blendPose(mix: Partial<Record<Pose, number>>, t: number): Joints {
  const out: Joints = { bodyY: 0, bodyX: 0, neckX: 0, neckY: 0, neckZ: 0, legL: 0, legR: 0, armLX: 0, armLZ: 0, armRX: 0, canX: 0, kneeL: 0, kneeR: 0, elbowL: 0, elbowR: 0 }
  for (const pose of POSES) {
    const weight = mix[pose]
    if (!weight) continue
    const joints = poseAt(pose, t)
    for (const key of JOINTS) out[key] += joints[key] * weight
  }
  return out
}
