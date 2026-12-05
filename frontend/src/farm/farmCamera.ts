import type { ViewInset } from './bridge'
import { gateInset } from './edit'
import {
  approach,
  clampDistance,
  frameGround,
  GIVE,
  type Ground,
  groundAt,
  hold,
  nearestFor,
  rubberBand,
  settle,
  viewLimits,
  zoomToward,
} from './follow'
import { type Placed, type Tour, tourAt, tourEnd } from './tour'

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

// What the camera is doing. A held pot (`frozen`), a pot sheet and the HUD inset are separate, orthogonal state. A
// glide asks where it is going every frame, so a panel that moves meanwhile still lands the view in the open area.
export type CameraMode =
  | { kind: 'free'; velocity: Ground }
  | { kind: 'follow' }
  | { kind: 'pan'; grab: Ground; raw: Ground; last: [number, number, number]; velocity: Ground }
  | { kind: 'glide'; goal: () => Placed }
  | { kind: 'tour'; tour: Tour; elapsed: number }

// The ground these boxes cover, with a little margin round them.
export const groundBox = (boxes: Box[]) => ({
  left: Math.min(...boxes.map(({ x }) => x)) - 0.6,
  right: Math.max(...boxes.map(({ x, w }) => x + w)) + 0.6,
  top: Math.min(...boxes.map(({ y }) => y)) - 0.6,
  bottom: Math.max(...boxes.map(({ y, h }) => y + h)) + 0.6,
})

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
  // A box that following keeps in view beside the hero, such as the pot a quest visit walks him to, how tall the two
  // stand, and the distance the view had when the first was set: following zooms out as far as both need, and back in
  // no closer than that, nor than shows them whole.
  alongside: { box: Box; tall: number; distance: number } | null = null
  // The zoom following keeps when no visit asks for more.
  private wanted = 20
  private waiting: ViewInset | null = null
  private kept: Box | null = null
  private sheetPot: Box | null = null
  private beforeSheet: Placed | null = null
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

  // Where the view goes to show `centre` in the middle of the uncovered area, stopping short of the world's edge. A
  // zoom the owner chose is kept as it is. A framing zoom may come closer, down to `nearest`, when the edge would keep
  // `centre` out of the middle: the farthest zoom of a tall phone has no room left to move into the ground.
  private place(centre: Ground, distance: number, nearest = distance): Placed {
    for (let at = this.clamp(distance); ; at = Math.max(this.clamp(nearest), at * 0.95)) {
      const { goal, placed } = this.placeAt(centre, at)
      const off = Math.hypot(placed.focus.x - goal.x, placed.focus.z - goal.z)
      if (at <= this.clamp(nearest) || off < 0.3) return placed
    }
  }

  private placeAt(centre: Ground, distance: number) {
    const shift = this.shiftFrom(centre, distance)
    const goal = { x: centre.x + shift.x, z: centre.z + shift.z }
    const limits = this.limits(distance)
    return { goal, placed: { focus: { x: hold(goal.x, limits.x), z: hold(goal.z, limits.z) }, distance } }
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

  // The camera that shows these boxes, and anything up to `tall` standing on them, whole inside the part of the view the
  // HUD leaves uncovered.
  frame(boxes: Box[], tall = 0) {
    const { width, height } = this.view()
    const cover = this.inset
    const open = Math.max(width - cover.left - cover.right, 1)
    const high = Math.max(height - cover.top - cover.bottom, 1)
    const { focus, distance } = frameGround(groundBox(boxes), open / high, tall)
    return { centre: focus, distance: (distance * Math.max(height, 1)) / high }
  }

  // Where the view goes to show these boxes whole in the uncovered area.
  framing(boxes: Box[], tall = 0): Placed {
    const { centre, distance } = this.frame(boxes, tall)
    return this.place(centre, distance, 0)
  }

  // Shows these boxes whole in the uncovered area, at once or by a glide.
  lookAt(boxes: Box[], now: boolean, tall = 0) {
    this.aim(() => this.framing(boxes, tall), now)
  }

  // Shows these boxes whole however the screen is shaped, never closer than they fit: a tall phone goes past its
  // farthest zoom to fit a wide farm, and then shows past the world only beyond the far woods.
  overview(boxes: Box[], now: boolean) {
    this.aim(() => {
      const { centre, distance } = this.frame(boxes)
      return this.placeAt(centre, Math.max(this.clamp(distance), distance)).placed
    }, now)
  }

  private aim(goal: () => Placed, now: boolean) {
    if (this.panning) return
    if (!now) {
      this.mode = { kind: 'glide', goal }
      return
    }
    const { focus, distance } = goal()
    this.focus = focus
    this.distance = distance
    this.mode = { kind: 'free', velocity: STILL }
  }

  // A pan or pinch owns the camera until the pointer lets go: walking or Find me meanwhile does not take it over.
  follow() {
    if (this.panning || this.mode.kind === 'follow') return
    this.wanted = this.mode.kind === 'glide' ? this.mode.goal().distance : this.distance
    this.mode = { kind: 'follow' }
  }

  // Find me stands well back from the nearest zoom: his whole figure, with the ground he stands on round him.
  findHero() {
    if (this.panning) return
    this.follow()
    this.wanted = this.clamp(2.5 * nearestFor(this.aspect()))
  }

  atLimit() {
    return { nearest: this.distance <= this.clamp(0) + 0.01, farthest: this.distance >= this.clamp(Infinity) - 0.01 }
  }

  // A box the view keeps framed in the uncovered area as the HUD around it changes, such as the yard being arranged.
  keep(box: Box | null, now = false) {
    this.kept = box
    if (box) this.lookAt([box], now)
  }

  setAlongside(box: Box | null, tall = 0) {
    this.alongside = box && { box, tall, distance: this.alongside?.distance ?? this.distance }
  }

  stopFollowing() {
    if (this.mode.kind === 'follow') this.mode = { kind: 'free', velocity: STILL }
  }

  panStart(clientX: number, clientY: number) {
    const grab = this.groundUnder(clientX, clientY)
    if (!grab) return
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
    if (this.mode.kind === 'glide') this.mode = { kind: 'free', velocity: STILL }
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

  // A pan, a pinch or a tour owns the camera until it ends.
  get panning() {
    return this.mode.kind === 'pan' || this.mode.kind === 'tour'
  }

  // An authored move through these framings, which nothing else interrupts. It ends on its last stop.
  tour(tour: Tour) {
    this.mode = { kind: 'tour', tour, elapsed: 0 }
    this.moveTo(tourAt(tour, 0))
  }

  private moveTo({ focus, distance }: Placed) {
    this.focus = focus
    this.distance = distance
  }

  endTour() {
    if (this.mode.kind !== 'tour') return
    this.moveTo(tourEnd(this.mode.tour))
    this.mode = { kind: 'free', velocity: STILL }
  }

  get touring() {
    return this.mode.kind === 'tour'
  }

  // An inset that arrives while a pot is held or a pan is under way waits until release, like a yard focus does.
  setInset(inset: ViewInset, frozen: boolean) {
    const { apply, waiting } = gateInset(frozen || this.panning, this.waiting, inset)
    this.waiting = waiting
    if (apply) this.placeInset(apply)
  }

  // The inset is the whole of what covers the view, panels included. A view at rest stays where it is as a panel opens
  // or closes; following, a glide, the kept yard and a pot sheet's pot use the new uncovered area.
  private placeInset(inset: ViewInset) {
    const first = Object.values(this.inset).every((side) => !side)
    const covered = inset.bottom > this.view().height * TALL_SHEET || (inset.right > 0 && this.mode.kind !== 'follow')
    this.inset = inset
    if (covered && this.sheetPot) {
      this.beforeSheet ??= { focus: { ...this.focus }, distance: this.distance }
      const { x, y, w, h } = this.sheetPot
      return this.lookAt([{ x: x - 1.5, y: y - 1.5, w: w + 3, h: h + 3 }], false)
    }
    if (!covered && this.beforeSheet) {
      const before = this.beforeSheet
      this.beforeSheet = null
      if (this.mode.kind !== 'follow') this.mode = { kind: 'glide', goal: () => before }
      return
    }
    if (first && this.mode.kind !== 'follow' && this.mode.kind !== 'pan') return this.onFirstInset()
    if (this.kept && this.mode.kind !== 'pan') this.lookAt([this.kept], false)
  }

  // One frame. Returns true when the view has just come to rest after a pan, a fling or a zoom.
  step(dt: number, { frozen, hero }: StepInput) {
    if (!frozen && !this.panning && this.waiting) {
      const inset = this.waiting
      this.waiting = null
      this.placeInset(inset)
    }
    if (frozen) return false
    const limits = this.limits()
    const mode = this.mode
    if (mode.kind === 'tour') {
      mode.elapsed += dt
      if (mode.elapsed >= mode.tour.seconds) this.endTour()
      else this.moveTo(tourAt(mode.tour, mode.elapsed))
      return false
    }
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
      const { focus, distance } = mode.goal()
      this.focus = { x: approach(this.focus.x, focus.x, dt, 8), z: approach(this.focus.z, focus.z, dt, 8) }
      this.distance = approach(this.distance, distance, dt, 4)
      const left = Math.abs(focus.x - this.focus.x) + Math.abs(focus.z - this.focus.z)
      if (left <= 0.001 && Math.abs(distance - this.distance) < 0.01) this.mode = { kind: 'free', velocity: STILL }
    } else {
      const goal = this.alongside
        ? this.frame([around(hero), this.alongside.box], this.alongside.tall)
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
