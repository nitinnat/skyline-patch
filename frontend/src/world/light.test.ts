import * as THREE from 'three'
import { expect, test } from 'vitest'
import { createLightRig, lightFor, SHADOW_ONLY } from './light'
import { sunPhase } from './sun'

const at = (iso: string) => lightFor(sunPhase(40, -100, new Date(iso)))

test('day is brighter than dusk, and dusk than night', () => {
  const day = at('2026-06-21T18:42:00Z')
  const dusk = at('2026-06-22T02:50:00Z')
  const night = at('2026-06-21T06:42:00Z')
  expect(day.power).toBeGreaterThan(dusk.power)
  expect(dusk.power).toBeGreaterThan(night.power)
  expect(day.hemi).toBeGreaterThan(night.hemi)
  expect(day.env).toBeGreaterThan(dusk.env)
  expect(dusk.env).toBeGreaterThan(night.env)
})

test('lamps glow only once the sun is going down', () => {
  expect(at('2026-06-21T18:42:00Z').glow).toBe(0)
  expect(at('2026-06-22T02:50:00Z').glow).toBeGreaterThan(0.3)
  expect(at('2026-06-21T06:42:00Z').glow).toBe(1)
})

test('the light always comes from above and is a unit vector', () => {
  for (let hour = 0; hour < 24; hour++) {
    const { direction } = at(`2026-03-20T${String(hour).padStart(2, '0')}:00:00Z`)
    expect(Math.hypot(...direction)).toBeCloseTo(1, 9)
    expect(direction[1]).toBeGreaterThan(0.2)
  }
})

test('morning light comes from the east and evening light from the west', () => {
  expect(at('2026-03-20T14:30:00Z').direction[0]).toBeGreaterThan(0.3)
  expect(at('2026-03-20T22:30:00Z').direction[0]).toBeLessThan(-0.3)
})

test('noon light in the northern hemisphere comes from the south', () => {
  expect(at('2026-06-21T18:42:00Z').direction[2]).toBeGreaterThan(0)
})

test('night is warm purple, not blue-green', () => {
  const night = at('2026-06-21T06:42:00Z')
  const [r, g, b] = [16, 8, 0].map((shift) => (night.sky >> shift) & 255)
  expect(b).toBeGreaterThan(g)
  expect(r).toBeGreaterThan(g * 0.8)
  expect(r + g + b).toBeLessThan(3 * 128)
})

test('clouds dim the sun and grey the sky, a flash lights it, and no clouds changes nothing', () => {
  const sun = sunPhase(40, -100, new Date('2026-06-21T18:42:00Z'))
  const clear = lightFor(sun)
  expect(lightFor(sun, { cloud: 0, flash: 0 })).toEqual(clear)
  const grey = lightFor(sun, { cloud: 1, flash: 0 })
  expect(grey.power).toBeLessThan(clear.power * 0.5)
  expect(grey.env).toBeLessThan(clear.env)
  const saturation = (hex: number) => Math.max(hex >> 16, (hex >> 8) & 255, hex & 255) - Math.min(hex >> 16, (hex >> 8) & 255, hex & 255)
  expect(saturation(grey.sky)).toBeLessThan(saturation(clear.sky))
  expect(lightFor(sun, { cloud: 1, flash: 1 }).hemi).toBeGreaterThan(grey.hemi + 1)
})

test("the sun's shadow sees the shadow-only layer and everything the view sees, and the view sees no shadow-only stand-in", () => {
  const { sun } = createLightRig(new THREE.Scene())
  const standIn = new THREE.Object3D()
  standIn.layers.set(SHADOW_ONLY)

  expect(sun.shadow.camera.layers.test(standIn.layers)).toBe(true)
  expect(sun.shadow.camera.layers.test(new THREE.Object3D().layers)).toBe(true)
  expect(new THREE.PerspectiveCamera().layers.test(standIn.layers)).toBe(false)
})
