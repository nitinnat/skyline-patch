import { bridge, type CellRect } from './bridge'
import { HOLD_MS, isTap, TAP_SLOP } from './edit'
import type { Direction, Point } from './grid'
import type { Stroke } from './landscape'

export const LONG_PRESS_MS = 400

export type Drop =
  | { kind: 'moved'; potId: number; x: number; y: number }
  | { kind: 'refused'; potId: number; reason: 'outside' | 'occupied' }
  | { kind: 'cancelled' }

// What the scene does for the controller. The controller decides what a pointer means; the scene draws it.
export interface Surface {
  potUnder(x: number, y: number): number | null
  tileUnder(x: number, y: number): Point | null
  buildingUnder(x: number, y: number): boolean
  hover(potId: number | null): void
  aim(x: number, y: number): void
  setCursor(cursor: string): void
  capture(pointerId: number): void
  lift(potId: number, x: number, y: number): boolean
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
  | { kind: 'press'; id: number; x: number; y: number; at: number; potId: number | null; tile: Point | null; timer: number }
  | { kind: 'pan'; id: number }
  | { kind: 'pinch'; spread: number }
  | { kind: 'lift'; id: number; potId: number }
  | { kind: 'select'; id: number }
  | { kind: 'stroke'; id: number }

const IDLE: Gesture = { kind: 'idle' }

const KEYS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowDown: 'down',
  w: 'up',
  a: 'left',
  d: 'right',
  s: 'down',
}

export const keyOf = ({ key }: KeyboardEvent): Direction | undefined => KEYS[key.length === 1 ? key.toLowerCase() : key]

// Keys typed into a field, inside an open sheet, menu or radio group, or with a modifier belong to the page, not the hero.
const TAKEN =
  'input, textarea, select, [contenteditable], [role="dialog"], [role="menu"], [role="listbox"], [role="radiogroup"]'
export const forHero = (event: KeyboardEvent) =>
  !event.defaultPrevented &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.altKey &&
  !(event.target instanceof Element && event.target.closest(TAKEN))

export function createInput(surface: Surface, editing = false) {
  let gesture: Gesture = IDLE
  const touches = new Map<number, { x: number; y: number }>()

  const middle = () => {
    const [a, b] = [...touches.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) }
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

  const startLift = (id: number, potId: number, x: number, y: number) => {
    gesture = IDLE
    if (!surface.lift(potId, x, y)) return false
    gesture = { kind: 'lift', id, potId }
    surface.capture(id)
    return true
  }

  // Held still on a pot outside Arrange, the press becomes a lift: the scene goes into Arrange itself, tells the page,
  // and the same finger or button keeps dragging the pot.
  const longPress = (id: number, potId: number, x: number, y: number) => {
    if (gesture.kind !== 'press' || gesture.id !== id || editing) return false
    gesture = IDLE
    editing = true
    leave()
    surface.enterEdit()
    bridge.emit('pot-long-press', potId)
    return startLift(id, potId, x, y)
  }

  const report = (drop: Drop) => {
    if (drop.kind === 'moved') bridge.emit('move-pot', { potId: drop.potId, x: drop.x, y: drop.y })
    if (drop.kind === 'refused') bridge.emit('move-pot-refused', { potId: drop.potId, reason: drop.reason })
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
      if (gesture.kind === 'pan') surface.panEnd(false)
      const centre = middle()
      surface.panStart(centre.x, centre.y)
      gesture = { kind: 'pinch', spread: centre.spread }
      return
    }
    if (touches.size > 2) return
    surface.capture(id)
    if (event.button === 2) {
      surface.panStart(x, y)
      gesture = { kind: 'pan', id }
      return
    }
    if (event.button !== 0 || (editing && gesture.kind !== 'idle')) return
    // With a landscaping swatch in hand one finger paints, from the moment it touches; two still move the view.
    if (editing && surface.brushing()) {
      gesture = { kind: 'stroke', id }
      return surface.beginStroke(x, y)
    }
    const potId = surface.potUnder(x, y)
    if (editing) surface.clearMark()
    const hold = !editing ? LONG_PRESS_MS : event.pointerType === 'touch' ? HOLD_MS : null
    const timer =
      potId === null || hold === null
        ? 0
        : window.setTimeout(() => (editing ? startLift(id, potId, x, y) : longPress(id, potId, x, y)), hold)
    gesture = { kind: 'press', id, x, y, at: event.timeStamp, potId, tile: editing ? surface.tileUnder(x, y) : null, timer }
  }

  function move(event: PointerEvent) {
    const { clientX: x, clientY: y, pointerId: id } = event
    if (touches.has(id)) touches.set(id, { x, y })
    if (gesture.kind === 'pinch') {
      if (touches.size < 2) return
      const centre = middle()
      surface.zoomAt(centre.x, centre.y, gesture.spread / Math.max(centre.spread, 1))
      surface.panMove(centre.x, centre.y)
      gesture.spread = centre.spread
      return
    }
    if (gesture.kind === 'pan' && gesture.id === id) return surface.panMove(x, y)
    if (gesture.kind === 'lift' && gesture.id === id) return surface.dragLift(x, y)
    if (gesture.kind === 'select' && gesture.id === id) return surface.dragSelect(x, y)
    if (gesture.kind === 'stroke' && gesture.id === id) return surface.dragStroke(x, y)
    if (gesture.kind === 'press' && gesture.id === id) {
      const press = gesture
      if (Math.hypot(x - press.x, y - press.y) < TAP_SLOP) return
      window.clearTimeout(press.timer)
      if (!editing && press.potId !== null && event.pointerType === 'mouse') {
        if (longPress(id, press.potId, press.x, press.y)) surface.dragLift(x, y)
        return
      }
      gesture = IDLE
      if (!editing) {
        surface.panStart(press.x, press.y)
        surface.panMove(x, y)
        gesture = { kind: 'pan', id }
        surface.setCursor('grabbing')
      } else if (press.potId !== null) {
        if (startLift(id, press.potId, press.x, press.y)) surface.dragLift(x, y)
      } else if (press.tile && surface.beginSelect(press.tile)) {
        gesture = { kind: 'select', id }
        surface.capture(id)
        surface.dragSelect(x, y)
      }
      return
    }
    if (gesture.kind === 'idle' && event.pointerType === 'mouse' && !touches.size) {
      const potId = surface.potUnder(x, y)
      surface.hover(potId)
      surface.aim(x, y)
      if (editing && surface.brushing()) surface.setCursor('crosshair')
      else if (potId !== null) surface.setCursor(editing ? 'grab' : 'pointer')
      else surface.setCursor(surface.buildingUnder(x, y) ? 'pointer' : 'grab')
    }
  }

  function up(event: PointerEvent, commit: boolean) {
    const { clientX: x, clientY: y, pointerId: id } = event
    if (!touches.delete(id)) return
    const current = gesture
    if (current.kind === 'pinch') {
      if (touches.size < 2) {
        gesture = IDLE
        surface.panEnd(false)
      }
      return
    }
    if (!('id' in current) || current.id !== id) return
    gesture = IDLE
    if (current.kind === 'pan') {
      surface.setCursor('grab')
      return surface.panEnd(commit)
    }
    if (current.kind === 'lift') return report(surface.drop(commit))
    if (current.kind === 'select') return select(commit)
    if (current.kind === 'stroke') return lay(commit)
    window.clearTimeout(current.timer)
    if (!commit || !isTap(x - current.x, y - current.y, event.timeStamp - current.at)) return
    if (!editing) return surface.tap(x, y)
    if (current.potId !== null) return bridge.emit('open-pot', current.potId)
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
    keyDown(event: KeyboardEvent) {
      const key = keyOf(event)
      if (!key || !forHero(event)) return
      event.preventDefault()
      surface.press(key)
    },
    keyUp(event: KeyboardEvent) {
      const key = keyOf(event)
      if (key) surface.release(key)
    },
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
