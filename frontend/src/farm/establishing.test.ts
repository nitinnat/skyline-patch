import { beforeEach, expect, test } from 'vitest'
import { claimShot, OpeningShot } from './establishing'
import { type Box, FarmCamera, type Viewport } from './farmCamera'
import { hold, viewLimits } from './follow'

const CHICAGO = 'America/Chicago'
const PHONE: Viewport = { left: 0, top: 0, width: 390, height: 844 }
const LAPTOP: Viewport = { left: 0, top: 0, width: 1440, height: 900 }
const YARDS: Box[] = [
  { x: 10, y: 10, w: 6, h: 4 },
  { x: 24, y: 22, w: 8, h: 5 },
]
const HOME: Box[] = [YARDS[0]]
const WIDE: Box[] = [...YARDS, { x: 2, y: 30, w: 3, h: 3 }]
const SIZES = [
  ['phone', PHONE],
  ['laptop', LAPTOP],
] as const

beforeEach(() => localStorage.clear())

function camera(view: Viewport) {
  const cam = new FarmCamera(() => view)
  cam.setMap(40, 40, YARDS)
  return cam
}

function openingShot(cam: FarmCamera) {
  cam.lookAt(WIDE, true)
  return new OpeningShot(cam, HOME)
}

// As the farm does, the shot is stepped until it says it is over, and never again.
const over = new WeakSet<OpeningShot>()
function run(cam: FarmCamera, seconds: number, shot: OpeningShot) {
  for (let t = 0; t < seconds; t += 1 / 60) {
    cam.step(1 / 60, { frozen: false, hero: { x: 20, z: 20 } })
    if (!over.has(shot) && shot.step(1 / 60)) over.add(shot)
  }
}

test('the shot plays on the first open of a garden day and not again that day', () => {
  expect(claimShot(CHICAGO, new Date('2026-12-05T15:00:00Z'))).toBe(true)
  expect(claimShot(CHICAGO, new Date('2026-12-05T20:00:00Z'))).toBe(false)
})

test('the shot plays again once the garden local midnight has passed', () => {
  expect(claimShot(CHICAGO, new Date('2026-12-05T05:58:00Z'))).toBe(true)
  expect(claimShot(CHICAGO, new Date('2026-12-05T06:01:00Z'))).toBe(true)
  expect(claimShot(CHICAGO, new Date('2026-12-05T06:30:00Z'))).toBe(false)
})

test.each(SIZES)('the shot starts on the whole farm at %s size', (_, view) => {
  const cam = camera(view)
  openingShot(cam)
  const whole = camera(view)
  whole.lookAt(WIDE, true)
  expect(cam.distance).toBeCloseTo(whole.distance)
  expect(cam.focus.x).toBeCloseTo(whole.focus.x)
})

test.each(SIZES)('the wide framing holds for a moment before the view eases home at %s size', (_, view) => {
  const cam = camera(view)
  const shot = openingShot(cam)
  const wide = cam.distance
  run(cam, 1, shot)
  expect(cam.distance).toBeCloseTo(wide)
  run(cam, 2.5, shot)
  expect(cam.distance).toBeLessThan(wide - 1)
})

test.each(SIZES)('the shot keeps the view over the world at %s size', (_, view) => {
  const cam = camera(view)
  const shot = openingShot(cam)
  for (let t = 0; t < 4; t += 1 / 60) {
    run(cam, 1 / 60, shot)
    const limits = viewLimits(cam.distance, cam.aspect(), 40, 40)
    expect(cam.focus.x).toBeCloseTo(hold(cam.focus.x, limits.x), 6)
    expect(cam.focus.z).toBeCloseTo(hold(cam.focus.z, limits.z), 6)
  }
})

test.each(SIZES)('another framing chosen during the shot ends it there at %s size', (_, view) => {
  const cam = camera(view)
  const shot = openingShot(cam)
  run(cam, 0.5, shot)
  cam.lookAt([YARDS[1]], false)
  run(cam, 5, shot)
  const chosen = camera(view)
  chosen.lookAt([YARDS[1]], true)
  expect(cam.focus.x).toBeCloseTo(chosen.focus.x, 2)
  expect(cam.focus.z).toBeCloseTo(chosen.focus.z, 2)
  expect(shot.step(1 / 60)).toBe(true)
})

test('a phone sheet opened during the wide hold over a pot it hides comes back to the home view when it closes', () => {
  const view = PHONE
  const cam = camera(view)
  const shot = openingShot(cam)
  run(cam, 0.5, shot)
  cam.setInset({ left: 0, right: 0, top: 60, bottom: view.height * 0.6 }, false)
  cam.noteSheet({ x: 2, y: 30, w: 1, h: 1 })
  run(cam, 3, shot)

  cam.noteSheet(null)
  run(cam, 5, shot)

  const home = camera(view)
  home.setInset({ left: 0, right: 0, top: 60, bottom: view.height * 0.6 }, false)
  home.lookAt(HOME, true)
  expect(cam.focus.x).toBeCloseTo(home.focus.x, 2)
  expect(cam.focus.z).toBeCloseTo(home.focus.z, 2)
  expect(cam.distance).toBeCloseTo(home.distance, 2)
})

test.each(SIZES)('Arrange opened during the wide hold comes back to the home view when it ends at %s size', (_, view) => {
  const cam = camera(view)
  const shot = openingShot(cam)
  run(cam, 0.5, shot)
  cam.holdView()
  cam.yardZoom()
  run(cam, 3, shot)

  cam.releaseView()
  run(cam, 5, shot)

  const home = camera(view)
  home.lookAt(HOME, true)
  expect(cam.focus.x).toBeCloseTo(home.focus.x, 2)
  expect(cam.focus.z).toBeCloseTo(home.focus.z, 2)
  expect(cam.distance).toBeCloseTo(home.distance, 2)
})

test.each(SIZES)('the shot ends exactly on the home view at %s size', (_, view) => {
  const cam = camera(view)
  const shot = openingShot(cam)
  run(cam, 5, shot)
  const home = camera(view)
  home.lookAt(HOME, true)
  expect(cam.focus.x).toBeCloseTo(home.focus.x, 2)
  expect(cam.focus.z).toBeCloseTo(home.focus.z, 2)
  expect(Math.abs(cam.distance - home.distance)).toBeLessThan(0.01)
  expect(shot.step(1 / 60)).toBe(true)
})
