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
  screenOf,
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

// The one box round all of these.
export const spanning = (boxes: Box[]): Box => {
  const x = Math.min(...boxes.map((box) => box.x))
  const y = Math.min(...boxes.map((box) => box.y))
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y }
}

// Everything the camera needs to show the same view again in a new scene.
export interface CameraView extends Placed {
  inset: ViewInset
}

// Boxes to frame, or how to find them where the screen's shape decides, as for the home view.
export type Boxes = Box[] | (() => Box[])
const boxesOf = (boxes: Boxes) => (typeof boxes === 'function' ? boxes() : boxes)

export const around = ({ x, z }: Ground): Box => ({ x: x - 0.5, y: z - 0.5, w: 1, h: 1 })

// This ground and a tile round it: a yard with its fence, as the home view and the yard switch frame it.
export const widened = ({ x, y, w, h }: Box): Box => ({ x: x - 1, y: y - 1, w: w + 2, h: h + 2 })

const STILL: Ground = { x: 0, z: 0 }
// How fast a flicked view slows: it coasts on a third as far as a scroll's friction of 4 would carry it.
const COAST = 12
const NO_INSET: ViewInset = { left: 0, right: 0, top: 0, bottom: 0 }
// Less open height than this, as under a phone sheet raised to full height, leaves no room to show anything in.
const OPEN_MIN_PX = 96
// How wide a sheet's pot shows on a phone at least.
const PICK_PX = 64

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
  private sheetPot: { box: Box; tall: number } | null = null
  // A sheet is open: no visit or walk chases the hero away from it, even once a pan or a zoom has made the view the
  // player's and `sheetPot` is gone. Only Find me takes the view back from under it.
  private sheetOpen = false
  private beforeSheet: (() => Placed) | null = null
  private beforeVisit: (() => Placed) | null = null
  private heldVisit = false
  private beforeMode: (() => Placed) | null = null
  // The framing the game last aimed the view at, asked again for a new screen shape, until the player moves the view.
  private resting: (() => Placed) | null = null
  // A passing framing, such as the opening shot's wide one, and the framing it gives way to, which is the view to come
  // back to while that passing one rests.
  private passing: { over: (() => Placed) | null; to: () => Placed } | null = null
  private size: { width: number; height: number } | null = null
  private map = { width: 1, depth: 1, yards: [] as Box[], walked: [] as number[] }

  constructor(private readonly view: () => Viewport) {}

  // `walked` is the south edge of the ground the gardener can walk, column by column.
  setMap(width: number, depth: number, yards: Box[], walked: number[] = []) {
    this.map = { width, depth, yards, walked }
  }

  aspect() {
    const { width, height } = this.view()
    return Math.max(width, 1) / Math.max(height, 1)
  }

  private clamp(distance: number) {
    return clampDistance(distance, this.aspect(), this.map.width, this.map.depth)
  }

  // Where the view may rest, with its centre over the column `x`.
  private limits(distance = this.distance, x = this.focus.x) {
    const { height } = this.view()
    const top = 1 - (2 * this.inset.top) / Math.max(height, 1)
    const { walked } = this.map
    const column = walked[Math.min(walked.length - 1, Math.max(0, Math.floor(x)))] ?? Infinity
    return viewLimits(distance, this.aspect(), this.map.width, this.map.depth, top, column)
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
    const x = hold(goal.x, this.limits(distance).x)
    return { goal, placed: { focus: { x, z: hold(goal.z, this.limits(distance, x).z) }, distance } }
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
  lookAt(boxes: Boxes, now: boolean, tall = 0) {
    this.aim(() => this.framing(boxesOf(boxes), tall), now)
  }

  // Shows these boxes whole however the screen is shaped, never closer than they fit: a tall phone goes past its
  // farthest zoom to fit a wide farm, and then shows past the world only beyond the far woods.
  overview(boxes: Boxes, now: boolean) {
    this.aim(() => {
      const { centre, distance } = this.frame(boxesOf(boxes))
      return this.placeAt(centre, Math.max(this.clamp(distance), distance)).placed
    }, now)
  }

  private aim(goal: () => Placed, now: boolean) {
    if (this.panning) return
    this.resting = goal
    if (!now) {
      this.mode = { kind: 'glide', goal }
      return
    }
    const { focus, distance } = goal()
    this.focus = focus
    this.distance = distance
    this.mode = { kind: 'free', velocity: STILL }
  }

  // A pan or pinch owns the camera until the pointer lets go: walking or Find me meanwhile does not take it over. While a
  // sheet is open the view stays on its piece instead of chasing the hero.
  follow() {
    if (this.panning || this.sheetOpen || this.mode.kind === 'follow') return
    this.wanted = this.mode.kind === 'glide' ? this.mode.goal().distance : this.distance
    this.mode = { kind: 'follow' }
    this.resting = null
  }

  // Find me stands well back from the nearest zoom: his whole figure, with the ground he stands on round him.
  findHero() {
    if (this.panning) return
    this.giveToPlayer()
    this.sheetOpen = false
    this.follow()
    this.wanted = this.clamp(2.5 * nearestFor(this.aspect()))
  }

  atLimit() {
    return { nearest: this.distance <= this.clamp(0) + 0.01, farthest: this.distance >= this.clamp(Infinity) - 0.01 }
  }

  snapshot(): CameraView {
    return { focus: { ...this.focus }, distance: this.distance, inset: this.inset }
  }

  // Shows a view an earlier scene had, as it was and at rest: a glide the new scene began before it, such as to a piece
  // waiting to be placed, ends here. The first inset after it is an ordinary one, not the opening.
  resume({ focus, distance, inset }: CameraView) {
    this.moveTo({ focus, distance })
    this.mode = { kind: 'free', velocity: STILL }
    this.resting = null
    this.inset = inset
  }

  // Landscaping keeps the middle of the view and eases to a yard's zoom: a square as wide as the longest side of the
  // yard nearest it, so a long, shallow yard on a wide screen does not bring the view down to a few tiles. The square
  // is framed in whatever the HUD leaves open as the glide goes, so the tray rising after it starts stays clear of it.
  yardZoom() {
    const centre = this.centre()
    const yard = this.nearest(this.map.yards)
    if (!yard) return
    const side = Math.max(yard.w, yard.h)
    const square = [{ x: centre.x - side / 2, y: centre.z - side / 2, w: side, h: side }]
    this.aim(() => this.place(centre, this.frame(square).distance), false)
  }

  // Arrange keeps the view it opened on, and leaving it glides back there, unless the player moved the view meanwhile.
  // A camera that has not yet drawn a frame, as when a scene starts in Arrange, has no view of its own to keep.
  holdView() {
    if (this.size) this.beforeMode ??= this.back()
  }

  releaseView() {
    const before = this.beforeMode
    this.beforeMode = null
    if (before) this.aim(before, false)
  }

  nearest<T extends Box>(boxes: T[], { x, z }: Ground = this.centre()): T | undefined {
    const away = (box: Box) => Math.hypot(box.x + box.w / 2 - x, box.y + box.h / 2 - z)
    return [...boxes].sort((a, b) => away(a) - away(b))[0]
  }

  setAlongside(box: Box | null, tall = 0) {
    this.alongside = box && { box, tall, distance: this.alongside?.distance ?? this.distance }
  }

  // A visit keeps the hero and his pot in view, by following or at once with reduced motion, unless a sheet is open.
  // The view from before the first of a run of visits comes back after the last, unless the player moves it meanwhile.
  visit(box: Box | null, tall: number, hero: Ground, now: boolean) {
    this.setAlongside(box, tall)
    this.heldVisit = !!box && this.sheetOpen
    if (!box || this.sheetOpen) return
    this.beforeVisit ??= this.back()
    if (now) this.lookAt([around(hero), box], true, tall)
    else this.follow()
  }

  endVisits(now: boolean) {
    const before = this.beforeVisit
    this.cancelVisits()
    if (before) this.aim(before, now)
  }

  cancelVisits() {
    this.setAlongside(null)
    this.beforeVisit = null
  }

  stopFollowing() {
    if (this.mode.kind === 'follow') this.mode = { kind: 'free', velocity: STILL }
  }

  panStart(clientX: number, clientY: number) {
    const grab = this.groundUnder(clientX, clientY)
    if (!grab) return
    this.mode = { kind: 'pan', grab, raw: { ...this.focus }, last: [this.focus.x, this.focus.z, performance.now()], velocity: STILL }
    this.giveToPlayer()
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
    this.giveToPlayer()
  }

  // The pot or piece a sheet is open for, and how tall it stands, or null once it closes. Opening one stops following.
  // While it or its top is hidden behind the sheet or the HUD, or on a phone too small to pick out, the view slides to
  // show it whole in the uncovered area. Closing the sheet slides back to the earlier view, zoom included. A visit the
  // sheet held back, as a round started from the phone's Today sheet, then follows on at that view's zoom and comes
  // back to it after the last visit.
  noteSheet(pot: Box | null, tall = 0) {
    const [before, wasOpen] = [this.beforeSheet, this.sheetOpen]
    this.sheetPot = pot && { box: pot, tall }
    this.sheetOpen = !!pot
    if (pot) {
      this.stopFollowing()
      return this.showSheetPot()
    }
    this.beforeSheet = null
    if (before) this.aim(before, false)
    if (!wasOpen || !this.alongside || !this.heldVisit) return
    this.heldVisit = false
    this.beforeVisit ??= this.back()
    this.follow()
    this.alongside.distance = this.wanted
  }

  // A sheet that leaves no open area has nowhere to show its piece, so the view holds still under it. On a phone the
  // view comes in until the piece is big enough to pick out, but no closer than shows it whole, plant and cover
  // included. Where the open strip is too short to show it whole in its middle, the view comes in and `showing` backs
  // it out to the nearest zoom that frames it whole.
  private showSheetPot() {
    if (!this.sheetPot || this.panning || this.closed) return
    const { box, tall } = this.sheetPot
    if (this.shows(box, this, tall) && !this.small(box)) return
    this.beforeSheet ??= this.back()
    const whole = (at: number) => this.shows(box, this.standing(box, tall, at), tall)
    let zoom = this.distance
    const closer = () => this.clamp(zoom * 0.95)
    while (zoom > this.clamp(0) && this.small(box, this.standing(box, tall, zoom)) && (whole(closer()) || !whole(zoom))) zoom = closer()
    this.aim(() => (whole(zoom) ? this.standing(box, tall, zoom) : this.showing(box, zoom, tall)), false)
  }

  // Where the view goes, at this distance, to show this ground and anything up to `tall` on it in the middle of the
  // uncovered area: the middle of the screen rows between its near edge and its far top.
  private standing({ x, y, w, h }: Box, tall: number, distance: number): Placed {
    let { placed } = this.placeAt({ x: x + w / 2, z: y + h / 2 }, distance)
    for (let pass = 0; pass < 3; pass++) {
      const row = (point: Ground & { y?: number }) => screenOf(point, placed.focus, distance, this.aspect())[1]
      const middle = (row({ x, z: y + h }) + row({ x, y: tall, z: y })) / 2
      const under = groundAt(placed.focus, distance, this.aspect(), [0, middle])
      if (!under) break
      placed = this.placeAt({ x: x + w / 2, z: under.z }, distance).placed
    }
    return placed
  }

  // Whether a sheet's pot shows too small to pick out from the pots beside it, as on a phone framing both yards.
  private small({ x, y, w, h }: Box, { focus, distance }: Placed = this) {
    if (this.aspect() >= 1) return false
    const across = (at: number) => screenOf({ x: at, z: y + h / 2 }, focus, distance, this.aspect())[0]
    return ((across(x + w) - across(x)) / 2) * this.view().width < PICK_PX
  }

  // Slides this ground into the uncovered area when it is hidden, at the same zoom unless it would not fit there, or
  // closer where the world's edge would keep it under the HUD.
  reveal(box: Box) {
    if (this.shows(box)) return
    const zoom = this.distance
    this.aim(() => this.showing(box, zoom), false)
  }

  // Where the view goes to show this ground, and anything up to `tall` on it, in the middle of the uncovered area: at
  // this zoom, farther if it would not fit, and where the world's edge keeps it under the HUD, just close enough to
  // show it and a tile round it, no closer than it fits.
  private showing(box: Box, zoom: number, tall = 0): Placed {
    const { centre, distance } = this.frame([box], tall)
    for (let at = this.clamp(Math.max(distance, zoom)); ; at = Math.max(this.clamp(distance), at * 0.95)) {
      const { placed } = this.placeAt(centre, at)
      if (at <= this.clamp(distance) || this.shows(widened(box), placed)) return placed
    }
  }

  // A pan, a pinch or Find me under a sheet, during a visit or in Arrange makes the view the player's: nothing
  // restores an earlier one.
  private giveToPlayer() {
    this.sheetPot = null
    this.beforeSheet = null
    this.beforeVisit = null
    this.heldVisit = false
    this.beforeMode = null
    this.resting = null
  }

  // The framing the one the view rests on now gives way to, so a sheet or Arrange opened over it comes back there.
  givesWayTo(boxes: Boxes) {
    this.passing = { over: this.resting, to: () => this.framing(boxesOf(boxes)) }
  }

  // The view to come back to after a sheet or a run of visits: the framing the view rests on or is easing to, or the
  // one a passing framing gives way to, asked again then, or else the view as it is.
  private back(): () => Placed {
    const here = { focus: { ...this.focus }, distance: this.distance }
    if (this.passing && this.passing.over === this.resting) return this.passing.to
    return this.resting ?? (() => here)
  }

  // Whether this ground, and anything up to `tall` on it, shows whole in the uncovered area, now or from another view.
  private shows({ x, y, w, h }: Box, { focus, distance }: Placed = this, tall = 0) {
    const { width, height } = this.view()
    const { left, right, top, bottom } = this.inset
    return [
      { x, z: y },
      { x: x + w, z: y },
      { x, z: y + h },
      { x: x + w, z: y + h },
    ].flatMap((corner) => [corner, { ...corner, y: tall }]).every((corner) => {
      const [across, up] = screenOf(corner, focus, distance, this.aspect())
      const [px, py] = [((across + 1) / 2) * width, ((1 - up) / 2) * height]
      return px >= left && px <= width - right && py >= top && py <= height - bottom
    })
  }

  get goal() {
    return this.resting
  }

  // A pan, a pinch or a tour owns the camera until it ends.
  get panning() {
    return this.mode.kind === 'pan' || this.mode.kind === 'tour'
  }

  // An authored move through these framings, which nothing else interrupts. It ends on its last stop.
  tour(tour: Tour) {
    this.mode = { kind: 'tour', tour, elapsed: 0 }
    this.resting = null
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
  // or closes, unless it would hide a sheet's pot; following and a glide use the new uncovered area. The first inset
  // frames again, at once, whatever the view rests on, such as the home view or a yard picked before the HUD measured.
  private placeInset(inset: ViewInset) {
    const first = Object.values(this.inset).every((side) => !side)
    this.inset = inset
    if (this.sheetPot) return this.showSheetPot()
    if (first && this.mode.kind === 'free' && this.resting) this.aim(this.resting, true)
  }

  // One frame. Returns true while the view is where the player or the gardener holds it: at rest, coasting or
  // following, not under a finger, in a glide or on a tour.
  step(dt: number, { frozen, hero }: StepInput) {
    this.resized()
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
      const x = settle(this.focus.x, mode.velocity.x, limits.x, dt, COAST)
      const z = settle(this.focus.z, mode.velocity.z, limits.z, dt, COAST)
      this.focus = { x: x.at, z: z.at }
      mode.velocity = { x: x.velocity, z: z.velocity }
    } else if (mode.kind === 'glide') {
      const { focus, distance } = mode.goal()
      this.focus = { x: approach(this.focus.x, focus.x, dt, 8), z: approach(this.focus.z, focus.z, dt, 8) }
      this.distance = approach(this.distance, distance, dt, 4)
      const left = Math.abs(focus.x - this.focus.x) + Math.abs(focus.z - this.focus.z)
      if (left <= 0.001 && Math.abs(distance - this.distance) < 0.01) {
        this.moveTo({ focus, distance })
        this.mode = { kind: 'free', velocity: STILL }
      }
    } else {
      const placed = this.following(hero)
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
    return this.mode.kind === 'free' || this.mode.kind === 'follow'
  }

  // A new screen shape eases a view at rest on a framing to that framing for the new shape. A view the player moved
  // stays where he left it.
  private resized() {
    const { width, height } = this.view()
    const was = this.size
    this.size = { width, height }
    if (!was || (was.width === width && was.height === height)) return
    if (this.mode.kind === 'free' && this.resting) this.mode = { kind: 'glide', goal: this.resting }
  }

  // Where following goes: to the hero, or on a visit to him and his pot together, or to the pot alone where the world's
  // edge would keep the two of them from showing it in the uncovered area.
  private following(hero: Ground): Placed {
    if (!this.alongside) return this.place(hero, this.wanted)
    const { box, tall, distance } = this.alongside
    const both = this.frame([around(hero), box], tall)
    const placed = this.place(both.centre, Math.max(both.distance, distance))
    return this.shows(box, placed) ? placed : this.showing(box, placed.distance, tall)
  }

  private get closed() {
    const { height } = this.view()
    return height - this.inset.top - this.inset.bottom < OPEN_MIN_PX
  }

  // The ground at the middle of the uncovered area, or of the view when nothing is left uncovered.
  centre(): Ground {
    if (this.closed) return { ...this.focus }
    const shift = this.shiftFrom(this.focus)
    return { x: this.focus.x - shift.x, z: this.focus.z - shift.z }
  }
}
