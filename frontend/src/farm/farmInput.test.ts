import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { bridge } from './bridge'
import { keyBindings } from '../controls'
import { rebind } from '../controls/bindings'
import { createInput, type Drop, forInteract, type Lamp, LONG_PRESS_MS, type Surface, type Thing } from './farmInput'
import { farthestFor, nearestFor } from './follow'
import type { GatherSpot } from '../workshop/gather'

const POT: Thing = { kind: 'pot', id: 7 }
const BENCH: Thing = { kind: 'decoration', id: 4 }
const AT_POT = { x: 100, y: 100 }
const AT_BENCH = { x: 220, y: 100 }
const AT_GROUND = { x: 300, y: 300 }
const LAMP: Lamp = { id: 5, lit: true }
const AT_LAMP = { x: 450, y: 300 }

const STROKE = { kind: 'gravel', spots: [{ x: 3, y: 4, layer: 'ground' as const }] }

function fakeSurface(drop: Drop = { kind: 'moved', thing: POT, x: 2, y: 1 }, brushing = false, preview = false) {
  return {
    thingUnder: vi.fn((x: number) => (x < 200 ? POT : x < 250 ? BENCH : null)),
    tileUnder: vi.fn(() => ({ x: 3, y: 4 })),
    plantable: vi.fn(() => true),
    visitorUnder: vi.fn((): { slot: number; key: string } | null => null),
    gatherUnder: vi.fn((): GatherSpot | null => null),
    buildingUnder: vi.fn(() => false),
    lampUnder: vi.fn((x: number): Lamp | null => (x > 400 ? LAMP : null)),
    hover: vi.fn(),
    aim: vi.fn(),
    grabPreview: vi.fn(() => preview),
    steer: vi.fn(),
    setCursor: vi.fn(),
    capture: vi.fn(),
    lift: vi.fn(() => true),
    dragLift: vi.fn(),
    drop: vi.fn(() => drop),
    beginSelect: vi.fn(() => true),
    dragSelect: vi.fn(),
    endSelect: vi.fn((commit: boolean) => (commit ? { areaId: 1, x: 0, y: 0, w: 2, h: 1 } : null)),
    clearMark: vi.fn(),
    brushing: vi.fn(() => brushing),
    beginStroke: vi.fn(),
    dragStroke: vi.fn(),
    endStroke: vi.fn((commit: boolean) => (commit ? STROKE : null)),
    panStart: vi.fn(),
    panMove: vi.fn(),
    panEnd: vi.fn(),
    zoomAt: vi.fn(),
    tap: vi.fn(),
    enterEdit: vi.fn(),
    press: vi.fn(),
    release: vi.fn(),
  } satisfies Surface
}

const pointer = (type: string, { x, y }: { x: number; y: number }, init: PointerEventInit = {}) =>
  new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, pointerType: 'touch', ...init })

const heard = (
  event:
    | 'move-pot'
    | 'move-pot-refused'
    | 'move-decoration'
    | 'move-decoration-refused'
    | 'select-cells'
    | 'open-pot'
    | 'open-decoration'
    | 'pot-long-press'
    | 'landscape-stroke'
    | 'quick-add'
    | 'visitor-menu'
    | 'switch-lamp'
    | 'gather-offer',
) => {
  const listener = vi.fn()
  offs.push(bridge.on(event, listener))
  return listener
}

const offs: (() => void)[] = []
beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  offs.splice(0).forEach((off) => off())
  vi.useRealTimers()
})

test('a tap walks: the scene gets the tap and nothing else', () => {
  const surface = fakeSurface()
  const input = createInput(surface)

  input.down(pointer('pointerdown', AT_GROUND))
  input.up(pointer('pointerup', AT_GROUND))

  expect(surface.tap).toHaveBeenCalledExactlyOnceWith(AT_GROUND.x, AT_GROUND.y)
  expect(surface.panStart).not.toHaveBeenCalled()
  expect(input.gesture.kind).toBe('idle')
})

test('a resting mouse aims a placement, a finger never does', () => {
  const surface = fakeSurface()
  const input = createInput(surface)

  input.move(pointer('pointermove', AT_GROUND, { pointerType: 'mouse' }))
  input.down(pointer('pointerdown', AT_GROUND))
  input.move(pointer('pointermove', { x: 302, y: 300 }))

  expect(surface.aim).toHaveBeenCalledExactlyOnceWith(AT_GROUND.x, AT_GROUND.y)
})

test('a finger pressed on the placement preview drags it instead of the view, and letting go only lets go', () => {
  const surface = fakeSurface(undefined, false, true)
  const input = createInput(surface)

  input.down(pointer('pointerdown', AT_GROUND))
  input.move(pointer('pointermove', { x: 340, y: 320 }))
  input.move(pointer('pointermove', { x: 380, y: 330 }))
  input.up(pointer('pointerup', { x: 380, y: 330 }))

  expect(surface.grabPreview).toHaveBeenCalledWith(AT_GROUND.x, AT_GROUND.y)
  expect(surface.steer.mock.calls).toEqual([
    [340, 320],
    [380, 330],
  ])
  expect(surface.panStart).not.toHaveBeenCalled()
  expect(surface.tap).not.toHaveBeenCalled()
  expect(input.gesture.kind).toBe('idle')
})

test('the preview is never grabbed while arranging', () => {
  const surface = fakeSurface(undefined, false, true)
  createInput(surface, true).down(pointer('pointerdown', AT_GROUND))

  expect(surface.grabPreview).not.toHaveBeenCalled()
})

test('a drag on the ground pans and a quick release flings', () => {
  const surface = fakeSurface()
  const input = createInput(surface)

  input.down(pointer('pointerdown', AT_GROUND))
  input.move(pointer('pointermove', { x: 320, y: 300 }))
  input.up(pointer('pointerup', { x: 320, y: 300 }))

  expect(surface.panStart).toHaveBeenCalledWith(AT_GROUND.x, AT_GROUND.y)
  expect(surface.panMove).toHaveBeenCalledWith(320, 300)
  expect(surface.panEnd).toHaveBeenCalledExactlyOnceWith(true)
  expect(surface.tap).not.toHaveBeenCalled()
})

test('holding a finger on a pot turns on Arrange and lifts it, and the drop moves it', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  const longPress = heard('pot-long-press')
  const moved = heard('move-pot')

  input.down(pointer('pointerdown', AT_POT))
  vi.advanceTimersByTime(LONG_PRESS_MS)

  expect(surface.enterEdit).toHaveBeenCalledOnce()
  expect(longPress).toHaveBeenCalledExactlyOnceWith(POT.id)
  expect(surface.lift).toHaveBeenCalledExactlyOnceWith(POT, AT_POT.x, AT_POT.y)
  expect(input).toMatchObject({ editing: true, gesture: { kind: 'lift', thing: POT } })

  input.move(pointer('pointermove', { x: 140, y: 100 }))
  input.up(pointer('pointerup', { x: 140, y: 100 }))

  expect(surface.dragLift).toHaveBeenCalledWith(140, 100)
  expect(surface.drop).toHaveBeenCalledExactlyOnceWith(true)
  expect(moved).toHaveBeenCalledExactlyOnceWith({ potId: POT.id, x: 2, y: 1 })
})

test('a mouse drag that starts on a pot lifts it at once', () => {
  const surface = fakeSurface()
  const input = createInput(surface)

  input.down(pointer('pointerdown', AT_POT, { pointerType: 'mouse' }))
  input.move(pointer('pointermove', { x: 120, y: 100 }, { pointerType: 'mouse' }))

  expect(surface.enterEdit).toHaveBeenCalledOnce()
  expect(surface.dragLift).toHaveBeenCalledWith(120, 100)
  expect(surface.panStart).not.toHaveBeenCalled()
})

test('in Arrange a refused drop says why', () => {
  const surface = fakeSurface({ kind: 'refused', thing: POT, reason: 'occupied' })
  const input = createInput(surface, true)
  const refused = heard('move-pot-refused')

  input.down(pointer('pointerdown', AT_POT, { pointerType: 'mouse' }))
  input.move(pointer('pointermove', { x: 130, y: 100 }, { pointerType: 'mouse' }))
  input.up(pointer('pointerup', { x: 130, y: 100 }, { pointerType: 'mouse' }))

  expect(refused).toHaveBeenCalledExactlyOnceWith({ potId: POT.id, reason: 'occupied' })
})

test('in Arrange a drag across free ground selects cells, and a tap on a pot opens it', () => {
  const surface = fakeSurface()
  const input = createInput(surface, true)
  const selected = heard('select-cells')
  const opened = heard('open-pot')

  input.down(pointer('pointerdown', AT_GROUND))
  input.move(pointer('pointermove', { x: 340, y: 330 }))
  input.up(pointer('pointerup', { x: 340, y: 330 }))
  input.down(pointer('pointerdown', AT_POT))
  input.up(pointer('pointerup', AT_POT))

  expect(surface.beginSelect).toHaveBeenCalledWith({ x: 3, y: 4 })
  expect(surface.dragSelect).toHaveBeenCalledWith(340, 330)
  expect(selected).toHaveBeenCalledExactlyOnceWith({ areaId: 1, x: 0, y: 0, w: 2, h: 1 })
  expect(opened).toHaveBeenCalledExactlyOnceWith(POT.id)
})

test('in Arrange a decoration is dragged like a pot and its drop moves it', () => {
  const surface = fakeSurface({ kind: 'moved', thing: BENCH, x: 9, y: 12 })
  const input = createInput(surface, true)
  const moved = heard('move-decoration')
  const pots = heard('move-pot')

  input.down(pointer('pointerdown', AT_BENCH))
  input.move(pointer('pointermove', { x: 240, y: 110 }))

  expect(surface.lift).toHaveBeenCalledExactlyOnceWith(BENCH, AT_BENCH.x, AT_BENCH.y)
  expect(input.gesture).toMatchObject({ kind: 'lift', thing: BENCH })
  input.up(pointer('pointerup', { x: 240, y: 110 }))

  expect(moved).toHaveBeenCalledExactlyOnceWith({ id: BENCH.id, x: 9, y: 12 })
  expect(pots).not.toHaveBeenCalled()
})

test('a decoration dropped on blocked tiles says so, and a tap on one opens it', () => {
  const surface = fakeSurface({ kind: 'refused', thing: BENCH, reason: 'occupied' })
  const input = createInput(surface, true)
  const refused = heard('move-decoration-refused')
  const opened = heard('open-decoration')

  input.down(pointer('pointerdown', AT_BENCH, { pointerType: 'mouse' }))
  input.move(pointer('pointermove', { x: 245, y: 100 }, { pointerType: 'mouse' }))
  input.up(pointer('pointerup', { x: 245, y: 100 }, { pointerType: 'mouse' }))
  input.down(pointer('pointerdown', AT_BENCH))
  input.up(pointer('pointerup', AT_BENCH))

  expect(refused).toHaveBeenCalledExactlyOnceWith(BENCH.id)
  expect(opened).toHaveBeenCalledExactlyOnceWith(BENCH.id)
})

test('outside Arrange a long press on a decoration lifts nothing', () => {
  const surface = fakeSurface()
  const input = createInput(surface)

  input.down(pointer('pointerdown', AT_BENCH))
  vi.advanceTimersByTime(LONG_PRESS_MS)

  expect(surface.lift).not.toHaveBeenCalled()
  expect(input.editing).toBe(false)
})

test('with a swatch in hand one finger paints from the moment it touches, even on a pot, and the stroke is told on release', () => {
  const surface = fakeSurface(undefined, true)
  const input = createInput(surface, true)
  const laid = heard('landscape-stroke')

  input.down(pointer('pointerdown', AT_POT))
  input.move(pointer('pointermove', { x: 104, y: 100 }))
  input.move(pointer('pointermove', { x: 160, y: 130 }))
  vi.advanceTimersByTime(1000)
  input.up(pointer('pointerup', { x: 160, y: 130 }))

  expect(surface.beginStroke).toHaveBeenCalledExactlyOnceWith(AT_POT.x, AT_POT.y)
  expect(surface.dragStroke.mock.calls).toEqual([[104, 100], [160, 130]])
  expect(surface.lift).not.toHaveBeenCalled()
  expect(surface.endStroke).toHaveBeenCalledExactlyOnceWith(true)
  expect(laid).toHaveBeenCalledExactlyOnceWith(STROKE)
})

test('with a swatch in hand a press on a decoration paints rather than lifting, tapping or opening it', () => {
  const surface = fakeSurface(undefined, true)
  const input = createInput(surface, true)
  const opened = heard('open-decoration')
  const moved = heard('move-decoration')

  input.down(pointer('pointerdown', AT_BENCH))
  vi.advanceTimersByTime(1000)
  input.move(pointer('pointermove', { x: 280, y: 100 }))
  input.up(pointer('pointerup', { x: 280, y: 100 }))
  input.down(pointer('pointerdown', AT_BENCH))
  input.up(pointer('pointerup', AT_BENCH))

  expect(surface.beginStroke).toHaveBeenCalledTimes(2)
  expect(surface.thingUnder).not.toHaveBeenCalled()
  expect(surface.lift).not.toHaveBeenCalled()
  expect(opened).not.toHaveBeenCalled()
  expect(moved).not.toHaveBeenCalled()
})

test('a second finger lets go of a stroke unsaved and moves the view instead', () => {
  const surface = fakeSurface(undefined, true)
  const input = createInput(surface, true)
  const laid = heard('landscape-stroke')
  input.down(pointer('pointerdown', AT_GROUND))

  input.down(pointer('pointerdown', { x: 400, y: 300 }, { pointerId: 2 }))
  input.up(pointer('pointerup', AT_GROUND))

  expect(surface.endStroke).toHaveBeenCalledExactlyOnceWith(false)
  expect(surface.panStart).toHaveBeenCalledOnce()
  expect(laid).not.toHaveBeenCalled()
})

test('a second finger puts a held pot back and starts a pinch', () => {
  const surface = fakeSurface()
  const input = createInput(surface, true)
  input.down(pointer('pointerdown', AT_POT))
  input.move(pointer('pointermove', { x: 130, y: 100 }))

  input.down(pointer('pointerdown', { x: 300, y: 100 }, { pointerId: 2 }))
  input.move(pointer('pointermove', { x: 350, y: 100 }, { pointerId: 2 }))

  expect(surface.drop).toHaveBeenCalledExactlyOnceWith(false)
  expect(input.gesture.kind).toBe('pinch')
  expect(surface.zoomAt).toHaveBeenCalledOnce()
})

test('when a finger lifts out of a three-finger pinch, the pinch carries on from the two left without a zoom step', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  input.down(pointer('pointerdown', { x: 100, y: 300 }))
  input.down(pointer('pointerdown', { x: 200, y: 300 }, { pointerId: 2 }))
  input.down(pointer('pointerdown', { x: 500, y: 300 }, { pointerId: 3 }))

  input.up(pointer('pointerup', { x: 100, y: 300 }))
  input.move(pointer('pointermove', { x: 501, y: 300 }, { pointerId: 3 }))

  expect(input.gesture.kind).toBe('pinch')
  expect(surface.panStart).toHaveBeenLastCalledWith(350, 300)
  expect(surface.zoomAt).toHaveBeenCalledExactlyOnceWith(350.5, 300, expect.closeTo(1, 2))
})

test('a finger that lifts out of a three-finger pinch and comes back does not make the view jump', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  input.down(pointer('pointerdown', { x: 100, y: 300 }))
  input.down(pointer('pointerdown', { x: 200, y: 300 }, { pointerId: 2 }))
  input.down(pointer('pointerdown', { x: 500, y: 300 }, { pointerId: 3 }))

  input.up(pointer('pointerup', { x: 100, y: 300 }))
  input.down(pointer('pointerdown', { x: 100, y: 300 }, { pointerId: 4 }))
  input.move(pointer('pointermove', { x: 201, y: 300 }, { pointerId: 2 }))
  input.move(pointer('pointermove', { x: 101, y: 300 }, { pointerId: 4 }))

  expect(surface.zoomAt.mock.calls).toEqual([
    [350.5, 300, expect.closeTo(1, 2)],
    [350.5, 300, 1],
  ])
})

// Spreads two fingers on a 390x844 phone from `from` to `to` apart, a few pixels a move, and returns how far that
// zoomed the camera's distance.
function spreadOnPhone(from: number, to: number, step = 15) {
  const surface = fakeSurface()
  const input = createInput(surface)
  const finger = (half: number, pointerId: number, type: string) =>
    pointer(type, { x: 195, y: 422 + (pointerId === 1 ? -half : half) }, { pointerId })
  input.down(finger(from / 2, 1, 'pointerdown'))
  input.down(finger(from / 2, 2, 'pointerdown'))
  for (let half = from / 2 + step / 2; half <= to / 2; half += step / 2) {
    input.move(finger(half, 1, 'pointermove'))
    input.move(finger(half, 2, 'pointermove'))
  }
  return surface.zoomAt.mock.calls.reduce((total, [, , ratio]) => total * ratio, 1)
}

const PHONE = 390 / 844
const WHOLE_RANGE = nearestFor(PHONE) / farthestFor(PHONE, 40, 30)

test('a short spread from fingers close together zooms in a step, not across the whole range', () => {
  const zoom = spreadOnPhone(80, 260)

  expect(zoom).toBeLessThan(0.5)
  expect(zoom).toBeGreaterThan(WHOLE_RANGE * 2)
})

test('one full spread across a phone zooms across the whole range of the smallest map', () => {
  expect(spreadOnPhone(40, 400)).toBeLessThan(WHOLE_RANGE)
})

test('one jumpy reading of the fingers zooms a bounded step', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  input.down(pointer('pointerdown', { x: 180, y: 430 }))
  input.down(pointer('pointerdown', { x: 210, y: 430 }, { pointerId: 2 }))
  input.move(pointer('pointermove', { x: 400, y: 430 }, { pointerId: 2 }))

  expect(surface.zoomAt).toHaveBeenCalledExactlyOnceWith(expect.any(Number), 430, expect.closeTo(1 / 1.15, 6))
})

test('fingers spread faster than a step and brought back together leave the zoom where it started', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  input.down(pointer('pointerdown', { x: 180, y: 430 }))
  input.down(pointer('pointerdown', { x: 210, y: 430 }, { pointerId: 2 }))
  for (const x of [300, 400]) input.move(pointer('pointermove', { x, y: 430 }, { pointerId: 2 }))
  for (let x = 398; x >= 210; x -= 2) input.move(pointer('pointermove', { x, y: 430 }, { pointerId: 2 }))

  const zoom = surface.zoomAt.mock.calls.reduce((total, [, , ratio]) => total * ratio, 1)
  expect(zoom).toBeCloseTo(1, 6)
})

test('the last two fingers of a pinch end it one at a time, and the one left neither pans nor taps', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  input.down(pointer('pointerdown', { x: 100, y: 300 }))
  input.down(pointer('pointerdown', { x: 200, y: 300 }, { pointerId: 2 }))

  input.up(pointer('pointerup', { x: 200, y: 300 }, { pointerId: 2 }))
  input.move(pointer('pointermove', { x: 160, y: 300 }))
  input.up(pointer('pointerup', { x: 160, y: 300 }))

  expect(input.gesture.kind).toBe('idle')
  expect(surface.panEnd).toHaveBeenLastCalledWith(false)
  expect(surface.panMove).not.toHaveBeenCalled()
  expect(surface.tap).not.toHaveBeenCalled()
})

test('a pot the scene let go of during a refresh is no longer dragged or dropped', () => {
  const surface = fakeSurface()
  const input = createInput(surface, true)
  input.down(pointer('pointerdown', AT_POT))
  input.move(pointer('pointermove', { x: 130, y: 100 }))
  surface.dragLift.mockClear()

  input.lost()
  input.move(pointer('pointermove', { x: 160, y: 100 }))
  input.up(pointer('pointerup', { x: 160, y: 100 }))

  expect(surface.dragLift).not.toHaveBeenCalled()
  expect(surface.drop).not.toHaveBeenCalled()
  expect(input.gesture.kind).toBe('idle')
})

test('a right-click offers a plant for the tile under it, in Arrange too, and a right-drag only moves the view', () => {
  for (const editing of [false, true]) {
    const surface = fakeSurface()
    const input = createInput(surface, editing)
    const offered = heard('quick-add')
    const mouse = { button: 2, pointerType: 'mouse' }

    input.down(pointer('pointerdown', AT_GROUND, mouse))
    input.up(pointer('pointerup', AT_GROUND, mouse))
    input.down(pointer('pointerdown', AT_GROUND, mouse))
    input.move(pointer('pointermove', { x: 360, y: 300 }, mouse))
    input.up(pointer('pointerup', { x: 360, y: 300 }, mouse))

    expect(offered).toHaveBeenCalledExactlyOnceWith({ tile: { x: 3, y: 4 }, ...AT_GROUND, fits: true })
    expect(surface.panMove).toHaveBeenCalledExactlyOnceWith(360, 300)
    expect(surface.panEnd.mock.calls).toEqual([[false], [true]])
  }
})

test('a right-click or a held finger on a lamp switches it, and offers no plant', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  const switched = heard('switch-lamp')
  const offered = heard('quick-add')
  const mouse = { button: 2, pointerType: 'mouse' }

  input.down(pointer('pointerdown', AT_LAMP, mouse))
  input.up(pointer('pointerup', AT_LAMP, mouse))
  surface.lampUnder.mockReturnValue({ id: 5, lit: false })
  input.down(pointer('pointerdown', AT_LAMP))
  vi.advanceTimersByTime(LONG_PRESS_MS)
  input.up(pointer('pointerup', AT_LAMP))

  expect(switched.mock.calls).toEqual([[{ id: 5, lit: false }], [{ id: 5, lit: true }]])
  expect(offered).not.toHaveBeenCalled()
  expect(surface.tap).not.toHaveBeenCalled()
})

test('a right-click or a held finger on a pot in flower offers to gather there instead of planting or arranging', () => {
  for (const [init, held] of [[{ button: 2, pointerType: 'mouse' }, 0], [{}, LONG_PRESS_MS]] as const) {
    const surface = fakeSurface()
    surface.gatherUnder.mockReturnValue({ kind: 'pot', potId: POT.id })
    const input = createInput(surface)
    const gather = heard('gather-offer')
    const planting = heard('quick-add')
    const arranging = heard('pot-long-press')

    input.down(pointer('pointerdown', AT_POT, init))
    vi.advanceTimersByTime(held)
    input.up(pointer('pointerup', AT_POT, init))

    expect(gather).toHaveBeenCalledExactlyOnceWith({ kind: 'pot', potId: POT.id, ...AT_POT })
    expect(planting).not.toHaveBeenCalled()
    expect(arranging).not.toHaveBeenCalled()
    expect(surface.enterEdit).not.toHaveBeenCalled()
    expect(input.editing).toBe(false)
    offs.splice(0).forEach((off) => off())
  }
})

test('a finger held on a sown meadow in bloom offers its wildflowers, never in Arrange', () => {
  for (const editing of [false, true]) {
    const surface = fakeSurface()
    surface.gatherUnder.mockReturnValue({ kind: 'plot', key: 'east_meadow' })
    const input = createInput(surface, editing)
    const gather = heard('gather-offer')
    const mouse = { button: 2, pointerType: 'mouse' }

    input.down(pointer('pointerdown', AT_GROUND, mouse))
    input.up(pointer('pointerup', AT_GROUND, mouse))

    expect(gather.mock.calls).toEqual(editing ? [] : [[{ kind: 'plot', key: 'east_meadow', ...AT_GROUND }]])
    offs.splice(0).forEach((off) => off())
  }
})

test('a finger held still on open ground offers a plant there, and says when nothing can grow on it', () => {
  const surface = fakeSurface()
  surface.plantable.mockReturnValue(false)
  const input = createInput(surface)
  const offered = heard('quick-add')

  input.down(pointer('pointerdown', AT_GROUND))
  vi.advanceTimersByTime(LONG_PRESS_MS)
  input.up(pointer('pointerup', AT_GROUND))

  expect(offered).toHaveBeenCalledExactlyOnceWith({ tile: { x: 3, y: 4 }, ...AT_GROUND, fits: false })
  expect(surface.tap).not.toHaveBeenCalled()
})

test('a held finger that moves pans, a held mouse button or a finger in Arrange never offers a plant', () => {
  const offered = heard('quick-add')
  const panned = fakeSurface()
  const moving = createInput(panned)
  moving.down(pointer('pointerdown', AT_GROUND))
  moving.move(pointer('pointermove', { x: 340, y: 300 }))
  vi.advanceTimersByTime(LONG_PRESS_MS)
  moving.up(pointer('pointerup', { x: 340, y: 300 }))

  const mouse = createInput(fakeSurface())
  mouse.down(pointer('pointerdown', AT_GROUND, { pointerType: 'mouse' }))
  vi.advanceTimersByTime(LONG_PRESS_MS)
  mouse.up(pointer('pointerup', AT_GROUND, { pointerType: 'mouse' }))

  const arranging = createInput(fakeSurface(), true)
  arranging.down(pointer('pointerdown', AT_GROUND))
  vi.advanceTimersByTime(LONG_PRESS_MS)
  arranging.up(pointer('pointerup', AT_GROUND))

  expect(panned.panMove).toHaveBeenCalled()
  expect(offered).not.toHaveBeenCalled()
})

test('a right-click or a held finger on a visitor offers to watch it instead of a plant', () => {
  const offered = heard('quick-add')
  const menu = heard('visitor-menu')
  for (const [init, held] of [[{ button: 2, pointerType: 'mouse' }, 0], [{}, LONG_PRESS_MS]] as const) {
    const surface = fakeSurface()
    surface.visitorUnder.mockReturnValue({ slot: 5, key: 'american_robin' })
    const input = createInput(surface)
    input.down(pointer('pointerdown', AT_GROUND, init))
    vi.advanceTimersByTime(held)
    input.up(pointer('pointerup', AT_GROUND, init))
  }

  const robin = { slot: 5, key: 'american_robin', ...AT_GROUND }
  expect(menu.mock.calls).toEqual([[robin], [robin]])
  expect(offered).not.toHaveBeenCalled()
})

test('a long press still pending when the farm closes never fires', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  const longPress = heard('pot-long-press')

  input.down(pointer('pointerdown', AT_POT))
  input.dispose()
  vi.advanceTimersByTime(LONG_PRESS_MS * 2)

  expect(surface.enterEdit).not.toHaveBeenCalled()
  expect(longPress).not.toHaveBeenCalled()
})

test('leaving Arrange in the middle of a drag puts the pot back', () => {
  const surface = fakeSurface()
  const input = createInput(surface, true)
  input.down(pointer('pointerdown', AT_POT))
  input.move(pointer('pointermove', { x: 130, y: 100 }))

  input.setEditing(false)

  expect(surface.drop).toHaveBeenCalledExactlyOnceWith(false)
  expect(input).toMatchObject({ editing: false, gesture: { kind: 'idle' } })
})

test('arrow keys and WASD walk, whatever the caps lock, but not with a modifier, inside a sheet or on the yard switch', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  const sheet = document.createElement('div')
  sheet.setAttribute('role', 'dialog')
  const inside = document.createElement('button')
  sheet.append(inside)
  document.body.append(sheet)
  window.addEventListener('keydown', input.keyDown)
  const key = (init: KeyboardEventInit, target: Element = document.body) => {
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true })
    target.dispatchEvent(event)
    return event.defaultPrevented
  }

  expect(key({ key: 'ArrowUp' })).toBe(true)
  expect(key({ key: 'W' })).toBe(true)
  expect(key({ key: 'a', ctrlKey: true })).toBe(false)
  expect(key({ key: 's', metaKey: true })).toBe(false)
  expect(key({ key: 'ArrowDown' }, inside)).toBe(false)
  const yards = document.createElement('div')
  yards.setAttribute('role', 'radiogroup')
  const yard = document.createElement('button')
  yard.setAttribute('role', 'radio')
  yards.append(yard)
  document.body.append(yards)
  expect(key({ key: 'ArrowRight' }, yard)).toBe(false)
  yards.remove()

  expect(surface.press.mock.calls).toEqual([['up'], ['up']])
  window.removeEventListener('keydown', input.keyDown)
  sheet.remove()
})

test('movement follows the key bindings: a rebound key walks, the key it replaced no longer does', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  const result = rebind(keyBindings.get(), 'up', 0, 'i')
  if (result.kind !== 'bound') throw new Error(result.reason)
  keyBindings.set(result.bindings)

  input.keyDown(new KeyboardEvent('keydown', { key: 'I', cancelable: true }))
  input.keyDown(new KeyboardEvent('keydown', { key: 'w', cancelable: true }))
  input.keyDown(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }))
  keyBindings.reset()

  expect(surface.press.mock.calls).toEqual([['up'], ['up']])
})

const walkKey = (type: 'keydown' | 'keyup', key: string, code: string) => new KeyboardEvent(type, { key, code, cancelable: true })

test('a walk key is let go by the key it is, whatever character its release reports', () => {
  const surface = fakeSurface()
  const input = createInput(surface)

  input.keyDown(walkKey('keydown', 'w', 'KeyW'))
  input.keyUp(walkKey('keyup', '\u2211', 'KeyW'))

  expect(surface.release).toHaveBeenCalledExactlyOnceWith('up')
})

test('a walk key rebound to a digit is let go even when Shift has changed its character', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  const result = rebind(keyBindings.get(), 'left', 0, '1')
  if (result.kind !== 'bound') throw new Error(result.reason)
  keyBindings.set(result.bindings)

  input.keyDown(walkKey('keydown', '1', 'Digit1'))
  input.keyUp(walkKey('keyup', '!', 'Digit1'))
  keyBindings.reset()

  expect(surface.release).toHaveBeenCalledExactlyOnceWith('left')
})

test('with two keys for one direction held, he walks on until both are let go', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  input.keyDown(walkKey('keydown', 'w', 'KeyW'))
  input.keyDown(walkKey('keydown', 'ArrowUp', 'ArrowUp'))

  input.keyUp(walkKey('keyup', 'w', 'KeyW'))
  expect(surface.release).not.toHaveBeenCalled()

  input.keyUp(walkKey('keyup', 'ArrowUp', 'ArrowUp'))
  expect(surface.release).toHaveBeenCalledExactlyOnceWith('up')
})

test('a walk key let go while Cmd is down, whose release the Mac never sends, stops him when Cmd is let go', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  input.keyDown(walkKey('keydown', 'w', 'KeyW'))
  input.keyDown(new KeyboardEvent('keydown', { key: 'Meta', code: 'MetaLeft', metaKey: true, cancelable: true }))

  input.keyUp(new KeyboardEvent('keyup', { key: 'Meta', code: 'MetaLeft' }))
  expect(surface.release).toHaveBeenCalledExactlyOnceWith()

  input.keyDown(walkKey('keydown', 'ArrowUp', 'ArrowUp'))
  input.keyUp(walkKey('keyup', 'ArrowUp', 'ArrowUp'))
  expect(surface.release).toHaveBeenLastCalledWith('up')
})

test('a held key whose Shift character walks another way turns him, and letting it go stops him both ways', () => {
  const surface = fakeSurface()
  const input = createInput(surface)
  for (const [action, key] of [['up', '1'], ['down', '!']] as const) {
    const result = rebind(keyBindings.get(), action, 0, key)
    if (result.kind !== 'bound') throw new Error(result.reason)
    keyBindings.set(result.bindings)
  }

  input.keyDown(walkKey('keydown', '1', 'Digit1'))
  input.keyDown(new KeyboardEvent('keydown', { key: '!', code: 'Digit1', shiftKey: true, repeat: true, cancelable: true }))
  input.keyUp(walkKey('keyup', '!', 'Digit1'))
  keyBindings.reset()

  expect(surface.press.mock.calls).toEqual([['up'], ['down']])
  expect(surface.release.mock.calls).toEqual([['up'], ['down']])
})

test('the interact keys act over the game, but not in a field, with a modifier, held down, or as Space or Enter on a button reached with Tab', () => {
  const field = document.createElement('input')
  const button = document.createElement('button')
  document.body.append(field, button)
  const interacts = (init: KeyboardEventInit, target: Element = document.body) => {
    let heard = false
    const listen = (event: KeyboardEvent) => (heard = forInteract(event))
    window.addEventListener('keydown', listen)
    target.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }))
    window.removeEventListener('keydown', listen)
    return heard
  }

  expect([interacts({ key: 'e' }), interacts({ key: ' ' }), interacts({ key: 'Enter' })]).toEqual([true, true, true])
  expect(interacts({ key: 'q' })).toBe(false)
  expect(interacts({ key: 'e' }, field)).toBe(false)
  expect(interacts({ key: 'e', ctrlKey: true })).toBe(false)
  expect(interacts({ key: 'e', repeat: true })).toBe(false)
  field.focus()
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
  button.focus()
  expect(interacts({ key: ' ' }, button)).toBe(false)
  expect(interacts({ key: 'Enter' }, button)).toBe(false)
  expect(interacts({ key: 'e' }, button)).toBe(true)
  field.remove()
  button.remove()
})

test('Space and Enter are not kept by a button that a click or a closing sheet left focused', () => {
  const chip = document.createElement('button')
  const field = document.createElement('input')
  document.body.append(chip, field)
  const interacts = (key: string) => {
    let heard = false
    const listen = (event: KeyboardEvent) => (heard = forInteract(event))
    window.addEventListener('keydown', listen)
    chip.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    window.removeEventListener('keydown', listen)
    return heard
  }

  chip.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  chip.focus()
  expect([interacts(' '), interacts('Enter')]).toEqual([true, true])

  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
  field.focus()
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  chip.focus()
  expect([interacts(' '), interacts('Enter')]).toEqual([true, true])
  chip.remove()
  field.remove()
})
