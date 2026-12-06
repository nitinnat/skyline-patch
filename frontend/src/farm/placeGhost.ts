import type * as THREE from 'three'
import { type Spring, springFor } from './edit'
import type { Point } from './grid'
import { middleOf, type Size, turned } from './turns'

export const ARRIVE = 2.9
export const FALL = 0.16
export const SQUASH = 0.34
const LEAVE = 0.2

// The piece being placed, shown before it is. It stands on the ground exactly inside the outline of the spot it would
// take: the camera looks down at a tilt, so a preview raised off the ground would read as standing about half a tile
// behind its outline. It holds still on a spot while that saves, settles with a squash once the farm shows it saved
// there, or rises away when the placement ends.
export type GhostPhase =
  | { kind: 'hover'; held: Point | null }
  | { kind: 'land'; t: number }
  | { kind: 'leave'; t: number }

export type GhostEvent = { type: 'hold'; at: Point } | { type: 'release' } | { type: 'land' } | { type: 'leave' }

export function ghostStep(phase: GhostPhase, event: GhostEvent): GhostPhase {
  if (phase.kind !== 'hover') return phase
  if (event.type === 'hold') return { kind: 'hover', held: event.at }
  if (event.type === 'release') return { kind: 'hover', held: null }
  if (event.type === 'land') return phase.held ? { kind: 'land', t: 0 } : phase
  return { kind: 'leave', t: 0 }
}

// Height and squash of a landing `t` seconds in: it falls from `from` under gravity, then squashes and springs back.
export function landPose(t: number, from: number) {
  if (t < FALL) return { y: from * (1 - (t / FALL) ** 2), squash: 1 }
  const after = t - FALL
  return { y: 0, squash: 1 - 0.2 * Math.exp(-10 * after) * Math.cos(20 * after) }
}

const still = (value: number): Spring => ({ value, velocity: 0 })
const OVER = 0.02

export class PlaceGhost {
  phase: GhostPhase = { kind: 'hover', held: null }
  target: Point
  turns: number
  private x: Spring
  private z: Spring
  private y: Spring
  private grow = still(0.7)
  private dropFrom = 0

  // `from` is the height it drops in from: high above for a purchase, the ground for a piece picked up.
  constructor(
    readonly id: number,
    readonly item: Size & { key: string },
    readonly model: THREE.Object3D,
    at: Point,
    private readonly calm: boolean,
    { turns = 0, from = ARRIVE }: { turns?: number; from?: number } = {},
  ) {
    this.target = at
    this.turns = turns
    const { x, z } = middleOf(item, at, turns)
    this.x = still(x)
    this.z = still(z)
    this.y = still(calm ? 0 : from)
    if (calm || from === 0) this.grow = still(1)
    this.place(1)
  }

  get size() {
    return turned(this.item, this.turns)
  }

  // Standing right on its target.
  get over() {
    const { x, z } = middleOf(this.item, this.target, this.turns)
    return Math.abs(this.x.value - x) < OVER && Math.abs(this.z.value - z) < OVER
  }

  turn(turns: number) {
    this.turns = turns
  }

  get held() {
    return this.phase.kind === 'hover' ? this.phase.held : null
  }

  get aiming() {
    return this.phase.kind === 'hover' && !this.phase.held
  }

  aim(at: Point) {
    if (this.aiming) this.target = at
  }

  send(event: GhostEvent) {
    if (event.type === 'hold') this.target = event.at
    if (event.type === 'land') this.dropFrom = this.y.value
    this.phase = ghostStep(this.phase, event)
  }

  // Moves the ghost on; says when a landing touches down and when the ghost is finished.
  tick(dt: number): 'impact' | 'done' | null {
    const { x: tx, z: tz } = middleOf(this.item, this.target, this.turns)
    const { phase } = this
    if (phase.kind === 'hover') {
      this.x = this.calm ? still(tx) : springFor(this.x, tx, dt)
      this.z = this.calm ? still(tz) : springFor(this.z, tz, dt)
      this.y = this.calm ? still(0) : springFor(this.y, 0, dt)
      this.grow = this.calm ? still(1) : springFor(this.grow, 1, dt)
      this.place(1)
      return null
    }
    const before = phase.t
    phase.t = !this.calm ? phase.t + dt : before < FALL ? FALL : FALL + SQUASH
    if (phase.kind === 'land') {
      const { y, squash } = landPose(phase.t, this.dropFrom)
      this.x = still(tx)
      this.z = still(tz)
      this.y = still(y)
      this.place(squash)
      if (phase.t >= FALL + SQUASH) return 'done'
      return before < FALL && phase.t >= FALL ? 'impact' : null
    }
    const k = Math.min(phase.t / LEAVE, 1)
    this.y = still(this.y.value + dt * 2)
    this.grow = still(1 - k)
    this.place(1)
    return k >= 1 || this.calm ? 'done' : null
  }

  private place(squash: number) {
    const wide = this.grow.value / Math.sqrt(squash)
    this.model.position.set(this.x.value, Math.max(0, this.y.value), this.z.value)
    this.model.scale.set(wide, this.grow.value * squash, wide)
  }
}
