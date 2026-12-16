import { afterEach, expect, test, vi } from 'vitest'
import { type Box, FarmCamera, spanning, type Viewport, widened } from './farmCamera'
import { demoFarm, demoLandFarm } from '../test/handlers'
import { planFarm } from './farmPlan'
import { farthestFor, type Ground, HERO_TALL, HORIZON, nearestFor, RIM, screenOf, viewLimits } from './follow'
import { walkMap, walkSouth } from './treeShade'
import type { FarmOut } from '../api/types'

const PHONE = { left: 0, top: 0, width: 390, height: 844 }
const YARD = { x: 10, y: 10, w: 6, h: 4 }
const HERO = { x: 20, z: 20 }
const still = { frozen: false, hero: HERO }

function camera(view = PHONE) {
  const cam = new FarmCamera(() => view)
  cam.setMap(40, 40, [YARD])
  cam.focus = { x: 20, z: 24 }
  cam.distance = 30
  return { cam }
}

const run = (cam: FarmCamera, seconds: number, input = still) => {
  for (let t = 0; t < seconds; t += 1 / 60) cam.step(1 / 60, input)
}

const at = (cam: FarmCamera) => ({ focus: { ...cam.focus }, distance: cam.distance })

afterEach(() => vi.useRealTimers())

test('grabbing the ground while a yard focus is still easing stops the glide under the finger', () => {
  const { cam } = camera()
  cam.lookAt([YARD], false)
  cam.step(1 / 60, still)
  expect(cam.mode.kind).toBe('glide')

  cam.panStart(195, 422)
  const grabbed = cam.groundUnder(195, 422)
  run(cam, 0.5)

  const under = cam.groundUnder(195, 422)
  expect(cam.mode.kind).toBe('pan')
  expect(under?.x).toBeCloseTo(grabbed?.x ?? NaN)
  expect(under?.z).toBeCloseTo(grabbed?.z ?? NaN)
})

test('grabbing the ground off-centre while a framing zoom is still easing stops the zoom too', () => {
  const { cam } = camera()
  cam.lookAt([YARD], false)
  cam.step(1 / 60, still)

  cam.panStart(80, 700)
  const grabbed = cam.groundUnder(80, 700)
  const distance = cam.distance
  run(cam, 0.5)

  const under = cam.groundUnder(80, 700)
  expect(cam.distance).toBe(distance)
  expect(under?.x).toBeCloseTo(grabbed?.x ?? NaN)
  expect(under?.z).toBeCloseTo(grabbed?.z ?? NaN)
})

test('walking or Find me during a pan leaves the pan in charge until it ends', () => {
  const { cam } = camera()
  cam.panStart(195, 422)

  cam.follow()
  cam.findHero()
  cam.panMove(95, 422)
  run(cam, 0.5)

  expect(cam.mode.kind).toBe('pan')
  expect(cam.focus.x).toBeGreaterThan(20)
  cam.panEnd(false)
  cam.follow()
  expect(cam.mode.kind).toBe('follow')
})

test('the wheel cannot move the camera while a pot is held', () => {
  const { cam } = camera()
  const before = { focus: { ...cam.focus }, distance: cam.distance }

  cam.zoomAt(100, 200, 0.5, true)

  expect({ focus: cam.focus, distance: cam.distance }).toEqual(before)
  cam.zoomAt(100, 200, 0.5, false)
  expect(cam.distance).toBeLessThan(before.distance)
})

test('nothing in a held frame moves the camera: steps leave it where it is and an inset waits for release', () => {
  const { cam } = camera()
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  cam.follow()
  const focus = { ...cam.focus }

  cam.setInset({ left: 0, right: 0, top: 60, bottom: 300 }, true)
  run(cam, 1, { frozen: true, hero: { x: 2, z: 2 } })

  expect(cam.focus).toEqual(focus)
  expect(cam.inset.bottom).toBe(120)
  cam.step(1 / 60, still)
  expect(cam.inset.bottom).toBe(300)
})

test('the first inset frames the view it rests on again in the uncovered area, later ones leave it where it is', () => {
  const { cam } = camera()
  cam.lookAt([YARD], true)
  const uncovered = at(cam)

  cam.setInset({ left: 0, right: 0, top: 60, bottom: 320 }, false)
  const framed = at(cam)
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 340 }, false)

  expect(framed).not.toEqual(uncovered)
  expect(at(cam)).toEqual(framed)
  const fresh = camera().cam
  fresh.setInset({ left: 0, right: 0, top: 60, bottom: 320 }, false)
  fresh.lookAt([YARD], true)
  expect(framed).toEqual(at(fresh))
})

test('a yard picked before the first inset stays picked through it, framed in the uncovered area', () => {
  const { cam } = camera()
  const HOME = { x: 26, y: 26, w: 6, h: 4 }
  cam.lookAt([HOME], true)
  cam.lookAt([YARD], true)

  cam.setInset({ left: 0, right: 0, top: 60, bottom: 320 }, false)

  const picked = camera().cam
  picked.setInset({ left: 0, right: 0, top: 60, bottom: 320 }, false)
  picked.lookAt([YARD], true)
  expect(at(cam)).toEqual(at(picked))
})

test('a tall pot sheet slides its hidden pot into view at the same zoom, and closing it glides back to the earlier view', () => {
  const { cam } = camera()
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  const earlier = at(cam)
  const pot = { x: 12, y: 11, w: 2, h: 2 }
  cam.noteSheet(pot)

  cam.setInset({ left: 0, right: 0, top: 60, bottom: 520 }, false)
  run(cam, 3)
  const centre = cam.centre()
  expect(Math.hypot(centre.x - 13, centre.z - 12)).toBeLessThan(1)
  expect(cam.distance).toBeCloseTo(earlier.distance, 1)

  cam.noteSheet(null)
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  run(cam, 3)
  expect(cam.focus.x).toBeCloseTo(earlier.focus.x, 1)
  expect(cam.focus.z).toBeCloseTo(earlier.focus.z, 1)
  expect(cam.distance).toBeCloseTo(earlier.distance, 1)
})

test("a short sheet over a decoration slides the piece above it, changing nothing else", () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  const gazebo = { x: 17, y: 19, w: 2, h: 2 }
  cam.focus = { x: 18, z: 14 }
  run(cam, 1)
  const zoom = cam.distance
  cam.noteSheet(gazebo)

  cam.setInset({ ...PHONE_HUD, bottom: 0.24 * 932 }, false)
  run(cam, 3)

  for (const corner of cornersOf(gazebo)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
  expect(cam.distance).toBeCloseTo(zoom, 1)
})

test('a sheet over a piece already in view leaves the camera where it is, however tall it rises', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  run(cam, 1)
  const rest = at(cam)
  const piece = { x: 21, y: 9, w: 1, h: 1 }
  expect(inOpen(cam, TALL_PHONE, { x: 21, z: 9 })).toBe(true)
  cam.noteSheet(piece)

  cam.setInset({ ...PHONE_HUD, bottom: 0.45 * 932 }, false)
  run(cam, 3)
  cam.noteSheet(null)
  cam.setInset(PHONE_HUD, false)
  run(cam, 3)

  expect(at(cam)).toEqual(rest)
})

test('lowering a sheet leaves the view on its piece, and a pan under it makes the view the player\'s when it closes', () => {
  const { cam } = camera()
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  cam.noteSheet(YARD)
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 520 }, false)
  run(cam, 3)
  const shown = at(cam)

  cam.setInset({ left: 0, right: 0, top: 60, bottom: 300 }, false)
  run(cam, 3)
  expect(at(cam)).toEqual(shown)

  cam.panStart(195, 200)
  cam.panMove(195, 260)
  cam.panEnd(false)
  run(cam, 1)
  const panned = at(cam)
  cam.noteSheet(null)
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  run(cam, 3)

  expect(at(cam)).toEqual(panned)
})

test('a visit under an open pot sheet keeps the view on the pot and never chases the hero', () => {
  const { cam } = camera()
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  cam.noteSheet(YARD)
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 520 }, false)
  run(cam, 3)
  const shown = at(cam)

  cam.visit(YARD, 0, { x: 2, z: 36 }, false)
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 290 }, false)
  run(cam, 3, { frozen: false, hero: { x: 2, z: 36 } })

  expect(cam.mode.kind).not.toBe('follow')
  expect(at(cam)).toEqual(shown)
})

test('a zoom under an open sheet still keeps a later visit from chasing the hero away from it', () => {
  const { cam } = camera({ left: 0, top: 0, width: 1280, height: 800 })
  cam.setInset({ left: 0, right: 420, top: 0, bottom: 0 }, false)
  cam.noteSheet(YARD)
  run(cam, 3)
  cam.zoomAt(430, 400, 0.6, false)
  run(cam, 1)
  const zoomed = at(cam)

  cam.visit(YARD, 0, { x: 2, z: 36 }, false)
  cam.follow()
  run(cam, 3, { frozen: false, hero: { x: 2, z: 36 } })

  expect(cam.mode.kind).not.toBe('follow')
  expect(at(cam)).toEqual(zoomed)
})

test('with reduced motion a visit under an open sheet leaves the view on the sheet\'s piece', () => {
  const { cam } = camera()
  cam.noteSheet(YARD)
  run(cam, 3)
  const shown = at(cam)

  cam.visit(YARD, 0, { x: 2, z: 36 }, true)

  expect(at(cam)).toEqual(shown)
})

const POT = { x: 4, y: 34, w: 1, h: 1 }
const walking = (cam: FarmCamera, seconds: number, from: Ground, to: Ground) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    const k = Math.min(1, t / seconds)
    cam.step(1 / 60, { frozen: false, hero: { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k } })
  }
}
const expectView = (cam: FarmCamera, view: { focus: Ground; distance: number }) => {
  expect(cam.focus.x).toBeCloseTo(view.focus.x, 2)
  expect(cam.focus.z).toBeCloseTo(view.focus.z, 2)
  expect(cam.distance).toBeCloseTo(view.distance, 2)
}

test('after a visit the view glides back to exactly where the player had it, zoom included', () => {
  const { cam } = camera()
  cam.distance = 14
  const before = at(cam)

  cam.visit(POT, HERO_TALL, HERO, false)
  walking(cam, 4, HERO, { x: 4.5, z: 33.5 })
  expect(cam.focus.z).toBeGreaterThan(before.focus.z + 3)
  cam.endVisits(false)
  run(cam, 4, { frozen: false, hero: { x: 4.5, z: 33.5 } })

  expectView(cam, before)
  expect(cam.mode.kind).toBe('free')
})

test('a queue of visits returns to the view from before the first, not one between them', () => {
  const { cam } = camera()
  cam.distance = 14
  const before = at(cam)

  cam.visit(POT, HERO_TALL, HERO, false)
  walking(cam, 4, HERO, { x: 4.5, z: 33.5 })
  cam.visit({ x: 34, y: 6, w: 1, h: 1 }, HERO_TALL, { x: 4.5, z: 33.5 }, false)
  walking(cam, 4, { x: 4.5, z: 33.5 }, { x: 34.5, z: 7.5 })
  cam.endVisits(false)
  run(cam, 4, { frozen: false, hero: { x: 34.5, z: 7.5 } })

  expectView(cam, before)
})

test('with reduced motion the view jumps back to where it was after the last visit', () => {
  const { cam } = camera()
  const before = at(cam)

  cam.visit(POT, HERO_TALL, HERO, true)
  expect(at(cam)).not.toEqual(before)
  cam.endVisits(true)

  expect(at(cam)).toEqual(before)
})

test('a pan, a zoom or Find me during a visit makes the view the player\'s: nothing is restored after it', () => {
  const hero = { x: 10, z: 28 }
  // A pan leaves the view where the player put it; a zoom and Find me keep it on the hero.
  const interrupts: [string, (cam: FarmCamera) => void, FarmCamera['mode']['kind']][] = [
    ['pan', (cam) => {
      cam.panStart(195, 300)
      cam.panMove(195, 400)
      cam.panEnd(false)
    }, 'free'],
    ['zoom', (cam) => cam.zoomAt(195, 422, 0.8, false), 'follow'],
    ['find me', (cam) => cam.findHero(), 'follow'],
  ]
  for (const [name, interrupt, kind] of interrupts) {
    const { cam } = camera()
    const before = at(cam)
    cam.visit(POT, HERO_TALL, HERO, false)
    walking(cam, 2, HERO, hero)
    interrupt(cam)
    run(cam, 1, { frozen: false, hero })
    const mine = at(cam)

    cam.endVisits(false)
    run(cam, 4, { frozen: false, hero })

    expect(cam.mode.kind, name).toBe(kind)
    expect(Math.hypot(cam.focus.x - before.focus.x, cam.focus.z - before.focus.z), name).toBeGreaterThan(1)
    const ends = kind === 'free' ? mine.focus : hero
    expect(Math.hypot(cam.focus.x - ends.x, cam.focus.z - ends.z), name).toBeLessThan(0.001)
    if (kind === 'free') expect(cam.distance, name).toBe(mine.distance)
  }
})

test('cancelled visits restore nothing, then or on a later visit', () => {
  const { cam } = camera()
  cam.visit(POT, HERO_TALL, HERO, false)
  walking(cam, 2, HERO, { x: 10, z: 28 })
  cam.cancelVisits()
  cam.stopFollowing()
  run(cam, 1)
  const later = at(cam)

  cam.visit(POT, HERO_TALL, { x: 10, z: 28 }, false)
  walking(cam, 3, { x: 10, z: 28 }, { x: 4.5, z: 33.5 })
  cam.endVisits(false)
  run(cam, 4, { frozen: false, hero: { x: 4.5, z: 33.5 } })

  expectView(cam, later)
})

test('a visit under an open sheet leaves the sheet to restore the view, not the visit', () => {
  const { cam } = camera()
  cam.noteSheet(YARD)
  run(cam, 3)
  const shown = at(cam)

  cam.visit(YARD, 0, { x: 2, z: 36 }, false)
  cam.endVisits(false)
  run(cam, 3)

  expect(at(cam)).toEqual(shown)
})

test('tapping a pot while following stops the chase, frames the pot above its sheet, and closing restores the view and zoom', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([WEST], true)
  cam.follow()
  run(cam, 1, { frozen: false, hero: { x: 24, z: 10 } })
  const earlier = at(cam)
  const lemon = { x: 22, y: 15, w: 2, h: 2 }

  cam.noteSheet(lemon)
  cam.setInset({ ...PHONE_HUD, bottom: 0.62 * 932 }, false)
  for (let t = 0; t < 3; t += 1 / 60) cam.step(1 / 60, { frozen: false, hero: { x: 24 - t, z: 10 + t } })

  expect(cam.mode.kind).not.toBe('follow')
  for (const corner of cornersOf(lemon)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
  expect(across(cam, TALL_PHONE, lemon)).toBeGreaterThanOrEqual(64)
  expect(across(cam, TALL_PHONE, lemon)).toBeLessThan(68)

  cam.noteSheet(null)
  cam.setInset(PHONE_HUD, false)
  run(cam, 4, { frozen: false, hero: { x: 22, z: 14 } })
  expect(cam.focus.x).toBeCloseTo(earlier.focus.x, 2)
  expect(cam.focus.z).toBeCloseTo(earlier.focus.z, 2)
  expect(cam.distance).toBeCloseTo(earlier.distance, 2)
})

test('walking while a sheet is open leaves the camera still; Find me takes it back', () => {
  const { cam } = camera()
  cam.noteSheet({ x: 20, y: 24, w: 1, h: 1 })
  run(cam, 3)
  const rest = at(cam)

  cam.follow()
  run(cam, 1, { frozen: false, hero: { x: 2, z: 30 } })
  expect(at(cam)).toEqual(rest)

  cam.findHero()
  expect(cam.mode.kind).toBe('follow')
})

test('a piece brought out where it already shows leaves the view and zoom alone', () => {
  const cam = garden(LAPTOP)
  cam.setInset({ left: 0, right: 0, top: 150, bottom: 120 }, false)
  run(cam, 1)
  const rest = at(cam)

  cam.reveal({ x: 20, y: 15, w: 3, h: 3 })
  run(cam, 2)

  expect(at(cam)).toEqual(rest)
})

test('a piece brought out out of sight slides into the uncovered area at the same zoom', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([EAST], true)
  const zoom = cam.distance
  const piece = { x: 26, y: 20, w: 2, h: 2 }

  cam.reveal(piece)
  run(cam, 3)

  for (const corner of cornersOf(piece)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
  expect(cam.distance).toBeCloseTo(zoom, 1)
})

test('a quick flick coasts on for well under half of the drag', () => {
  vi.useFakeTimers()
  const { cam } = camera()
  cam.distance = 14
  cam.focus = { x: 20, z: 20 }
  run(cam, 1)
  const start = { ...cam.focus }
  cam.panStart(195, 300)
  for (let k = 1; k <= 18; k++) {
    vi.advanceTimersByTime(16)
    cam.panMove(195, 300 + (120 * k) / 18)
    cam.step(1 / 60, still)
  }
  const dragged = Math.hypot(cam.focus.x - start.x, cam.focus.z - start.z)
  const released = { ...cam.focus }
  cam.panEnd(true)
  run(cam, 3)

  const coasted = Math.hypot(cam.focus.x - released.x, cam.focus.z - released.z)
  expect(coasted).toBeGreaterThan(0.05 * dragged)
  expect(coasted).toBeLessThan(0.35 * dragged)
})

test('a visit zooms out to show a far hero with his pot, and back in to where it was as he arrives', () => {
  const { cam } = camera()
  cam.distance = 12
  cam.setAlongside({ x: 12, y: 12, w: 1, h: 1 })
  cam.follow()

  run(cam, 3, { frozen: false, hero: { x: 36, z: 36 } })
  expect(cam.distance).toBeGreaterThan(20)
  run(cam, 4, { frozen: false, hero: { x: 12.5, z: 13.5 } })
  expect(cam.distance).toBeCloseTo(12, 0)
})

test('a sheet that has closed leaves no pot behind for a later tall inset to fly to', () => {
  const { cam } = camera()
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  cam.noteSheet(YARD)
  cam.noteSheet(null)
  const distance = cam.distance

  cam.setInset({ left: 0, right: 0, top: 60, bottom: 520 }, false)
  run(cam, 3)

  expect(cam.distance).toBeCloseTo(distance)
})

test('the view is steady at rest, coasting or following, and not under a finger or in a glide', () => {
  vi.useFakeTimers()
  const { cam } = camera()
  expect(cam.step(1 / 60, still)).toBe(true)

  cam.panStart(195, 422)
  vi.advanceTimersByTime(16)
  cam.panMove(195, 380)
  expect(cam.step(1 / 60, still)).toBe(false)
  cam.panEnd(true)
  expect(cam.step(1 / 60, still)).toBe(true)

  cam.lookAt([YARD], false)
  expect(cam.step(1 / 60, still)).toBe(false)
  run(cam, 4)
  expect(cam.step(1 / 60, still)).toBe(true)

  cam.follow()
  expect(cam.step(1 / 60, still)).toBe(true)
})

test('following keeps the hero in the middle of the uncovered area', () => {
  const { cam } = camera()
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 300 }, false)
  cam.follow()

  run(cam, 4)

  const centre = cam.centre()
  expect(centre.x).toBeCloseTo(HERO.x, 1)
  expect(centre.z).toBeCloseTo(HERO.z, 1)
})

test('arranging stops following, so the camera holds still instead of chasing the hero', () => {
  const { cam } = camera()
  cam.follow()

  cam.stopFollowing()
  const focus = { ...cam.focus }
  run(cam, 1, { frozen: false, hero: { x: 2, z: 30 } })

  expect(cam.focus.x).toBeCloseTo(focus.x)
})

test('a yard frame or an inset that arrives during a pan waits until the pan ends', () => {
  const { cam } = camera()
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  cam.panStart(195, 422)

  cam.lookAt([YARD], false)
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 300 }, false)
  run(cam, 0.5)

  expect(cam.mode.kind).toBe('pan')
  expect(cam.inset.bottom).toBe(120)
  cam.panEnd(false)
  cam.step(1 / 60, still)
  expect(cam.inset.bottom).toBe(300)
})

const LAPTOP = { left: 0, top: 0, width: 1280, height: 800 }

// The ground at the screen's four corners lies on the world: the map and the woods round it, or the crowns of the
// trees past their far edge.
function showsOnlyWorld(cam: FarmCamera, view = PHONE) {
  for (const [x, y] of [
    [0, 0],
    [view.width, 0],
    [0, view.height],
    [view.width, view.height],
  ]) {
    const seen = cam.groundUnder(x, y)
    expect(seen?.x).toBeGreaterThanOrEqual(-RIM - 1e-6)
    expect(seen?.x).toBeLessThanOrEqual(40 + RIM + 1e-6)
    expect(seen?.z).toBeGreaterThanOrEqual(-RIM - 1.5 - 1e-6)
    expect(seen?.z).toBeLessThanOrEqual(40 + RIM + 1e-6)
  }
}

test('a pinch zooms about the ground between the fingers, even with both fingers moving before a frame', () => {
  const { cam } = camera()
  cam.distance = 24
  let a = [150, 500]
  let b = [250, 500]
  const middle = () => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const
  const spread = () => Math.hypot(a[0] - b[0], a[1] - b[1])
  cam.panStart(...middle())
  const grabbed = cam.groundUnder(...middle())
  for (let k = 0; k < 20; k++) {
    for (const finger of [a, b]) {
      const before = spread()
      finger[0] += finger === a ? -6 : 6
      finger[1] -= 2
      cam.zoomAt(...middle(), before / spread(), false)
      cam.panMove(...middle())
    }
    cam.step(1 / 60, still)
  }

  expect(cam.distance).toBeLessThan(15)
  const under = cam.groundUnder(...middle())
  expect(under?.x).toBeCloseTo(grabbed?.x ?? NaN, 3)
  expect(under?.z).toBeCloseTo(grabbed?.z ?? NaN, 3)
})

test('pinching all the way out stops where the world still covers the screen', () => {
  for (const view of [PHONE, LAPTOP]) {
    const { cam } = camera(view)
    cam.zoomAt(view.width / 2, view.height / 2, 20, false)
    run(cam, 2)
    showsOnlyWorld(cam, view)
    expect(cam.atLimit().farthest).toBe(true)
  }
})

test('a fast fling towards the edge glides out a little and settles back, never showing past the world', () => {
  vi.useFakeTimers()
  for (const [dx, dy] of [
    [-300, 400],
    [300, -400],
    [0, 600],
  ]) {
    const { cam } = camera()
    cam.distance = 18
    run(cam, 1)
    cam.panStart(195, 422)
    for (let k = 1; k <= 6; k++) {
      vi.advanceTimersByTime(16)
      cam.panMove(195 + (dx * k) / 6, 422 + (dy * k) / 6)
      cam.step(1 / 60, still)
      showsOnlyWorld(cam)
    }
    cam.panEnd(true)
    const { velocity } = cam.mode.kind === 'free' ? cam.mode : { velocity: { x: 0, z: 0 } }
    expect(Math.hypot(velocity.x, velocity.z)).toBeGreaterThan(5)
    for (let k = 0; k < 180; k++) {
      cam.step(1 / 60, still)
      showsOnlyWorld(cam)
    }
  }
})

test('a visit near the world edge beside an open panel keeps its zoom and shows the hero beside the panel', () => {
  const { cam } = camera(LAPTOP)
  cam.setInset({ left: 400, right: 0, top: 80, bottom: 120 }, false)
  cam.distance = 20
  cam.setAlongside({ x: 6, y: 12, w: 1, h: 1 })
  cam.follow()

  const hero = { x: 6, z: 14 }
  for (let k = 0; k < 300; k++) {
    cam.step(1 / 60, { frozen: false, hero })
    showsOnlyWorld(cam, LAPTOP)
  }

  expect(cam.distance).toBeCloseTo(20, 1)
  expect(inOpen(cam, LAPTOP, hero)).toBe(true)
  expect(inOpen(cam, LAPTOP, { x: 6.5, z: 12.5 })).toBe(true)
})

test('a yard chosen while arranging stays where it landed as a panel rises over it', () => {
  const { cam } = camera()
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  cam.lookAt([YARD], true)
  const rest = at(cam)

  cam.setInset({ left: 0, right: 0, top: 60, bottom: 360 }, false)
  run(cam, 3)

  expect(at(cam)).toEqual(rest)
})

test('a sheet beside the view frames its pot when the camera is not following, and closing it goes back', () => {
  const { cam } = camera(LAPTOP)
  cam.distance = 22
  run(cam, 1)
  cam.setInset({ left: 0, right: 0, top: 80, bottom: 120 }, false)
  const earlier = { ...cam.focus }
  cam.noteSheet({ x: 26, y: 20, w: 1, h: 1 })

  cam.setInset({ left: 0, right: 420, top: 80, bottom: 120 }, false)
  run(cam, 3)
  const centre = cam.centre()
  expect(Math.hypot(centre.x - 26.5, centre.z - 20.5)).toBeLessThan(1)

  cam.noteSheet(null)
  cam.setInset({ left: 0, right: 0, top: 80, bottom: 120 }, false)
  run(cam, 3)
  expect(cam.focus.x).toBeCloseTo(earlier.x, 1)
  expect(cam.focus.z).toBeCloseTo(earlier.z, 1)
})

// The owner's garden in round 3: a 42 by 30 map with a wide yard east and a square one west, grass between them.
const EAST = { x: 5, y: 9, w: 10, h: 3 }
const WEST = { x: 21, y: 9, w: 9, h: 9 }
const TALL_PHONE = { left: 0, top: 0, width: 430, height: 932 }
const PHONE_HUD = { left: 0, right: 0, top: 160, bottom: 175 }

function garden(view: Viewport) {
  const cam = new FarmCamera(() => view)
  cam.setMap(42, 30, [EAST, WEST])
  cam.focus = { x: 21, z: 16 }
  cam.distance = 25
  return cam
}

function pixel(cam: FarmCamera, view: Viewport, point: Ground & { y?: number }) {
  const [x, y] = screenOf(point, cam.focus, cam.distance, view.width / view.height)
  return { x: ((x + 1) / 2) * view.width, y: ((1 - y) / 2) * view.height }
}

function inOpen(cam: FarmCamera, view: Viewport, point: Ground & { y?: number }) {
  const { x, y } = pixel(cam, view, point)
  const { left, right, top, bottom } = cam.inset
  return x >= left && x <= view.width - right && y >= top && y <= view.height - bottom
}

const cornersOf = ({ x, y, w, h }: Box) => [
  { x, z: y },
  { x: x + w, z: y },
  { x, z: y + h },
  { x: x + w, z: y + h },
]

const COTTAGE = { x: 3, y: 2, w: 5, h: 3 }
const SHOP = { x: 34, y: 2, w: 5, h: 3 }

test.each([
  ['phone', TALL_PHONE, PHONE_HUD],
  ['laptop', LAPTOP, { left: 380, right: 0, top: 150, bottom: 120 }],
] as const)('a visit from the nearest zoom frames the whole of a tall plant and the hero beside it at %s size', (_, view, hud) => {
  const cam = garden(view)
  cam.setInset(hud, false)
  cam.zoomAt(view.width / 2, view.height / 2, 0.01, false)
  const lemon = { x: 21, y: 10, w: 2, h: 2 }
  cam.setAlongside(lemon, 3.4)
  cam.follow()

  const hero = { x: 23.45, z: 12.15 }
  run(cam, 4, { frozen: false, hero })

  for (const corner of cornersOf(lemon)) {
    expect(inOpen(cam, view, corner)).toBe(true)
    expect(inOpen(cam, view, { ...corner, y: 3.4 })).toBe(true)
  }
  expect(inOpen(cam, view, { ...hero, y: HERO_TALL })).toBe(true)
})

test('Overview on a portrait phone fits both yards and the cottage, showing past the world only into the distance', () => {
  const cam = new FarmCamera(() => TALL_PHONE)
  cam.setMap(54, 40, [EAST, WEST])
  cam.setInset(PHONE_HUD, false)

  cam.overview([EAST, WEST, COTTAGE], false)
  run(cam, 4)

  expect(cam.mode.kind).toBe('free')
  for (const corner of [EAST, WEST, COTTAGE].flatMap(cornersOf)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
  expect(cam.groundUnder(0, 932)?.z).toBeLessThanOrEqual(40 + RIM)
})

test('Overview on a laptop frames the whole farm as a yard framing would', () => {
  const farm = [EAST, WEST, COTTAGE, SHOP]
  const cam = garden(LAPTOP)
  cam.overview(farm, true)
  const framed = garden(LAPTOP)
  framed.lookAt(farm, true)

  expect(cam.focus).toEqual(framed.focus)
  expect(cam.distance).toBeCloseTo(framed.distance)
})

test('a yard chosen on a portrait phone shows whole between the HUD and the dock, as Arrange frames it', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)

  cam.lookAt([WEST], true)

  for (const corner of cornersOf(WEST)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
  const centre = cam.centre()
  expect(Math.hypot(centre.x - 25.5, centre.z - 13.5)).toBeLessThan(0.6)
})

test('zooming all the way out from a yard on a phone keeps the yard whole and in the middle', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([WEST], true)

  for (let k = 0; k < 12; k++) {
    cam.zoomAt(215, 466, 1.25, false)
    run(cam, 0.2)
  }

  for (const corner of cornersOf(WEST)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
  expect(Math.abs(pixel(cam, TALL_PHONE, { x: 25.5, z: 13.5 }).x - 215)).toBeLessThan(15)
})

test('the zoom tells when it has reached its nearest and its farthest', () => {
  const cam = garden(TALL_PHONE)
  expect(cam.atLimit()).toEqual({ nearest: false, farthest: false })

  cam.zoomAt(215, 466, 0.01, false)
  expect(cam.atLimit()).toEqual({ nearest: true, farthest: false })
  cam.zoomAt(215, 466, 1000, false)
  expect(cam.atLimit()).toEqual({ nearest: false, farthest: true })
})

test('Find me by the cottage door frames him beside the Today panel at a comfortable distance, and the zoom still works', () => {
  const cam = garden(LAPTOP)
  cam.setInset({ left: 380, right: 0, top: 150, bottom: 120 }, false)
  const hero = { x: 5.5, z: 6.5 }

  cam.findHero()
  run(cam, 4, { frozen: false, hero })

  const shown = pixel(cam, LAPTOP, hero)
  expect(Math.abs(shown.x - (380 + 1280) / 2)).toBeLessThan(40)
  expect(Math.abs(shown.y - (150 + 800 - 120) / 2)).toBeLessThan(40)
  expect(cam.distance).toBeGreaterThan(2.2 * nearestFor(1280 / 800))
  const comfortable = cam.distance
  cam.zoomAt(640, 400, 1.25, false)
  run(cam, 2, { frozen: false, hero })
  expect(cam.distance).toBeCloseTo(comfortable * 1.25, 1)
  cam.zoomAt(640, 400, 0.8, false)
  cam.zoomAt(640, 400, 0.8, false)
  run(cam, 2, { frozen: false, hero })
  expect(cam.distance).toBeCloseTo(comfortable * 0.8, 1)
})

test('Find me on a phone stands well back from him, not in his face', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  const hero = { x: 25, z: 12 }

  cam.findHero()
  run(cam, 4, { frozen: false, hero })

  expect(cam.distance).toBeGreaterThan(2.2 * nearestFor(430 / 932))
  expect(inOpen(cam, TALL_PHONE, hero)).toBe(true)
})

test('a visit across the yards on a phone keeps the hero and the pot above the dipped sheet the whole way', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset({ ...PHONE_HUD, bottom: 0.34 * 932 }, false)
  cam.lookAt([WEST], true)
  const cherry = { x: 9, y: 9, w: 2, h: 2 }
  cam.setAlongside(cherry)
  cam.follow()

  const from = { x: 22.5, z: 11.5 }
  const to = { x: 11.5, z: 11.5 }
  for (let t = 0; t <= 8; t += 1 / 60) {
    const k = Math.min(1, t / 6)
    const hero = { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k }
    cam.step(1 / 60, { frozen: false, hero })
    if (t < 1) continue
    expect(inOpen(cam, TALL_PHONE, hero)).toBe(true)
    for (const corner of cornersOf(cherry)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
  }
})

test('the yard view after a visit eases into whatever the sheet leaves open as it rises back', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset({ ...PHONE_HUD, bottom: 0.34 * 932 }, false)

  cam.lookAt([WEST], false)
  run(cam, 0.1)
  cam.setInset({ ...PHONE_HUD, bottom: 0.62 * 932 }, false)
  run(cam, 3)

  const middle = pixel(cam, TALL_PHONE, { x: 25.5, z: 13.5 })
  expect(Math.abs(middle.x - 215)).toBeLessThan(15)
  expect(Math.abs(middle.y - (160 + 932 * 0.38) / 2)).toBeLessThan(40)
})

test('a panel opening or closing over a resting view leaves the camera where it is', () => {
  const cam = garden(LAPTOP)
  cam.setInset({ left: 0, right: 0, top: 150, bottom: 120 }, false)
  run(cam, 1)
  const rest = { focus: { ...cam.focus }, distance: cam.distance }

  cam.setInset({ left: 380, right: 0, top: 150, bottom: 120 }, false)
  run(cam, 2)
  cam.setInset({ left: 0, right: 420, top: 150, bottom: 120 }, false)
  run(cam, 2)

  expect({ focus: cam.focus, distance: cam.distance }).toEqual(rest)
})

test('the farthest zoom on a laptop shows the whole farm with room for roofs above it, and still pans', () => {
  const cam = garden(LAPTOP)
  cam.zoomAt(640, 400, 1000, false)
  run(cam, 2)

  for (const corner of [
    { x: 0, z: -1 },
    { x: 42, z: -1 },
    { x: 2, z: 26 },
    { x: 40, z: 26 },
  ]) {
    const { x, y } = pixel(cam, LAPTOP, corner)
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x).toBeLessThanOrEqual(1280)
    expect(y).toBeGreaterThanOrEqual(0)
    expect(y).toBeLessThanOrEqual(800)
  }
  const before = { ...cam.focus }
  cam.panStart(640, 400)
  cam.panMove(640, 300)
  run(cam, 0.1)
  cam.panEnd(false)
  run(cam, 2)
  expect(cam.focus.z).not.toBeCloseTo(before.z, 1)
})

test('a tour plays to its last stop and nothing else takes the camera on the way', () => {
  const { cam } = camera()
  const end = cam.framing([YARD])
  cam.tour({ seconds: 9, stops: [{ focus: { x: 20, z: 30 }, distance: 40 }, end] })
  expect(cam.focus).toEqual({ x: 20, z: 30 })

  run(cam, 4)
  cam.lookAt([{ x: 30, y: 30, w: 2, h: 2 }], false)
  cam.follow()
  cam.findHero()
  cam.setInset({ left: 0, right: 0, top: 120, bottom: 200 }, false)
  expect(cam.touring).toBe(true)

  run(cam, 5.1)
  expect(cam.touring).toBe(false)
  expect(cam.focus).toEqual(end.focus)
  expect(cam.distance).toBe(end.distance)
  expect(cam.inset.bottom).toBe(200)
})

test('ending a tour early lands on its last stop at once', () => {
  const { cam } = camera()
  const end = cam.framing([YARD])
  cam.tour({ seconds: 9, stops: [{ focus: { x: 20, z: 30 }, distance: 40 }, end] })
  run(cam, 2)

  cam.endTour()

  expect(cam.mode.kind).toBe('free')
  expect(cam.focus).toEqual(end.focus)
  run(cam, 1)
  expect(cam.focus.x).toBeCloseTo(end.focus.x)
  expect(cam.focus.z).toBeCloseTo(end.focus.z)
})

test.each([
  ['phone', TALL_PHONE, { ...PHONE_HUD, bottom: 0.42 * 932 }, WEST],
  ['laptop', LAPTOP, { left: 0, right: 0, top: 100, bottom: 150 }, EAST],
] as const)('Landscape at %s size eases from far out to a yard zoom about the middle of the view', (_, view, hud, yard) => {
  const cam = garden(view)
  cam.setInset(hud, false)
  cam.lookAt([yard], true)
  cam.zoomAt(view.width / 2, view.height / 2, 3, false)
  run(cam, 1)
  const middle = cam.centre()
  const far = cam.distance
  const nearest = cam.nearest([EAST, WEST]) ?? yard

  cam.yardZoom()
  cam.step(1 / 60, still)
  expect(cam.distance).toBeGreaterThan(far * 0.9)
  run(cam, 4)

  expect(cam.distance).toBeLessThan(far * 0.8)
  const after = cam.centre()
  expect(Math.hypot(after.x - middle.x, after.z - middle.z)).toBeLessThan(2.5)
  expect(nearest).toBe(yard)
  const side = Math.max(yard.w, yard.h) - 1
  const square = { x: after.x - side / 2, y: after.z - side / 2, w: side, h: side }
  for (const corner of cornersOf(square)) expect(inOpen(cam, view, corner)).toBe(true)
})

test('the nearest yard is the one closest to the middle of the uncovered area', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([EAST], true)
  expect(cam.nearest([EAST, WEST])).toBe(EAST)
  cam.lookAt([WEST], true)
  expect(cam.nearest([EAST, WEST])).toBe(WEST)
})

test('a view resumed in a new scene stays exactly where it was through the first inset', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([EAST], true)
  const saved = cam.snapshot()

  const next = new FarmCamera(() => TALL_PHONE)
  next.setMap(42, 30, [EAST, WEST])
  next.resume(saved)
  next.setInset(PHONE_HUD, false)
  run(next, 1)

  expect(at(next)).toEqual({ focus: saved.focus, distance: saved.distance })
})

// The owner's garden in round 7: the same yards on a 54 by 40 world, the land for sale round them included.
const CHERRY = { x: 5, y: 10, w: 2, h: 2 }
const SHED = { x: 10, y: 2, w: 3, h: 3 }
const LAPTOP_HUD = { left: 0, right: 0, top: 64, bottom: 84 }
const TODAY_PANEL = { ...LAPTOP_HUD, left: 388 }
const R7_PHONE_HUD = { left: 0, right: 0, top: 168, bottom: 84 }

function roundSeven(view: Viewport) {
  const cam = new FarmCamera(() => view)
  cam.setMap(54, 40, [EAST, WEST])
  return cam
}

test('a visit answered from the Today panel frames the pot beside the panel, not under it, all the way there', () => {
  const cam = roundSeven(LAPTOP)
  cam.setInset(LAPTOP_HUD, false)
  cam.lookAt([EAST, WEST, COTTAGE, SHED, SHOP], true)
  cam.setInset(TODAY_PANEL, false)
  const from = { x: 24.5, z: 8.5 }
  const to = { x: 7.5, z: 12.5 }

  cam.visit(CHERRY, HERO_TALL, from, false)
  run(cam, 1.5, { frozen: false, hero: from })
  for (let t = 0; t < 6; t += 1 / 60) {
    const k = Math.min(1, t / 5)
    cam.step(1 / 60, { frozen: false, hero: { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k } })
    for (const corner of cornersOf(CHERRY)) expect(inOpen(cam, LAPTOP, corner)).toBe(true)
  }
  expect(inOpen(cam, LAPTOP, { ...to, y: HERO_TALL })).toBe(true)
})

test.each([
  ['cottage', COTTAGE],
  ['shed', SHED],
])('zoomed right out on a phone, a drag brings the %s out from under the HUD', (_, building) => {
  const cam = roundSeven(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([EAST], true)
  cam.zoomAt(215, 466, 100, false)

  cam.panStart(215, 300)
  cam.panMove(215, 900)
  cam.panEnd(false)
  run(cam, 2)

  for (const corner of cornersOf(building)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
})

test.each([
  ['east', EAST, PHONE, R7_PHONE_HUD],
  ['west', WEST, PHONE, R7_PHONE_HUD],
  ['east', EAST, TALL_PHONE, PHONE_HUD],
  ['west', WEST, TALL_PHONE, PHONE_HUD],
] as const)('the %s yard is framed whole on a phone, the pot at its edge and the plant in it included', (_, yard, view, hud) => {
  const cam = roundSeven(view)
  cam.setInset(hud, false)

  cam.lookAt([yard], true)

  for (const corner of cornersOf(yard)) expect(inOpen(cam, view, corner)).toBe(true)
  if (yard === EAST) for (const corner of cornersOf(CHERRY)) expect(inOpen(cam, view, { ...corner, y: 1.5 })).toBe(true)
})

test('a view resumed during a glide the new scene began stays at its own zoom once following', () => {
  const cam = roundSeven(LAPTOP)
  cam.setInset(LAPTOP_HUD, false)
  cam.lookAt([WEST], true)
  cam.zoomAt(640, 400, 1.5, false)
  const saved = cam.snapshot()

  const next = roundSeven(LAPTOP)
  next.reveal({ x: 9, y: 2, w: 3, h: 3 })
  next.resume(saved)
  next.follow()
  run(next, 3, { frozen: false, hero: { x: 11.5, z: 5.5 } })

  expect(next.distance).toBeCloseTo(saved.distance, 2)
})

test('a sheet that first reports covering the whole screen still lands its pot beside it, at the zoom it had', () => {
  const cam = roundSeven(LAPTOP)
  cam.setInset(LAPTOP_HUD, false)
  cam.lookAt([EAST, WEST, COTTAGE, SHED, SHOP], true)
  const zoom = cam.distance
  const lemon = { x: 21, y: 10, w: 2, h: 2 }

  cam.noteSheet(lemon)
  cam.setInset({ ...LAPTOP_HUD, right: 1280 }, false)
  cam.step(1 / 60, still)
  cam.setInset({ ...LAPTOP_HUD, right: 444 }, false)
  run(cam, 3)

  expect(cam.distance).toBeCloseTo(zoom, 1)
  for (const corner of cornersOf(lemon)) expect(inOpen(cam, LAPTOP, corner)).toBe(true)
})

test.each([
  ['phone', TALL_PHONE, { ...PHONE_HUD, bottom: 0.62 * 932 }, { x: 25, y: 38, w: 1, h: 1 }],
  ['laptop', LAPTOP, { ...LAPTOP_HUD, right: 444 }, { x: 52, y: 20, w: 1, h: 1 }],
] as const)('a sheet\'s pot by the world\'s edge comes out from under the sheet at %s size', (_, view, hud, pot) => {
  const cam = roundSeven(view)
  cam.setInset({ ...hud, right: 0, bottom: LAPTOP_HUD.bottom }, false)
  cam.lookAt([pot], true)
  cam.zoomAt(view.width / 2, view.height / 2, 2, false)

  cam.noteSheet(pot)
  cam.setInset(hud, false)
  run(cam, 3)

  for (const corner of cornersOf(pot)) expect(inOpen(cam, view, corner)).toBe(true)
})

// A screen that turns from a laptop into a phone, as a browser window narrowed to phone width does, with the home view
// the scene asks for: both yards and the cottage on a wide screen, the busier yard on a tall one.
function turning() {
  const view = { ...LAPTOP }
  const cam = roundSeven(view)
  const home = () => (cam.aspect() < 1 ? [widened(WEST)] : [EAST, WEST, COTTAGE])
  const narrow = () => {
    Object.assign(view, TALL_PHONE)
    cam.setInset(R7_PHONE_HUD, false)
  }
  cam.setInset(LAPTOP_HUD, false)
  return { cam, home, narrow }
}

const near = (a: { focus: Ground; distance: number }, b: { focus: Ground; distance: number }) => {
  expect(a.focus.x).toBeCloseTo(b.focus.x, 1)
  expect(a.focus.z).toBeCloseTo(b.focus.z, 1)
  expect(a.distance).toBeCloseTo(b.distance, 1)
}

test('a resize to phone width frames the home view the phone asks for', () => {
  const { cam, home, narrow } = turning()
  cam.lookAt(home, true)
  run(cam, 0.5)

  narrow()
  run(cam, 3)

  near(at(cam), cam.framing(home()))
  for (const corner of cornersOf(WEST)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
})

test('a resize leaves a view the player moved where he left it', () => {
  const { cam, home, narrow } = turning()
  cam.lookAt(home, true)
  cam.panStart(640, 400)
  cam.panMove(600, 420)
  cam.panEnd(false)
  run(cam, 0.5)
  const left = at(cam)

  narrow()
  run(cam, 0.5)

  expect(cam.distance).toBe(left.distance)
  expect(cam.focus).toEqual(left.focus)
})

test('a round begun while the view eases home comes back to the home view, not to where the ease was', () => {
  const { cam, home } = turning()
  cam.distance = 60
  cam.lookAt(home, false)
  cam.step(1 / 60, still)

  cam.visit(EAST, HERO_TALL, { x: 6, z: 10 }, false)
  run(cam, 2, { frozen: false, hero: { x: 6, z: 10 } })
  cam.endVisits(false)
  run(cam, 4)

  near(at(cam), cam.framing(home()))
})

test('a round that the screen turns to phone width during comes back to the phone\'s home view', () => {
  const { cam, home, narrow } = turning()
  cam.lookAt(home, true)

  cam.visit(EAST, HERO_TALL, { x: 6, z: 10 }, false)
  run(cam, 2, { frozen: false, hero: { x: 6, z: 10 } })
  narrow()
  cam.endVisits(false)
  run(cam, 4)

  near(at(cam), cam.framing(home()))
})

const TODAY_SHEET = { ...PHONE_HUD, bottom: 0.62 * 932 }
const ROUND_CARD = { ...PHONE_HUD, bottom: 0.34 * 932 }
const across = (cam: FarmCamera, view: Viewport, { x, y, w }: Box) =>
  pixel(cam, view, { x: x + w, z: y }).x - pixel(cam, view, { x, z: y }).x

test('a round started from the phone\'s Today sheet follows him to a pot on the other yard and comes back after, though the sheet closes after it starts', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([widened(WEST)], true)
  const home = at(cam)
  cam.noteSheet(spanning([EAST, WEST]))
  cam.setInset(TODAY_SHEET, false)
  run(cam, 3)
  const wide = at(cam)
  const from = { x: 24.5, z: 12.5 }
  const to = { x: 9.5, z: 11.5 }
  const pothos = { x: 8, y: 9, w: 1, h: 1 }

  cam.visit(pothos, HERO_TALL, from, false)
  cam.noteSheet(null)
  cam.setInset(ROUND_CARD, false)
  walking(cam, 6, from, to)
  run(cam, 2, { frozen: false, hero: to })

  expect(cam.mode.kind).toBe('follow')
  for (const corner of cornersOf(pothos)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
  expect(inOpen(cam, TALL_PHONE, { ...to, y: HERO_TALL })).toBe(true)
  expect(cam.nearest([EAST, WEST])).toBe(EAST)
  expect(cam.distance).toBeLessThan(wide.distance)
  cam.endVisits(false)
  cam.setInset(PHONE_HUD, false)
  run(cam, 4, { frozen: false, hero: to })
  near(at(cam), home)
})

test('a round held back by the phone\'s Today sheet follows on when the sheet closes, though the player zoomed under it', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([widened(WEST)], true)
  cam.noteSheet(spanning([EAST, WEST]))
  cam.setInset(TODAY_SHEET, false)
  run(cam, 3)
  cam.zoomAt(195, 200, 0.8, false)
  const from = { x: 24.5, z: 12.5 }
  const to = { x: 9.5, z: 11.5 }
  const pothos = { x: 8, y: 9, w: 1, h: 1 }

  cam.visit(pothos, HERO_TALL, from, false)
  run(cam, 1, { frozen: false, hero: from })
  expect(cam.mode.kind).not.toBe('follow')
  cam.noteSheet(null)
  cam.setInset(ROUND_CARD, false)
  walking(cam, 6, from, to)
  run(cam, 2, { frozen: false, hero: to })

  expect(cam.mode.kind).toBe('follow')
  for (const corner of cornersOf(pothos)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
})

test('a pot sheet opened and closed after the player pans away mid-round leaves the view where the player put it', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([EAST], true)
  const from = { x: 24.5, z: 12.5 }
  const pothos = { x: 8, y: 9, w: 1, h: 1 }
  cam.visit(pothos, HERO_TALL, from, false)
  run(cam, 1, { frozen: false, hero: from })

  cam.panStart(195, 300)
  cam.panMove(195, 380)
  cam.panEnd(false)
  run(cam, 1, { frozen: false, hero: from })
  const panned = at(cam)
  const lemon = { x: 22, y: 15, w: 2, h: 2 }
  cam.noteSheet(lemon)
  cam.setInset(TODAY_SHEET, false)
  run(cam, 3, { frozen: false, hero: from })
  cam.noteSheet(null)
  cam.setInset(PHONE_HUD, false)
  run(cam, 4, { frozen: false, hero: from })

  expect(cam.mode.kind).not.toBe('follow')
  near(at(cam), panned)
  cam.endVisits(false)
  run(cam, 2, { frozen: false, hero: from })
  near(at(cam), panned)
})

test('a pot sheet opened over the phone\'s wide view of both yards brings its pot close enough to pick out', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.noteSheet(spanning([EAST, WEST]))
  cam.setInset(TODAY_SHEET, false)
  run(cam, 3)
  const pepper = { x: 24, y: 12, w: 1, h: 1 }
  expect(across(cam, TALL_PHONE, pepper)).toBeLessThan(40)

  cam.noteSheet(pepper)
  run(cam, 3)

  expect(across(cam, TALL_PHONE, pepper)).toBeGreaterThanOrEqual(64)
  for (const corner of cornersOf(pepper)) expect(inOpen(cam, TALL_PHONE, corner)).toBe(true)
})

// The west yard's column of sheltered pots on a 390 by 844 phone, the yard switch under the header and a pot sheet
// open to half the screen.
const SMALL_PHONE = { left: 0, top: 0, width: 390, height: 844 }
const SWITCH_HUD = { left: 0, right: 0, top: 170, bottom: 175 }
const POT_SHEET = { ...SWITCH_HUD, bottom: 844 - 320 }
const FLEECED = 1.9

test.each([
  ['brinjal', { x: 24, y: 10, w: 1, h: 1 }],
  ['chilli', { x: 24, y: 11, w: 1, h: 1 }],
  ['okra', { x: 24, y: 12, w: 1, h: 1 }],
  ['banana pepper', { x: 24, y: 13, w: 1, h: 1 }],
])('a pot sheet opened from Today on a phone shows the whole %s under its cover, clear of the yard switch', (_, pot) => {
  const cam = garden(SMALL_PHONE)
  cam.setInset(SWITCH_HUD, false)
  cam.noteSheet(spanning([EAST, WEST]))
  cam.setInset({ ...SWITCH_HUD, bottom: 0.62 * 844 }, false)
  run(cam, 3)

  cam.noteSheet(pot, FLEECED)
  cam.setInset(POT_SHEET, false)
  run(cam, 3)

  for (const corner of cornersOf(pot)) {
    expect(inOpen(cam, SMALL_PHONE, corner)).toBe(true)
    expect(inOpen(cam, SMALL_PHONE, { ...corner, y: FLEECED })).toBe(true)
  }
  expect(across(cam, SMALL_PHONE, pot), 'close to the 64 px a sheet brings a pot to, as near as shows it whole').toBeGreaterThan(60)
})

test('a pot sheet leaving a strip too short to show its pot whole in its middle frames it whole, as close as fits', () => {
  const okra = { x: 24, y: 12, w: 1, h: 1 }
  const cam = garden(SMALL_PHONE)
  cam.setInset(SWITCH_HUD, false)
  cam.noteSheet(spanning([EAST, WEST]))
  run(cam, 3)

  cam.noteSheet(okra, FLEECED)
  cam.setInset({ ...SWITCH_HUD, bottom: 844 - 170 - 100 }, false)
  run(cam, 3)

  for (const corner of cornersOf(okra)) {
    expect(inOpen(cam, SMALL_PHONE, corner)).toBe(true)
    expect(inOpen(cam, SMALL_PHONE, { ...corner, y: FLEECED })).toBe(true)
  }
  expect(across(cam, SMALL_PHONE, okra)).toBeGreaterThan(40)
})

test('a laptop pot sheet whose pot already shows whole leaves the view where it is', () => {
  const cam = garden(LAPTOP)
  cam.setInset({ left: 380, right: 420, top: 64, bottom: 84 }, false)
  cam.lookAt([WEST], true)
  const before = at(cam)

  cam.noteSheet({ x: 24, y: 12, w: 1, h: 1 }, FLEECED)
  run(cam, 2)

  expect(at(cam)).toEqual(before)
})

const BED = { x: 14, y: 21, w: 8, h: 4 }
// A phone sheet raised to full height: nothing of the farm is left open under the HUD.
const FULL_SHEET = { ...PHONE_HUD, bottom: 932 - 48 }

test('a sheet that leaves no open area moves nothing, and the yard switch reads the middle of the view itself', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([EAST], true)
  const before = at(cam)

  cam.setInset(FULL_SHEET, false)
  cam.noteSheet(BED)
  run(cam, 2)

  expect(at(cam)).toEqual(before)
  expect(cam.nearest([EAST, WEST])).toBe(EAST)
  cam.noteSheet(null)
  cam.setInset(PHONE_HUD, false)
  run(cam, 2)
  expect(at(cam)).toEqual(before)
})

test('a sheet raised to full height over its revealed piece holds the reveal, and closing goes back to the view before', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([EAST], true)
  const before = at(cam)
  cam.setInset({ ...PHONE_HUD, bottom: 0.5 * 932 }, false)
  cam.noteSheet(BED)
  run(cam, 3)
  const revealed = at(cam)

  cam.setInset(FULL_SHEET, false)
  run(cam, 2)
  expect(at(cam)).toEqual(revealed)
  cam.noteSheet(null)
  cam.setInset(PHONE_HUD, false)
  run(cam, 4)
  near(at(cam), before)
})

test('leaving Arrange goes back to the view from before it, past a Landscape yard zoom', () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([EAST, WEST], true)
  run(cam, 0.5)
  const before = at(cam)

  cam.holdView()
  cam.yardZoom()
  run(cam, 4)
  expect(cam.distance).toBeLessThan(before.distance * 0.9)
  cam.releaseView()
  run(cam, 4)

  near(at(cam), before)
})

test("a pan in Arrange makes the view the player's, and leaving Arrange keeps it", () => {
  const cam = garden(TALL_PHONE)
  cam.setInset(PHONE_HUD, false)
  cam.lookAt([EAST, WEST], true)
  run(cam, 0.5)

  cam.holdView()
  cam.panStart(215, 466)
  cam.panMove(115, 466)
  cam.panEnd(false)
  run(cam, 1)
  const panned = at(cam)
  cam.releaseView()
  run(cam, 2)

  expect(at(cam)).toEqual(panned)
})

test('Landscape frames its square in what the tray leaves open, though the tray rises after the zoom began', () => {
  const cam = garden(LAPTOP)
  cam.setInset({ left: 0, right: 0, top: 64, bottom: 134 }, false)
  cam.lookAt([EAST, WEST], true)
  const middle = cam.centre()
  const yard = cam.nearest([EAST, WEST]) ?? WEST

  cam.yardZoom()
  cam.step(1 / 60, still)
  cam.setInset({ left: 0, right: 0, top: 64, bottom: 254 }, false)
  run(cam, 4)

  const after = cam.centre()
  expect(Math.hypot(after.x - middle.x, after.z - middle.z)).toBeLessThan(0.5)
  const side = Math.max(yard.w, yard.h)
  const square = { x: after.x - side / 2, y: after.z - side / 2, w: side, h: side }
  for (const corner of cornersOf(square)) expect(inOpen(cam, LAPTOP, corner)).toBe(true)
})

test.each([
  ['a laptop', 1280, 800, 150, demoFarm],
  ['a phone', 430, 932, 170, demoFarm],
  ['a laptop with all the land', 1280, 800, 150, demoLandFarm],
  ['a phone with all the land', 430, 932, 170, demoLandFarm],
])('zoomed all the way out and over the whole farm, the ground ends only at the horizon on %s', (_screen, width, height, hud, farm) => {
  const { world } = planFarm(farm)
  const { yards, cottage, shop } = farm.layout
  const cam = new FarmCamera(() => ({ left: 0, top: 0, width, height }))
  cam.setMap(world.right, world.bottom, yards)
  cam.setInset({ left: 0, right: 0, top: hud, bottom: 0 }, false)
  const corners = () =>
    [-RIM, world.right + RIM].map((x) => screenOf({ x, z: HORIZON.edge }, cam.focus, cam.distance, width / height))

  for (const look of [() => cam.zoomAt(width / 2, height / 2, 1e6, false), () => cam.overview([...yards, cottage, shop], true)]) {
    for (const x of [0, world.right / 2, world.right]) {
      cam.focus = { x: world.right / 2, z: world.bottom / 2 }
      look()
      cam.focus = { x, z: -3 * RIM }
      run(cam, 3)
      const [[west, row], [east]] = corners()

      expect(row, 'the horizon is on the screen').toBeLessThan(1)
      expect(west, 'the haze reaches the left of the screen').toBeLessThanOrEqual(-1)
      expect(east, 'the haze reaches the right of the screen').toBeGreaterThanOrEqual(1)
    }
  }
})

// A laptop's round card as measured at 1280 by 800: two quests side by side are as short as one, so a stop at the
// greenhouse door or at a bed shows him and it well inside the farm left above the card and the location banner.
const VEG_BED = { x: 5, y: 13, w: 6, h: 3 }
const DOOR = { x: 24, y: 4, w: 1, h: 1 }
const ROUND_LAPTOP = { left: 0, right: 0, top: 102 }

test.each([
  ['bed, two quests, banner', VEG_BED, { x: 11.5, z: 14.5 }, 431],
  ['bed, two quests', VEG_BED, { x: 11.5, z: 14.5 }, 355],
  ['bed, one quest, banner', VEG_BED, { x: 11.5, z: 14.5 }, 353],
  ['greenhouse door, two quests, banner', DOOR, { x: 24.5, z: 5.5 }, 431],
])('a laptop round stop at the %s frames him and it near the middle of the open farm, closer than the overview', (_, stop, to, bottom) => {
  const farm = [EAST, WEST, COTTAGE, SHED, SHOP]
  const cam = roundSeven(LAPTOP)
  cam.setInset(LAPTOP_HUD, false)
  cam.lookAt([EAST, WEST], true)
  const overview = roundSeven(LAPTOP)
  overview.setInset(LAPTOP_HUD, false)
  overview.overview(farm, true)
  const from = { x: 20.5, z: 8.5 }

  cam.setInset({ ...ROUND_LAPTOP, bottom }, false)
  cam.visit(stop, HERO_TALL, from, false)
  walking(cam, 5, from, to)
  run(cam, 3, { frozen: false, hero: to })

  const open = { top: ROUND_LAPTOP.top, bottom: LAPTOP.height - bottom }
  const margin = 0.1 * (open.bottom - open.top)
  for (const point of [...cornersOf(stop), { ...to, y: HERO_TALL }]) {
    const { x, y } = pixel(cam, LAPTOP, point)
    expect(y).toBeGreaterThan(open.top + margin)
    expect(y).toBeLessThan(open.bottom - margin)
    expect(x).toBeGreaterThan(0.2 * LAPTOP.width)
    expect(x).toBeLessThan(0.8 * LAPTOP.width)
  }
  expect(cam.distance).toBeLessThan(0.9 * overview.distance)
})

const walkedOn = (farm: FarmOut, width: number, height: number) => {
  const plan = planFarm(farm)
  const cam = new FarmCamera(() => ({ left: 0, top: 0, width, height }))
  cam.setMap(plan.world.right, plan.world.bottom, farm.layout.yards, walkSouth(farm, walkMap(farm, plan).ground))
  return { cam, world: plan.world }
}

test('close in, the view stops at the south edge of the ground he can walk instead of going in among the trees', () => {
  const { cam } = walkedOn(demoFarm, 1280, 800)
  cam.distance = nearestFor(1.6)
  cam.focus = { x: 8.5, z: 40 }

  run(cam, 3)

  expect(cam.focus.z).toBeLessThanOrEqual(24.5)
  cam.distance = 40
  cam.focus = { x: 8.5, z: 40 }
  run(cam, 3)
  expect(cam.focus.z).toBeGreaterThan(28)
})

// A finger held up the screen keeps the view pressed on its south limit while it drags the view from the west woods
// over every gap in the south tree line to the east woods.
test.each([
  ['a laptop', 1280, 800, demoFarm],
  ['a phone', 390, 844, demoFarm],
  ['a laptop with all the land', 1280, 800, demoLandFarm],
  ['a phone with all the land', 390, 844, demoLandFarm],
])('the south limit never jumps as the view pans along the south edge on %s', (_screen, width, height, farm) => {
  for (const distance of [nearestFor(width / height), 20, 1e6]) {
    const { cam, world } = walkedOn(farm, width, height)
    cam.zoomAt(width / 2, height / 2, distance / cam.distance, false)
    cam.focus = { x: -RIM, z: world.bottom }
    run(cam, 1)
    cam.panStart(width / 2, height / 2)
    cam.panMove(width / 2, -height)
    const xs: number[] = []
    const zs: number[] = []
    for (let px = width / 2; cam.focus.x < world.right + RIM / 2 && px > -100 * width; px -= 2) {
      cam.panMove(px, -height)
      cam.step(1 / 60, still)
      xs.push(cam.focus.x)
      zs.push(cam.focus.z)
    }
    const steps = zs.slice(1).map((z, i) => Math.abs(z - zs[i]) - Math.abs(xs[i + 1] - xs[i]))
    if (distance < 1e6) expect(Math.max(...xs) - Math.min(...xs), `${distance}`).toBeGreaterThan(world.right / 2)
    expect(Math.max(...steps), `${distance}`).toBeLessThan(0.05)
  }
})

test.each([
  ['a laptop', 1280, 800, demoFarm],
  ['a phone', 390, 844, demoFarm],
  ['a laptop with all the land', 1280, 800, demoLandFarm],
  ['a phone with all the land', 390, 844, demoLandFarm],
])('zoomed out, the south woods and the plots for sale show as far as before over every column on %s', (_screen, width, height, farm) => {
  const plan = planFarm(farm)
  const { right, bottom } = plan.world
  const walked = walkSouth(farm, walkMap(farm, plan).ground)
  const aspect = width / height
  for (const distance of [30, 40, farthestFor(aspect, right, bottom)]) {
    const [west, east] = viewLimits(distance, aspect, right, bottom).x
    for (let x = west; x <= east; x += 0.25)
      expect(viewLimits(distance, aspect, right, bottom, 1, x, walked).z, `${distance} ${x}`).toEqual(
        viewLimits(distance, aspect, right, bottom).z,
      )
  }
})
