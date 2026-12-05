import type { ViewInset } from './bridge'
import { type Box2, gateInset, insetMatters } from './edit'
import {
  approach,
  clampDistance,
  FOV,
  frameGround,
  GIVE,
  type Ground,
  groundAt,
  hold,
  MEDIUM,
  nearestFor,
  reach,
  rubberBand,
  screenOf,
  settle,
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
  // The zoom following keeps, which it comes back to after coming closer to show the gardener beside a world edge.
  private wanted = 20
  private waiting: ViewInset | null = null
  private kept: Box | null = null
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

  private clamp(distance: number) {
    return clampDistance(distance, this.aspect(), this.map.width, this.map.depth)
  }

  private limits(distance = this.distance) {
    return viewLimits(distance, this.aspect(), this.map.width, this.map.depth)
  }

  // Where the view goes to show `centre` in the middle of the uncovered area. Near the world's edge it stops short so
  // the screen never shows past the world, and when that would leave `centre` outside the middle of the uncovered area
  // it comes closer, down to the nearest zoom, until it shows there.
  private place(centre: Ground, distance: number) {
    const { width, height } = this.view()
    const { left, right, top, bottom } = this.inset
    const open = { x: (width - left - right) / width, z: (height - top - bottom) / height }
    const nearest = this.clamp(nearestFor(this.aspect()))
    for (let at = this.clamp(distance); ; at = Math.max(nearest, at * 0.92)) {
      const shift = this.shiftFrom(centre, at)
      const goal = { x: centre.x + shift.x, z: centre.z + shift.z }
      const limits = this.limits(at)
      const focus = { x: hold(goal.x, limits.x), z: hold(goal.z, limits.z) }
      const half = reach(at, FOV, this.aspect())
      const off = { x: Math.abs(focus.x - goal.x) / (half.x * open.x), z: Math.abs(focus.z - goal.z) / (half.z * open.z) }
      if (at <= nearest || Math.max(off.x, off.z) <= 0.3) return { focus, distance: at }
    }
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

  // A yard filling the uncovered area. A yard wider than that area, as on a portrait phone, shows at full depth with
  // its sides cropped around the pots in it, rather than shrunk to a strip with empty ground above and below.
  fill(yard: Box, pots: Box[]) {
    const whole = this.frame([yard])
    if (this.aspect() >= 1) return whole
    const strip = this.frame([{ ...yard, w: 1, x: yard.x + yard.w / 2 - 0.5 }])
    if (whole.distance <= strip.distance) return whole
    const { width } = this.view()
    const half = (reach(strip.distance, FOV, this.aspect()).x * (width - this.inset.left - this.inset.right)) / width
    const shown = pots.length ? pots : [yard]
    const left = Math.min(...shown.map(({ x }) => x))
    const right = Math.max(...shown.map(({ x, w }) => x + w))
    const middle = hold((left + right) / 2, [yard.x - 0.6 + half, yard.x + yard.w + 0.6 - half])
    return { centre: { x: middle, z: strip.centre.z }, distance: strip.distance }
  }

  lookAt({ centre, distance }: { centre: Ground; distance: number }, now: boolean) {
    if (this.panning) return
    const { focus: goal, distance: target } = this.place(centre, distance)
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
    if (this.mode.kind === 'pan' || this.mode.kind === 'follow') return
    this.wanted = this.zoomTarget ?? this.distance
    this.zoomTarget = null
    this.mode = { kind: 'follow' }
  }

  findHero() {
    if (this.mode.kind === 'pan') return
    this.follow()
    this.wanted = this.clamp(MEDIUM)
  }

  // A box the view keeps framed in the uncovered area as the HUD around it changes, such as the yard being arranged.
  keep(box: Box | null, now = false) {
    this.kept = box
    if (box) this.lookAt(this.frame([box]), now)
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

  // A pinch zooms about the ground between the fingers. During a pan or pinch it moves the pan's own, unbounded centre,
  // since several pointer moves can arrive before a frame redraws the bounded one.
  zoomAt(clientX: number, clientY: number, ratio: number, frozen: boolean) {
    if (frozen) return
    const pan = this.mode.kind === 'pan' ? this.mode : null
    const from = pan ? pan.raw : this.focus
    const point = this.groundUnder(clientX, clientY, from)
    const next = this.clamp(this.distance * ratio)
    this.zoomTarget = null
    const to = point ? zoomToward(from, point, next / this.distance) : from
    if (pan) pan.raw = to
    else this.focus = to
    this.distance = next
    this.wanted = next
    this.unsettled = true
  }

  // The pot a sheet is open for, or null once it closes. A sheet that rises over most of a phone screen, or one beside
  // the view while the camera is not following the gardener, moves the view to that pot in the uncovered area, and
  // lowering or closing it brings the earlier view back.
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
    const covered = inset.bottom > view.height * TALL_SHEET || (inset.right > 0 && this.mode.kind !== 'follow')
    if (covered && this.sheetPot) {
      this.beforeSheet ??= { focus: { ...this.focus }, distance: this.distance }
      this.inset = inset
      const { x, y, w, h } = this.sheetPot
      return this.lookAt(this.frame([{ x: x - 1.5, y: y - 1.5, w: w + 3, h: h + 3 }]), false)
    }
    if (!covered && this.beforeSheet) {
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
    if (this.kept && this.mode.kind !== 'pan') return this.lookAt(this.frame([this.kept]), false)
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
    const limits = this.limits()
    const mode = this.mode
    if (mode.kind === 'pan') {
      this.focus = { x: rubberBand(mode.raw.x, ...limits.x, GIVE), z: rubberBand(mode.raw.z, ...limits.z, GIVE) }
      return false
    }
    if (mode.kind === 'free') {
      const x = settle(this.focus.x, mode.velocity.x, limits.x, dt)
      const z = settle(this.focus.z, mode.velocity.z, limits.z, dt)
      this.focus = { x: x.at, z: z.at }
      mode.velocity = { x: x.velocity, z: z.velocity }
    } else if (mode.kind === 'glide') {
      const share = 1 - Math.exp(-8 * dt)
      const step = { x: mode.left.x * share, z: mode.left.z * share }
      this.focus = { x: this.focus.x + step.x, z: this.focus.z + step.z }
      mode.left = { x: mode.left.x - step.x, z: mode.left.z - step.z }
      if (Math.abs(mode.left.x) + Math.abs(mode.left.z) <= 0.001) this.mode = { kind: 'free', velocity: STILL }
    } else {
      const goal = this.alongside
        ? this.frame([around(hero), this.alongside.box])
        : { centre: hero, distance: this.wanted }
      const placed = this.place(goal.centre, Math.max(goal.distance, this.alongside?.distance ?? 0))
      this.distance = approach(this.distance, placed.distance, dt, 4)
      const { focus } = placed
      this.focus = { x: approach(this.focus.x, focus.x, dt, 5), z: approach(this.focus.z, focus.z, dt, 5) }
    }
    const rest = this.limits()
    const bound = (at: number, range: [number, number]) => {
      const held = hold(at, range)
      return Math.min(held + GIVE, Math.max(held - GIVE, at))
    }
    this.focus = { x: bound(this.focus.x, rest.x), z: bound(this.focus.z, rest.z) }
    if (this.mode.kind !== 'free' || !this.unsettled) return false
    const { velocity } = this.mode
    const { x, z } = this.focus
    const outside = Math.hypot(hold(x, rest.x) - x, hold(z, rest.z) - z)
    if (Math.hypot(velocity.x, velocity.z) > REST_SPEED || outside > 0.01) return false
    this.unsettled = false
    return true
  }

  // The ground at the middle of the uncovered area.
  centre(): Ground {
    const shift = this.shiftFrom(this.focus)
    return { x: this.focus.x - shift.x, z: this.focus.z - shift.z }
  }
}
