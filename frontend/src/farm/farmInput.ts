import { type Action, keyName } from '../controls/bindings'
import { actionFor, reachedByTab } from '../controls'
import { bridge, type CellRect } from './bridge'
import { HOLD_MS, isTap, TAP_SLOP } from './edit'
import type { Direction, Point } from './grid'
import type { Stroke } from './landscape'
import type { GatherSpot } from '../workshop/gather'

export const LONG_PRESS_MS = 400
// A pinch zooms by the fingers' spread ratio softened by `gain`: a short spread from fingers close together is a step in,
// and one full spread across a phone still crosses the whole range. One move zooms by a factor of `step` at most, in or
// out, and owes the rest to the moves after it, so a jumpy reading never leaps and spreading out and back returns.
const PINCH = { gain: 0.8, step: Math.log(1.15) }

// What a press can pick up: a pot anywhere, and a placed decoration in Arrange.
export type Thing = { kind: 'pot' | 'decoration'; id: number }

// A placed lamp piece outside Arrange, and whether it is switched on.
export type Lamp = { id: number; lit: boolean }

export type Drop =
  | { kind: 'moved'; thing: Thing; x: number; y: number }
  | { kind: 'refused'; thing: Thing; reason: 'outside' | 'occupied' }
  | { kind: 'cancelled' }

// What the scene does for the controller. The controller decides what a pointer means; the scene draws it.
export interface Surface {
  thingUnder(x: number, y: number): Thing | null
  tileUnder(x: number, y: number): Point | null
  plantable(tile: Point): boolean
  visitorUnder(x: number, y: number): { slot: number; key: string } | null
  gatherUnder(x: number, y: number): GatherSpot | null
  buildingUnder(x: number, y: number): boolean
  lampUnder(x: number, y: number): Lamp | null
  hover(potId: number | null): void
  aim(x: number, y: number): void
  grabPreview(x: number, y: number): boolean
  steer(x: number, y: number): void
  setCursor(cursor: string): void
  capture(pointerId: number): void
  lift(thing: Thing, x: number, y: number): boolean
  dragLift(x: number, y: number): void
  drop(commit: boolean): Drop
  beginSelect(tile: Point): boolean
  dragSelect(x: number, y: number): void
  endSelect(commit: boolean): ({ areaId: number } & CellRect) | null
  clearMark(): void
  brushing(): boolean
  beginStroke(x: number, y: number): void
  dragStroke(x: number, y: number): void
  endStroke(commit: boolean): Stroke | null
  panStart(x: number, y: number): void
  panMove(x: number, y: number): void
  panEnd(fling: boolean): void
  zoomAt(x: number, y: number, ratio: number): void
  tap(x: number, y: number): void
  enterEdit(): void
  press(key: Direction): void
  release(key?: Direction): void
}

export type Gesture =
  | { kind: 'idle' }
  | { kind: 'press'; id: number; x: number; y: number; at: number; thing: Thing | null; tile: Point | null; timer: number }
  | { kind: 'pan'; id: number; menu?: { x: number; y: number; at: number } }
  | { kind: 'pinch'; spread: number; owed: number }
  | { kind: 'lift'; id: number; thing: Thing }
  | { kind: 'select'; id: number }
  | { kind: 'stroke'; id: number }
  | { kind: 'steer'; id: number }

const IDLE: Gesture = { kind: 'idle' }

const MOVES: Partial<Record<Action, Direction>> = { up: 'up', down: 'down', left: 'left', right: 'right' }

export const keyOf = (event: KeyboardEvent) => {
  const action = actionFor(event)
  return action && MOVES[action]
}

// Keys typed into a field, inside an open sheet, menu or radio group, or with a modifier belong to the page, not the hero.
const TAKEN =
  'input, textarea, select, [contenteditable], [role="dialog"], [role="menu"], [role="listbox"], [role="radiogroup"]'
export const forHero = (event: KeyboardEvent) =>
  !event.defaultPrevented &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.altKey &&
  !(event.target instanceof Element && event.target.closest(TAKEN))

// Space and Enter on a button he went to with Tab press the button; any other interact key, one pressed over the
// game, or one on a button a click or a closing sheet left focused, acts on what the gardener faces.
const PRESSABLE = 'button, a[href], summary, [role="button"], [role="switch"], [role="tab"], [role="checkbox"]'
export const forInteract = (event: KeyboardEvent) =>
  !event.repeat &&
  actionFor(event) === 'interact' &&
  forHero(event) &&
  !(
    (event.key === ' ' || event.key === 'Enter') &&
    event.target instanceof Element &&
    event.target.closest(PRESSABLE) &&
    reachedByTab(event.target)
  )

// The walk keys held down, each remembered as the physical key it is: with Option or Shift down, a key's release
// reports another character than its press did. He walks a direction until every key held for it is let go.
export function walkKeys(hero: Pick<Surface, 'press' | 'release'>) {
  const held = new Map<string, Direction>()
  const idOf = (event: KeyboardEvent) => event.code || keyName(event.key)
  const letGo = (id: string) => {
    const key = held.get(id)
    if (!key) return
    held.delete(id)
    if (![...held.values()].includes(key)) hero.release(key)
  }
  // A window that loses focus never hears its keys let go, and on a Mac neither does one whose key is let go while
  // Cmd is down.
  const letGoAll = () => {
    held.clear()
    hero.release()
  }
  return {
    down(event: KeyboardEvent) {
      const key = keyOf(event)
      if (!key || !forHero(event)) return
      event.preventDefault()
      const id = idOf(event)
      if (held.get(id) !== key) letGo(id)
      held.set(id, key)
      hero.press(key)
    },
    up(event: KeyboardEvent) {
      if (event.key === 'Meta') letGoAll()
      else letGo(idOf(event))
    },
    blur: letGoAll,
  }
}

export function createInput(surface: Surface, editing = false) {
  let gesture: Gesture = IDLE
  const keys = walkKeys(surface)
  const touches = new Map<number, { x: number; y: number }>()

  const middle = () => {
    const [a, b] = [...touches.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) }
  }
  // A pinch is measured between the first two fingers down, so it starts over from them whenever that pair changes:
  // the view stays where it is, and the next move zooms from their spread, not the old pair's.
  const pinch = (): Gesture => {
    surface.panEnd(false)
    const centre = middle()
    surface.panStart(centre.x, centre.y)
    return { kind: 'pinch', spread: centre.spread, owed: 0 }
  }
  const leave = () => {
    surface.hover(null)
    surface.setCursor('')
  }

  // Lets go of a press, a held pot, a selection or a stroke without acting on it. A pan or a pinch is left alone.
  const cancelHeld = () => {
    if (gesture.kind === 'press') window.clearTimeout(gesture.timer)
    if (gesture.kind === 'lift') surface.drop(false)
    if (gesture.kind === 'select') surface.endSelect(false)
    if (gesture.kind === 'stroke') surface.endStroke(false)
    if (['press', 'lift', 'select', 'stroke'].includes(gesture.kind)) gesture = IDLE
  }

  const startLift = (id: number, thing: Thing, x: number, y: number) => {
    gesture = IDLE
    if (!surface.lift(thing, x, y)) return false
    gesture = { kind: 'lift', id, thing }
    surface.capture(id)
    return true
  }

  // Held still on a pot outside Arrange, the press offers to gather from a pot in flower; on any other pot it becomes a
  // lift: the scene goes into Arrange itself, tells the page, and the same finger or button keeps dragging the pot.
  const longPress = (id: number, thing: Thing, x: number, y: number) => {
    if (gesture.kind !== 'press' || gesture.id !== id || editing || thing.kind !== 'pot') return false
    gesture = IDLE
    if (offerGather(x, y)) return false
    editing = true
    leave()
    surface.enterEdit()
    bridge.emit('pot-long-press', thing.id)
    return startLift(id, thing, x, y)
  }

  const report = (drop: Drop) => {
    if (drop.kind === 'cancelled') return
    const { thing } = drop
    if (drop.kind === 'moved' && thing.kind === 'pot') bridge.emit('move-pot', { potId: thing.id, x: drop.x, y: drop.y })
    if (drop.kind === 'moved' && thing.kind === 'decoration')
      bridge.emit('move-decoration', { id: thing.id, x: drop.x, y: drop.y })
    if (drop.kind === 'refused' && thing.kind === 'pot')
      bridge.emit('move-pot-refused', { potId: thing.id, reason: drop.reason })
    if (drop.kind === 'refused' && thing.kind === 'decoration') bridge.emit('move-decoration-refused', thing.id)
  }
  // A right-click or long press on a pot in flower, or on a sown meadow in bloom, offers to gather flowers there.
  function offerGather(x: number, y: number) {
    const spot = surface.gatherUnder(x, y)
    if (spot) bridge.emit('gather-offer', { ...spot, x, y })
    return spot !== null
  }

  // A right-click, or a finger held still outside Arrange, offers to watch a visitor there, switches the lamp under it
  // off or on, offers to gather where something is in flower, and on open ground offers a plant for that spot.
  const quickAdd = (x: number, y: number) => {
    const visitor = surface.visitorUnder(x, y)
    if (visitor) return bridge.emit('visitor-menu', { ...visitor, x, y })
    const lamp = surface.lampUnder(x, y)
    if (lamp) return bridge.emit('switch-lamp', { id: lamp.id, lit: !lamp.lit })
    if (!editing && offerGather(x, y)) return
    const tile = surface.tileUnder(x, y)
    if (tile) bridge.emit('quick-add', { tile, x, y, fits: surface.plantable(tile) })
  }
  const holdToAdd = (id: number, x: number, y: number) => {
    if (gesture.kind !== 'press' || gesture.id !== id) return
    gesture = IDLE
    quickAdd(x, y)
  }

  const select = (commit: boolean) => {
    const picked = surface.endSelect(commit)
    if (picked) bridge.emit('select-cells', picked)
  }
  const lay = (commit: boolean) => {
    const stroke = surface.endStroke(commit)
    if (stroke) bridge.emit('landscape-stroke', stroke)
  }

  function down(event: PointerEvent) {
    const { clientX: x, clientY: y, pointerId: id } = event
    touches.set(id, { x, y })
    if (touches.size === 2) {
      cancelHeld()
      gesture = pinch()
      return
    }
    if (touches.size > 2) return
    surface.capture(id)
    if (event.button === 2) {
      surface.panStart(x, y)
      gesture = { kind: 'pan', id, menu: { x, y, at: event.timeStamp } }
      return
    }
    if (event.button !== 0 || (editing && gesture.kind !== 'idle')) return
    if (!editing && surface.grabPreview(x, y)) {
      gesture = { kind: 'steer', id }
      return
    }
    // With a landscaping swatch in hand one finger paints, from the moment it touches; two still move the view.
    if (editing && surface.brushing()) {
      gesture = { kind: 'stroke', id }
      return surface.beginStroke(x, y)
    }
    const thing = surface.thingUnder(x, y)
    if (editing) surface.clearMark()
    const hold = !editing ? LONG_PRESS_MS : event.pointerType === 'touch' ? HOLD_MS : null
    const timer =
      thing !== null && hold !== null
        ? window.setTimeout(() => (editing ? startLift(id, thing, x, y) : longPress(id, thing, x, y)), hold)
        : thing === null && !editing && event.pointerType === 'touch'
          ? window.setTimeout(() => holdToAdd(id, x, y), LONG_PRESS_MS)
          : 0
    gesture = { kind: 'press', id, x, y, at: event.timeStamp, thing, tile: editing ? surface.tileUnder(x, y) : null, timer }
  }

  function move(event: PointerEvent) {
    const { clientX: x, clientY: y, pointerId: id } = event
    if (touches.has(id)) touches.set(id, { x, y })
    if (gesture.kind === 'pinch') {
      if (touches.size < 2) return
      const centre = middle()
      const owed = gesture.owed + PINCH.gain * Math.log(gesture.spread / Math.max(centre.spread, 1))
      const step = Math.min(Math.max(owed, -PINCH.step), PINCH.step)
      surface.zoomAt(centre.x, centre.y, Math.exp(step))
      surface.panMove(centre.x, centre.y)
      gesture.spread = centre.spread
      gesture.owed = owed - step
      return
    }
    if (gesture.kind === 'pan' && gesture.id === id) return surface.panMove(x, y)
    if (gesture.kind === 'lift' && gesture.id === id) return surface.dragLift(x, y)
    if (gesture.kind === 'select' && gesture.id === id) return surface.dragSelect(x, y)
    if (gesture.kind === 'stroke' && gesture.id === id) return surface.dragStroke(x, y)
    if (gesture.kind === 'steer' && gesture.id === id) return surface.steer(x, y)
    if (gesture.kind === 'press' && gesture.id === id) {
      const press = gesture
      if (Math.hypot(x - press.x, y - press.y) < TAP_SLOP) return
      window.clearTimeout(press.timer)
      if (!editing && press.thing?.kind === 'pot' && event.pointerType === 'mouse') {
        if (longPress(id, press.thing, press.x, press.y)) surface.dragLift(x, y)
        return
      }
      gesture = IDLE
      if (!editing) {
        surface.panStart(press.x, press.y)
        surface.panMove(x, y)
        gesture = { kind: 'pan', id }
        surface.setCursor('grabbing')
      } else if (press.thing) {
        if (startLift(id, press.thing, press.x, press.y)) surface.dragLift(x, y)
      } else if (press.tile && surface.beginSelect(press.tile)) {
        gesture = { kind: 'select', id }
        surface.capture(id)
        surface.dragSelect(x, y)
      }
      return
    }
    if (gesture.kind === 'idle' && event.pointerType === 'mouse' && !touches.size) {
      const thing = surface.thingUnder(x, y)
      surface.hover(thing?.kind === 'pot' ? thing.id : null)
      surface.aim(x, y)
      if (editing && surface.brushing()) surface.setCursor('crosshair')
      else if (thing) surface.setCursor(editing ? 'grab' : 'pointer')
      else surface.setCursor(surface.buildingUnder(x, y) ? 'pointer' : 'grab')
    }
  }

  function up(event: PointerEvent, commit: boolean) {
    const { clientX: x, clientY: y, pointerId: id } = event
    if (!touches.delete(id)) return
    const current = gesture
    if (current.kind === 'pinch') {
      if (touches.size >= 2) gesture = pinch()
      else {
        gesture = IDLE
        surface.panEnd(false)
      }
      return
    }
    if (!('id' in current) || current.id !== id) return
    gesture = IDLE
    if (current.kind === 'pan') {
      surface.setCursor('grab')
      const { menu } = current
      if (commit && menu && isTap(x - menu.x, y - menu.y, event.timeStamp - menu.at)) {
        surface.panEnd(false)
        return quickAdd(x, y)
      }
      return surface.panEnd(commit)
    }
    if (current.kind === 'lift') return report(surface.drop(commit))
    if (current.kind === 'select') return select(commit)
    if (current.kind === 'stroke') return lay(commit)
    if (current.kind === 'steer') return
    window.clearTimeout(current.timer)
    if (!commit || !isTap(x - current.x, y - current.y, event.timeStamp - current.at)) return
    if (!editing) return surface.tap(x, y)
    if (current.thing?.kind === 'pot') return bridge.emit('open-pot', current.thing.id)
    if (current.thing) return bridge.emit('open-decoration', current.thing.id)
    if (current.tile && surface.beginSelect(current.tile)) select(true)
  }

  return {
    get gesture() {
      return gesture
    },
    get editing() {
      return editing
    },
    down,
    move,
    up: (event: PointerEvent) => up(event, true),
    cancel: (event: PointerEvent) => up(event, false),
    leave,
    wheel(event: WheelEvent) {
      event.preventDefault()
      surface.zoomAt(event.clientX, event.clientY, Math.exp(event.deltaY * 0.0015))
    },
    keyDown: keys.down,
    keyUp: keys.up,
    blur: keys.blur,
    setEditing(on: boolean) {
      if (on === editing) return
      cancelHeld()
      editing = on
      leave()
    },
    // The scene let go of a held pot or selection itself, because the farm changed under it.
    lost() {
      if (gesture.kind === 'lift' || gesture.kind === 'select') gesture = IDLE
    },
    dispose() {
      if (gesture.kind === 'press') window.clearTimeout(gesture.timer)
      gesture = IDLE
    },
  }
}

export type Input = ReturnType<typeof createInput>
