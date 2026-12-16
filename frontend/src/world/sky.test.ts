import * as THREE from 'three'
import { expect, test } from 'vitest'
import { eyeFor, FOV, HORIZON } from '../farm/follow'
import { lightFor, moonward, sunward } from './light'
import { opposite } from './moon'
import { lightTone, SUMMER_LIGHT } from './palette'
import { only } from './season'
import { createSky, MOON_SIZE, place, skyFor, SUN_SIZE } from './sky'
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

test('the moon rises in the east, stands due north at midnight and sets in the west, where its light comes from', () => {
  const [evening, midnight, summer] = [EVENING, MIDNIGHT, NIGHT].map((sun) => skyFor(sun, CLEAR).moon)
  const dawn = skyFor({ ...EVENING, azimuth: 108 }, CLEAR).moon

  expect(evening.x).toBeGreaterThan(0.5)
  expect(dawn.x).toBeLessThan(-0.5)
  expect(midnight.x).toBeCloseTo(0, 5)
  expect(Math.abs(summer.x)).toBeLessThan(0.1)
  for (const moon of [evening, dawn, midnight, summer]) expect(moon.shine).toBe(1)
  for (const sun of [EVENING, MIDNIGHT, NIGHT]) {
    expect(moonward(opposite(sun))[2], 'its shadows fall towards the view').toBeLessThan(0)
    expect(Math.sign(moonward(opposite(sun))[0])).toBe(Math.sign(Math.round(skyFor(sun, CLEAR).moon.x * 1e6)))
  }
  expect(skyFor(EVENING, CLEAR).sun.shine).toBe(0)
  expect(skyFor(EVENING, OVERCAST).moon.shine).toBeLessThan(0.2)
})

test('the moon in the sky is the real one: up only when it has risen, higher as it climbs, and in its own phase', () => {
  const high = skyFor(MIDNIGHT, CLEAR, SUMMER_LIGHT, { elevation: 50, azimuth: 160, lit: 0.6, phase: 0.3 })
  const low = skyFor(MIDNIGHT, CLEAR, SUMMER_LIGHT, { elevation: 8, azimuth: 160, lit: 0.6, phase: 0.3 })
  const down = skyFor(MIDNIGHT, CLEAR, SUMMER_LIGHT, { elevation: -5, azimuth: 160, lit: 0.6, phase: 0.3 })

  expect(high.moon.shine).toBe(1)
  expect(high.moon.y).toBeGreaterThan(low.moon.y)
  expect(down.moon.shine).toBe(0)
  expect(high.phase).toBe(0.3)
  expect(skyFor(MIDNIGHT, CLEAR).phase).toBe(0.5)
})

test('the sky draws the real moon it is ticked with', () => {
  const sky = createSky(SUMMER_LIGHT)
  sky.tick(0, MIDNIGHT, CLEAR, 0, true, { elevation: 30, azimuth: 120, lit: 0.1, phase: 0.9 })
  expect(sky.backdrop.material.uniforms.uMoonPhase.value).toBe(0.9)
  sky.dispose()
})

test.each(Array.from({ length: 12 }, (_, k) => k + 1))('in month %i the moon shows all through a clear night', (month) => {
  const night = Array.from({ length: 96 }, (_, k) => sunPhase(40, -100, new Date(Date.UTC(2026, month - 1, 15, 0, k * 15)))).filter(
    (sun) => sun.night > 0.5,
  )

  expect(night.length).toBeGreaterThan(20)
  for (const sun of night) expect(skyFor(sun, CLEAR).moon.shine).toBeGreaterThan(0.5)
})

test('the sun and the moon stand wholly in the open sky, inside its ends, below its top and above its bottom, or not at all', () => {
  const into = new THREE.Vector3()
  for (const top of [0, 0.3, 0.5, 0.8, 1.5])
    for (const bottom of [-2, -0.05, 0.2])
      for (const [west, east] of [[-1.3, 1.3], [-0.3, 0.4], [-3, 0.5], [0.2, 0.4]])
        for (const x of [-1, -0.5, 0, 0.7, 1])
          for (const y of [0.03, 0.4, 0.62, 0.85])
            for (const size of [MOON_SIZE, SUN_SIZE]) {
              const placed = place({ x, y, shine: 1 }, { west, east, top, bottom }, into)
              if (placed.z === 0) continue
              expect(placed.y + size).toBeLessThan(top)
              expect(placed.y - size).toBeGreaterThanOrEqual(Math.min(bottom, -size))
              expect(placed.x - size).toBeGreaterThanOrEqual(west)
              expect(placed.x + size).toBeLessThanOrEqual(east)
            }
  const open = { west: -1.3, east: 1.3, top: 1, bottom: -2 }
  expect(place({ x: 0, y: 0.62, shine: 0.8 }, open, into).z).toBe(0.8)
  expect(place({ x: 0, y: 0.62, shine: 1 }, { ...open, top: 0.2 }, into).z).toBe(0)
  expect(place({ x: 0, y: 0.62, shine: 1 }, { ...open, west: -0.1, east: 0.1 }, into).z).toBe(0)
  expect(place({ x: 0, y: 0.62, shine: 1 }, { ...open, bottom: 0.7 }, into).z).toBe(0)
})

// The farm's camera zoomed out over the far woods on a screen `width` by `height`, and the horizon's height in clip space.
const farView = (width: number, height: number) => {
  const camera = new THREE.PerspectiveCamera(FOV, width / height, 0.3, 400)
  const focus = { x: 20, z: 4 }
  const eye = eyeFor(focus, 60)
  camera.position.set(eye.x, eye.y, eye.z)
  camera.lookAt(focus.x, 0, focus.z)
  camera.updateMatrixWorld()
  const horizon = new THREE.Vector3(eye.x, 0, HORIZON.edge).project(camera).y
  return { camera, horizon }
}
const moonIn = (sky: ReturnType<typeof createSky>, camera: THREE.Camera) => {
  sky.frame(camera)
  return sky.backdrop.material.uniforms.uMoon.value.clone()
}

test('the moon stands in the gap the controls leave at the top of the screen, and hides when the gap has no room', () => {
  const sky = createSky(SUMMER_LIGHT)
  sky.horizon(HORIZON.edge, HORIZON.haze)
  sky.tick(0, MIDNIGHT, CLEAR, 0, false)
  const laptop = farView(1280, 800)
  const phone = farView(430, 932)
  const centre = (left: number, right: number) => (((left + right) / 1280 - 1) * (1280 / 800)) / 0.36

  sky.gap({ left: 230, right: 1060, bottom: 800 }, 1280, 800)
  const between = moonIn(sky, laptop.camera)
  sky.gap({ left: 0, right: 1280, bottom: 800 }, 1280, 800)
  const open = moonIn(sky, laptop.camera)
  sky.gap({ left: 214, right: 277, bottom: 116 }, 430, 932)
  const narrow = moonIn(sky, phone.camera)
  sky.gap({ left: 0, right: 430, bottom: 40 }, 430, 932)
  const shallow = moonIn(sky, phone.camera)

  expect(laptop.horizon, 'the horizon is on the screen').toBeLessThan(0.9)
  expect(between.z).toBe(1)
  expect(between.x).toBeCloseTo(centre(230, 1060), 5)
  expect(open.x).toBeCloseTo(0, 5)
  expect(narrow.z).toBe(0)
  expect(shallow.z).toBe(0)
  sky.dispose()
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

const PEAK = { golden: 0, meteors: 150 }
const ORDINARY = { golden: 0, meteors: 0 }

test('meteors cross the sky only on a shower peak night, after dark and under a clear sky', () => {
  expect(skyFor(MIDNIGHT, CLEAR, SUMMER_LIGHT, undefined, PEAK).meteors).toBeGreaterThan(0)
  expect(skyFor(MIDNIGHT, CLEAR, SUMMER_LIGHT, undefined, ORDINARY).meteors).toBe(0)
  expect(skyFor(MIDNIGHT, { ...CLEAR, cloud: 0.4 }, SUMMER_LIGHT, undefined, PEAK).meteors).toBe(0)
  expect(skyFor(MIDNIGHT, { ...CLEAR, fog: 0.4 }, SUMMER_LIGHT, undefined, PEAK).meteors).toBe(0)
  expect(skyFor(DAY, CLEAR, SUMMER_LIGHT, undefined, PEAK).meteors).toBe(0)
  expect(skyFor(DUSK, CLEAR, SUMMER_LIGHT, undefined, PEAK).meteors).toBe(0)
  expect(skyFor(MIDNIGHT, CLEAR, SUMMER_LIGHT, undefined, { golden: 0, meteors: 10 }).meteors).toBeLessThan(
    skyFor(MIDNIGHT, CLEAR, SUMMER_LIGHT, undefined, PEAK).meteors,
  )
})

const streaks = (sky: ReturnType<typeof createSky>, weather: typeof CLEAR, occasion: typeof PEAK, still = false) => {
  let shown = 0
  for (let k = 0; k < 600; k++) {
    sky.tick(0.1, MIDNIGHT, weather, 0, still, undefined, occasion)
    if (sky.backdrop.material.uniforms.uStreakAt.value.y > 0) shown++
  }
  return shown
}

test('the sky draws streaks on a clear peak night, and none under cloud, on an ordinary night or with reduced motion', () => {
  for (const [weather, occasion, still, seen] of [
    [CLEAR, PEAK, false, true],
    [OVERCAST, PEAK, false, false],
    [CLEAR, ORDINARY, false, false],
    [CLEAR, PEAK, true, false],
  ] as const) {
    const sky = createSky(SUMMER_LIGHT)
    expect(streaks(sky, weather, occasion, still) > 0).toBe(seen)
    sky.dispose()
  }
})

test('a solstice evening glows warmer than an ordinary one', () => {
  const evening = at('2026-06-22T01:30:00Z')
  expect(skyFor(evening, CLEAR, SUMMER_LIGHT, undefined, { golden: 1, meteors: 0 }).warmth).toBeGreaterThan(skyFor(evening, CLEAR).warmth + 0.3)
})
