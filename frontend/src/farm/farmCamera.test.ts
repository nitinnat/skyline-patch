import { afterEach, expect, test, vi } from 'vitest'
import { FarmCamera } from './farmCamera'

const PHONE = { left: 0, top: 0, width: 390, height: 844 }
const YARD = { x: 10, y: 10, w: 6, h: 4 }
const HERO = { x: 20, z: 20 }
const still = { frozen: false, hero: HERO }

function camera(view = PHONE) {
  const first = vi.fn()
  const cam = new FarmCamera(() => view, first)
  cam.setMap(40, 40, [YARD])
  cam.focus = { x: 20, z: 24 }
  cam.distance = 30
  return { cam, first }
}

const run = (cam: FarmCamera, seconds: number, input = still) => {
  let rested = 0
  for (let t = 0; t < seconds; t += 1 / 60) if (cam.step(1 / 60, input)) rested += 1
  return rested
}

afterEach(() => vi.useRealTimers())

test('grabbing the ground while a yard focus is still easing stops the glide under the finger', () => {
  const { cam } = camera()
  cam.lookAt(cam.frame([YARD]), false)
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
  cam.lookAt(cam.frame([YARD]), false)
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

test('the first inset frames the opening view, later ones do not', () => {
  const { cam, first } = camera()

  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 140 }, false)

  expect(first).toHaveBeenCalledOnce()
})

test('a tall pot sheet frames its pot, and lowering it glides back to the earlier view', () => {
  const { cam } = camera()
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  const earlier = { focus: { ...cam.focus }, distance: cam.distance }
  cam.noteSheet(YARD)

  cam.setInset({ left: 0, right: 0, top: 60, bottom: 520 }, false)
  run(cam, 3)
  const centre = cam.centre()
  expect(Math.hypot(centre.x - (YARD.x + YARD.w / 2), centre.z - (YARD.y + YARD.h / 2))).toBeLessThan(1)

  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  run(cam, 3)
  expect(cam.focus.x).toBeCloseTo(earlier.focus.x, 1)
  expect(cam.focus.z).toBeCloseTo(earlier.focus.z, 1)
  expect(cam.distance).toBeCloseTo(earlier.distance, 1)
})

test('lowering a pot sheet during a visit keeps the camera with the hero and the pot', () => {
  const { cam } = camera()
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 120 }, false)
  cam.noteSheet(YARD)
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 520 }, false)
  run(cam, 1)
  cam.setAlongside(YARD)
  cam.follow()

  cam.setInset({ left: 0, right: 0, top: 60, bottom: 290 }, false)
  run(cam, 3)

  expect(cam.mode.kind).toBe('follow')
  const centre = cam.centre()
  const between = { x: (HERO.x + YARD.x + YARD.w / 2) / 2, z: (HERO.z + YARD.y + YARD.h / 2) / 2 }
  expect(Math.hypot(centre.x - between.x, centre.z - between.z)).toBeLessThan(2)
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

test('a fling comes to rest once, after it has coasted, and a zoom rests at once', () => {
  vi.useFakeTimers()
  const { cam } = camera()
  cam.panStart(195, 422)
  vi.advanceTimersByTime(16)
  cam.panMove(195, 380)
  cam.panEnd(true)

  expect(cam.mode).toMatchObject({ kind: 'free' })
  expect(cam.step(1 / 60, still)).toBe(false)
  expect(run(cam, 4)).toBe(1)

  cam.zoomAt(195, 422, 0.8, false)
  expect(cam.step(1 / 60, still)).toBe(true)
  expect(cam.step(1 / 60, still)).toBe(false)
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

  cam.lookAt(cam.frame([YARD]), false)
  cam.setInset({ left: 0, right: 0, top: 60, bottom: 300 }, false)
  run(cam, 0.5)

  expect(cam.mode.kind).toBe('pan')
  expect(cam.inset.bottom).toBe(120)
  cam.panEnd(false)
  cam.step(1 / 60, still)
  expect(cam.inset.bottom).toBe(300)
})
