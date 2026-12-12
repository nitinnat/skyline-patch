import { expect, test } from 'vitest'
import { lightFor, moonward, sunward } from './light'
import { lightTone, SUMMER_LIGHT } from './palette'
import { only } from './season'
import { createSky, skyFor } from './sky'
import { type SunPhase, sunPhase } from './sun'

const at = (iso: string) => sunPhase(40, -100, new Date(iso))
const DAY = at('2026-06-21T18:42:00Z')
const DUSK = at('2026-06-22T02:50:00Z')
const NIGHT = at('2026-06-21T06:42:00Z')
const SUNRISE: SunPhase = { elevation: 4, azimuth: 62, phase: 'dusk', day: 0.35, dusk: 0.65, night: 0 }
const SOUTH: SunPhase = { elevation: 26, azimuth: 180, phase: 'day', day: 1, dusk: 0, night: 0 }
const EVENING: SunPhase = { elevation: -14, azimuth: 252, phase: 'night', day: 0, dusk: 0, night: 1 }
const MIDNIGHT: SunPhase = { elevation: -50, azimuth: 0, phase: 'night', day: 0, dusk: 0, night: 1 }
const CLEAR = { cloud: 0, fog: 0, flash: 0, gloom: 0 }
const OVERCAST = { cloud: 1, fog: 0.3, flash: 0, gloom: 0.3 }
const WINTER = lightTone(only('winter'))

test.each([
  ['day', DAY],
  ['dusk', DUSK],
  ['night', NIGHT],
])('the sky meets the ground in the colour of the fog at %s, clear or overcast, in any season', (_hour, sun) => {
  for (const tone of [SUMMER_LIGHT, WINTER])
    for (const weather of [CLEAR, OVERCAST]) expect(skyFor(sun, weather, tone).horizon).toBe(lightFor(sun, weather, tone).fog)
})

test('day, dusk and night each have a sky of their own, deeper overhead than at the horizon by day', () => {
  const [day, dusk, night] = [DAY, SUNRISE, NIGHT].map((sun) => skyFor(sun, CLEAR))

  expect(new Set([day.zenith, dusk.zenith, night.zenith]).size).toBe(3)
  expect(day.zenith).not.toBe(day.horizon)
  expect(dusk.warmth).toBeGreaterThan(0.5)
  expect(day.warmth).toBe(0)
  expect(night.warmth).toBe(0)
})

test('stars come out only on a clear night', () => {
  expect(skyFor(NIGHT, CLEAR).stars).toBeGreaterThan(0.9)
  expect(skyFor(DAY, CLEAR).stars).toBe(0)
  expect(skyFor(SUNRISE, CLEAR).stars).toBe(0)
  expect(skyFor(DUSK, CLEAR).stars).toBeLessThan(skyFor(NIGHT, CLEAR).stars / 2)
  expect(skyFor(NIGHT, { ...CLEAR, cloud: 0.4 }).stars).toBeLessThan(skyFor(NIGHT, CLEAR).stars / 2)
  expect(skyFor(NIGHT, OVERCAST).stars).toBe(0)
  expect(skyFor(NIGHT, { ...CLEAR, fog: 1 }).stars).toBe(0)
})

test('cloud cover follows the weather, and the clouds grey as it thickens', () => {
  const covers = [0, 0.4, 0.8, 1].map((cloud) => skyFor(DAY, { ...CLEAR, cloud }))

  expect(covers.map(({ cloud }) => cloud)).toEqual([0, 0.4, 0.8, 1])
  expect(new Set(covers.map(({ cloudTint }) => cloudTint)).size).toBe(4)
  expect(skyFor(DAY, { ...OVERCAST, flash: 1 }).cloudTint).not.toBe(skyFor(DAY, OVERCAST).cloudTint)
  expect(skyFor(DAY, { ...CLEAR, fog: 1 }).mist).toBe(1)
})

test('the sun shows on the side its light comes from, and not at all when it stands behind the view', () => {
  const rising = skyFor(SUNRISE, CLEAR)

  expect(Math.sign(rising.sun.x)).toBe(Math.sign(sunward(SUNRISE, SUMMER_LIGHT)[0]))
  expect(rising.sun.x).toBeGreaterThan(0.5)
  expect(rising.sun.shine).toBeGreaterThan(0.9)
  expect(rising.moon.shine).toBe(0)
  expect(skyFor({ ...SUNRISE, azimuth: 298 }, CLEAR).sun.x).toBeLessThan(-0.5)
  expect(skyFor({ ...SUNRISE, elevation: 20 }, CLEAR).sun.y).toBeGreaterThan(rising.sun.y)
  expect(skyFor(SOUTH, CLEAR).sun.shine).toBe(0)
  expect(skyFor(SUNRISE, OVERCAST).sun.shine).toBeLessThan(0.2)
})

test('the moon shows at night on the side its light comes from, and not when that is behind the view', () => {
  const evening = skyFor(EVENING, CLEAR)

  expect(Math.sign(evening.moon.x)).toBe(Math.sign(moonward(EVENING)[0]))
  expect(evening.moon.shine).toBeGreaterThan(0.5)
  expect(evening.sun.shine).toBe(0)
  expect(skyFor(MIDNIGHT, CLEAR).moon.shine).toBe(0)
  expect(skyFor(EVENING, OVERCAST).moon.shine).toBeLessThan(0.2)
})

const drawn = (sky: ReturnType<typeof createSky>) => {
  const { uDrift, uTime, uHorizon, uStars } = sky.glass.uniforms
  return { drift: uDrift.value, time: uTime.value, horizon: uHorizon.value.getHex(), stars: uStars.value }
}

test('the backdrop and the window glass show one sky, which follows the hour and the weather', () => {
  const sky = createSky(WINTER)
  sky.tick(0, NIGHT, CLEAR, 0, false)
  const clear = drawn(sky)
  sky.tick(0, NIGHT, OVERCAST, 0, false)

  expect(sky.backdrop.material.uniforms).toBe(sky.glass.uniforms)
  expect(clear.stars).toBeGreaterThan(0.9)
  expect(drawn(sky).stars).toBe(0)
  expect(drawn(sky).horizon).not.toBe(clear.horizon)
  sky.dispose()
})

test('clouds drift with the wind and stars twinkle, and with reduced motion both hold still', () => {
  const sky = createSky(SUMMER_LIGHT)
  sky.tick(1, DAY, CLEAR, 0, true)
  expect(drawn(sky)).toMatchObject({ drift: 0, time: 0 })

  sky.tick(1, DAY, CLEAR, 0, false)
  const calm = drawn(sky)
  sky.tick(1, DAY, CLEAR, 20, false)
  const windy = drawn(sky)
  sky.tick(1, DAY, CLEAR, -20, false)

  expect(calm.drift).toBeGreaterThan(0)
  expect(calm.time).toBe(1)
  expect(windy.drift - calm.drift).toBeGreaterThan(calm.drift * 3)
  expect(drawn(sky).drift).toBeLessThan(windy.drift)
  sky.dispose()
})

test('disposing the sky frees its geometry and both its materials, and it draws one mesh of three triangles', () => {
  const sky = createSky(SUMMER_LIGHT)
  const freed: string[] = []
  sky.backdrop.geometry.addEventListener('dispose', () => freed.push('geometry'))
  sky.backdrop.material.addEventListener('dispose', () => freed.push('backdrop'))
  sky.glass.addEventListener('dispose', () => freed.push('glass'))
  const triangles = (sky.backdrop.geometry.index?.count ?? 0) / 3

  sky.dispose()

  expect(freed.sort()).toEqual(['backdrop', 'geometry', 'glass'])
  expect(triangles).toBe(3)
  expect(sky.backdrop.castShadow).toBe(false)
  expect(Object.values(sky.glass.uniforms).filter(({ value }) => value?.isTexture)).toEqual([])
})
