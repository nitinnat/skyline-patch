import type { ViewInset } from './bridge'
import { type Box2, gateInset, insetMatters } from './edit'
import {
  approach,
  clampDistance,
  coast,
  FOV,
  frameGround,
  type Ground,
  groundAt,
  MEDIUM,
  reach,
  rubberBand,
  screenOf,
  viewLimits,
  zoomToward,
} from './follow'

export interface Viewport {
  left: number
  top: number
  width: number
  height: number
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

// What the camera is doing. A held pot (`frozen`), a pot sheet and the HUD inset are separate, orthogonal state.
export type CameraMode =
  | { kind: 'free'; velocity: Ground }
  | { kind: 'follow' }
  | { kind: 'pan'; grab: Ground; raw: Ground; last: [number, number, number]; velocity: Ground }
  | { kind: 'glide'; left: Ground }

export const around = ({ x, z }: Ground): Box => ({ x: x - 0.5, y: z - 0.5, w: 1, h: 1 })

const STILL: Ground = { x: 0, z: 0 }
const NO_INSET: ViewInset = { left: 0, right: 0, top: 0, bottom: 0 }
const REST_SPEED = 0.05
const TALL_SHEET = 0.4

export interface StepInput {
  frozen: boolean
  hero: Ground
}

export class FarmCamera {
  mode: CameraMode = { kind: 'free', velocity: STILL }
  focus: Ground = { x: 0, z: 0 }
  distance = 20
  inset: ViewInset = NO_INSET
  // A box that following keeps in view beside the hero, such as the pot a quest visit walks him to, and the distance
  // the view had when the first was set: following zooms out as far as both need, and back in no closer than that.
  alongside: { box: Box; distance: number } | null = null
  private zoomTarget: number | null = null
  private waiting: ViewInset | null = null
  private sheetPot: Box | null = null
  private beforeSheet: { focus: Ground; distance: number } | null = null
  private unsettled = false
  private map = { width: 1, depth: 1, yards: [] as Box[] }

  constructor(
    private readonly view: () => Viewport,
    private readonly onFirstInset: () => void,
  ) {}

  setMap(width: number, depth: number, yards: Box[]) {
    this.map = { width, depth, yards }
  }

  aspect() {
    const { width, height } = this.view()
    return Math.max(width, 1) / Math.max(height, 1)
  }

  groundUnder(clientX: number, clientY: number, focus = this.focus, distance = this.distance) {
    const { left, top, width, height } = this.view()
    const ndc: [number, number] = [((clientX - left) / width) * 2 - 1, -((clientY - top) / height) * 2 + 1]
    return groundAt(focus, distance, width / Math.max(height, 1), ndc)
  }

  // How far the view's centre must sit from a point for that point to show in the middle of the uncovered area.
  shiftFrom(focus: Ground, distance = this.distance): Ground {
    const { left, top, width, height } = this.view()
    const cover = this.inset
    const middle = this.groundUnder(left + width / 2, top + height / 2, focus, distance)
    const open = this.groundUnder(
      left + cover.left + (width - cover.left - cover.right) / 2,
      top + cover.top + (height - cover.top - cover.bottom) / 2,
      focus,
      distance,
    )
    return middle && open ? { x: middle.x - open.x, z: middle.z - open.z } : STILL
  }

  // The camera that shows these boxes whole inside the part of the view the HUD leaves uncovered.
  frame(boxes: Box[]) {
    const { width, height } = this.view()
    const cover = this.inset
    const open = Math.max(width - cover.left - cover.right, 1)
    const tall = Math.max(height - cover.top - cover.bottom, 1)
    const { focus, distance } = frameGround(
      {
        left: Math.min(...boxes.map(({ x }) => x)) - 0.6,
        right: Math.max(...boxes.map(({ x, w }) => x + w)) + 0.6,
        top: Math.min(...boxes.map(({ y }) => y)) - 0.6,
        bottom: Math.max(...boxes.map(({ y, h }) => y + h)) + 0.6,
      },
      open / tall,
    )
    return { centre: focus, distance: (distance * Math.max(height, 1)) / tall }
  }

  lookAt({ centre, distance }: { centre: Ground; distance: number }, now: boolean) {
    if (this.panning) return
    const target = clampDistance(distance, this.aspect())
    const shift = this.shiftFrom(centre, target)
    const limits = viewLimits(target, this.aspect(), this.map.width, this.map.depth)
    const clamp = (at: number, [low, high]: number[]) => Math.min(high, Math.max(low, at))
    const goal = { x: clamp(centre.x + shift.x, limits.x), z: clamp(centre.z + shift.z, limits.z) }
    if (now) {
      this.distance = target
      this.focus = goal
      this.zoomTarget = null
      this.mode = { kind: 'free', velocity: STILL }
      return
    }
    this.mode = { kind: 'glide', left: { x: goal.x - this.focus.x, z: goal.z - this.focus.z } }
    this.zoomTarget = target
  }

  // A pan or pinch owns the camera until the pointer lets go: walking or Find me meanwhile does not take it over.
  follow() {
    if (this.mode.kind !== 'pan') this.mode = { kind: 'follow' }
  }

  findHero() {
    if (this.mode.kind === 'pan') return
    this.follow()
    this.zoomTarget = clampDistance(MEDIUM, this.aspect())
  }

  setAlongside(box: Box | null) {
    this.alongside = box && { box, distance: this.alongside?.distance ?? this.distance }
  }

  stopFollowing() {
    if (this.mode.kind === 'follow') this.mode = { kind: 'free', velocity: STILL }
  }

  panStart(clientX: number, clientY: number) {
    const grab = this.groundUnder(clientX, clientY)
    if (!grab) return
    this.zoomTarget = null
    this.mode = { kind: 'pan', grab, raw: { ...this.focus }, last: [this.focus.x, this.focus.z, performance.now()], velocity: STILL }
  }

  panMove(clientX: number, clientY: number) {
    const pan = this.mode
    if (pan.kind !== 'pan') return
    const under = this.groundUnder(clientX, clientY, pan.raw)
    if (!under) return
    pan.raw = { x: pan.raw.x + pan.grab.x - under.x, z: pan.raw.z + pan.grab.z - under.z }
    const now = performance.now()
    const dt = Math.max((now - pan.last[2]) / 1000, 0.004)
    const blend = Math.min(1, dt * 20)
    pan.velocity = {
      x: pan.velocity.x + ((pan.raw.x - pan.last[0]) / dt - pan.velocity.x) * blend,
      z: pan.velocity.z + ((pan.raw.z - pan.last[1]) / dt - pan.velocity.z) * blend,
    }
    pan.last = [pan.raw.x, pan.raw.z, now]
  }

  panEnd(fling: boolean) {
    const pan = this.mode
    if (pan.kind !== 'pan') return
    const flung = fling && performance.now() - pan.last[2] <= 80
    this.mode = { kind: 'free', velocity: flung ? pan.velocity : STILL }
    this.unsettled = true
  }

  zoomAt(clientX: number, clientY: number, ratio: number, frozen: boolean) {
    if (frozen) return
    const point = this.groundUnder(clientX, clientY)
    const next = clampDistance(this.distance * ratio, this.aspect())
    this.zoomTarget = null
    if (point) this.focus = zoomToward(this.focus, point, next / this.distance)
    if (this.mode.kind === 'pan') this.mode.raw = { ...this.focus }
    this.distance = next
    this.unsettled = true
  }

  // The pot a sheet is open for, or null once it closes. A sheet that rises over most of a phone screen moves the
  // view to that pot, centred above the sheet, and lowering or closing it brings the earlier view back.
  noteSheet(pot: Box | null) {
    this.sheetPot = pot
  }

  get panning() {
    return this.mode.kind === 'pan'
  }

  // An inset that arrives while a pot is held or a pan is under way waits until release, like a yard focus does.
  setInset(inset: ViewInset, frozen: boolean) {
    const { apply, waiting } = gateInset(frozen || this.panning, this.waiting, inset)
    this.waiting = waiting
    if (apply) this.placeInset(apply)
  }

  // A changed inset glides the view so the ground at the middle of the old uncovered area ends up at the middle of
  // the new one: what the owner was looking at stays in sight as a panel opens or closes.
  private placeInset(inset: ViewInset) {
    const first = Object.values(this.inset).every((side) => !side)
    const view = this.view()
    const tall = inset.bottom > view.height * TALL_SHEET
    if (tall && this.sheetPot && !this.beforeSheet) {
      this.beforeSheet = { focus: { ...this.focus }, distance: this.distance }
      this.inset = inset
      const { x, y, w, h } = this.sheetPot
      return this.lookAt(this.frame([{ x: x - 1.5, y: y - 1.5, w: w + 3, h: h + 3 }]), false)
    }
    if (!tall && this.beforeSheet) {
      const { focus, distance } = this.beforeSheet
      this.beforeSheet = null
      this.inset = inset
      if (this.mode.kind === 'follow') return
      this.mode = { kind: 'glide', left: { x: focus.x - this.focus.x, z: focus.z - this.focus.z } }
      this.zoomTarget = distance
      return
    }
    const middle = ({ left, right, top, bottom }: ViewInset) =>
      this.groundUnder(view.left + left + (view.width - left - right) / 2, view.top + top + (view.height - top - bottom) / 2)
    const before = middle(this.inset)
    const after = middle(inset)
    const matters = insetMatters(this.inset, inset, view.width, view.height, this.yardBoxes())
    this.inset = inset
    if (first && this.mode.kind !== 'follow' && this.mode.kind !== 'pan') return this.onFirstInset()
    if (!matters || !before || !after || this.mode.kind === 'follow' || this.mode.kind === 'pan') return
    const left = this.mode.kind === 'glide' ? this.mode.left : STILL
    this.mode = { kind: 'glide', left: { x: left.x + before.x - after.x, z: left.z + before.z - after.z } }
  }

  // Where each yard lies on screen now, for deciding whether a new HUD inset would cover one.
  private yardBoxes(): Box2[] {
    const { width, height } = this.view()
    const aspect = this.aspect()
    return this.map.yards.map(({ x, y, w, h }) => {
      const corners = [
        { x, z: y },
        { x: x + w, z: y },
        { x, z: y + h },
        { x: x + w, z: y + h },
      ].map((corner) => screenOf(corner, this.focus, this.distance, aspect, FOV))
      const xs = corners.map(([sx]) => ((sx + 1) / 2) * width)
      const ys = corners.map(([, sy]) => ((1 - sy) / 2) * height)
      return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
    })
  }

  // One frame. Returns true when the view has just come to rest after a pan, a fling or a zoom.
  step(dt: number, { frozen, hero }: StepInput) {
    if (!frozen && !this.panning && this.waiting) {
      const inset = this.waiting
      this.waiting = null
      this.placeInset(inset)
    }
    if (frozen) return false
    if (this.zoomTarget !== null) {
      this.distance = approach(this.distance, this.zoomTarget, dt, 4)
      if (Math.abs(this.distance - this.zoomTarget) < 0.05) this.zoomTarget = null
    }
    const aspect = this.aspect()
    const limits = viewLimits(this.distance, aspect, this.map.width, this.map.depth)
    const [left, right] = limits.x
    const [top, bottom] = limits.z
    const mode = this.mode
    if (mode.kind === 'pan') {
      const half = reach(this.distance, FOV, aspect)
      this.focus = {
        x: rubberBand(mode.raw.x, left, right, half.x * 0.15),
        z: rubberBand(mode.raw.z, top, bottom, half.z * 0.15),
      }
      return false
    }
    let velocity = STILL
    if (mode.kind === 'glide') {
      const share = 1 - Math.exp(-8 * dt)
      const step = { x: mode.left.x * share, z: mode.left.z * share }
      this.focus = { x: this.focus.x + step.x, z: this.focus.z + step.z }
      mode.left = { x: mode.left.x - step.x, z: mode.left.z - step.z }
      if (Math.abs(mode.left.x) + Math.abs(mode.left.z) <= 0.001) this.mode = { kind: 'free', velocity: STILL }
    } else if (mode.kind === 'follow') {
      let centre = hero
      if (this.alongside) {
        const goal = this.frame([around(hero), this.alongside.box])
        centre = goal.centre
        this.distance = approach(this.distance, clampDistance(Math.max(goal.distance, this.alongside.distance), aspect), dt, 4)
      }
      const shift = this.shiftFrom(this.focus)
      this.focus = { x: approach(this.focus.x, centre.x + shift.x, dt, 5), z: approach(this.focus.z, centre.z + shift.z, dt, 5) }
    } else {
      const coasted = coast(this.focus, mode.velocity, dt)
      this.focus = coasted.focus
      velocity = coasted.velocity
    }
    const held = { x: Math.min(right, Math.max(left, this.focus.x)), z: Math.min(bottom, Math.max(top, this.focus.z)) }
    if (held.x !== this.focus.x) velocity = { ...velocity, x: 0 }
    if (held.z !== this.focus.z) velocity = { ...velocity, z: 0 }
    this.focus = { x: approach(this.focus.x, held.x, dt, 12), z: approach(this.focus.z, held.z, dt, 12) }
    if (this.mode.kind !== 'free') return false
    this.mode.velocity = velocity
    if (!this.unsettled || Math.hypot(velocity.x, velocity.z) > REST_SPEED) return false
    this.unsettled = false
    return true
  }

  // The ground at the middle of the uncovered area.
  centre(): Ground {
    const shift = this.shiftFrom(this.focus)
    return { x: this.focus.x - shift.x, z: this.focus.z - shift.z }
  }
}
