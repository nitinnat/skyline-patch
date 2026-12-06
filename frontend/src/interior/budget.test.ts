import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { afterEach, expect, test, vi } from 'vitest'
import type { WeatherNow } from '../api/types'
import { countDraws } from '../test/drawCount'
import { demoFarm, demoWeatherNow, server } from '../test/handlers'
import type { Stage } from '../world'
import { loadHeroParts } from '../world/hero'
import { createLightRig, lightFor } from '../world/light'
import type { SunPhase } from '../world/sun'
import { INTERIOR_BUDGET } from './budget'
import { INDOOR_LIGHT, InteriorScene } from './InteriorScene'
import { INTERIORS } from './registry'

const NIGHT: SunPhase = { elevation: -30, azimuth: 0, phase: 'night', day: 0, dusk: 0, night: 1 }
const NOON: SunPhase = { elevation: 35, azimuth: 180, phase: 'day', day: 1, dusk: 0, night: 0 }
const STORM: WeatherNow = { ...demoWeatherNow, condition: 'heavy_rain', cloud_cover: 100, precipitation_in: 0.4, temperature_f: 38 }
const CLEAR: WeatherNow = { ...demoWeatherNow, condition: 'clear', cloud_cover: 0, precipitation_in: 0, temperature_f: 70 }

const scenes: InteriorScene[] = []
afterEach(() => scenes.splice(0).forEach((scene) => scene.dispose()))
vi.setConfig({ testTimeout: 30_000 })

const heroFile = (file: string) => readFileSync(`public/models/hero/${file}`)

async function measure(width: number, height: number, level: number, sun: SunPhase, weather: WeatherNow) {
  server.use(
    http.get('*/models/hero/hero.json', () => HttpResponse.json(JSON.parse(heroFile('hero.json').toString()))),
    http.get('*/models/hero/hero.bin', () => HttpResponse.arrayBuffer(new Uint8Array(heroFile('hero.bin')).buffer)),
  )
  await loadHeroParts()
  const scene3 = new THREE.Scene()
  scene3.userData.sun = sun
  const rig = createLightRig(scene3)
  const stage: Stage = {
    scene: scene3,
    camera: new THREE.PerspectiveCamera(35, width / height, 0.05, 400),
    frame(box) {
      rig.fit(box.getCenter(new THREE.Vector3()), (box.getSize(new THREE.Vector3()).length() / 2) * 1.2)
      rig.apply(lightFor(sun, undefined, INDOOR_LIGHT))
    },
    pick: () => null,
    onTick: () => () => {},
    invalidate() {},
    setSky: (sky) => rig.apply(lightFor(sun, sky, INDOOR_LIGHT)),
    pause() {},
    drawn: () => ({ calls: 0, triangles: 0 }),
    snapshot: () => document.createElement('canvas'),
    dispose() {},
  }
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, width, height)
  const scene = new InteriorScene(stage, canvas, INTERIORS.cottage, { ...structuredClone(demoFarm), home_level: level })
  scenes.push(scene)
  scene.setWeather(weather)
  await expect.poll(() => scene3.getObjectByName('hero')?.children.length).toBe(1)
  for (let t = 0; t < 8; t += 1 / 30) scene.tick(1 / 30)
  return countDraws(stage.scene, stage.camera)
}

test.each([
  ['laptop', 0, 'night in a storm', 1440, 900, NIGHT, STORM],
  ['laptop', 4, 'night in a storm', 1440, 900, NIGHT, STORM],
  ['laptop', 4, 'a clear noon', 1440, 900, NOON, CLEAR],
  ['phone', 4, 'night in a storm', 390, 844, NIGHT, STORM],
  ['phone', 4, 'a clear noon', 390, 844, NOON, CLEAR],
] as const)('the cottage inside stays inside its draw budget on a %s at home level %i, %s', async (_size, level, _sky, width, height, sun, weather) => {
  const { calls, triangles } = await measure(width, height, level, sun, weather)
  console.info(`[budget] cottage inside, ${width}x${height}, level ${level}: ${calls} calls and ${triangles} triangles`)

  expect(
    calls <= INTERIOR_BUDGET.calls && triangles <= INTERIOR_BUDGET.triangles,
    `The cottage inside draws ${calls} calls and ${triangles} triangles a frame, over the budget of ` +
      `${INTERIOR_BUDGET.calls} calls and ${INTERIOR_BUDGET.triangles} triangles in interior/budget.ts.`,
  ).toBe(true)
})

test('the count is the same on every run', async () => {
  expect(await measure(1440, 900, 4, NIGHT, STORM)).toEqual(await measure(1440, 900, 4, NIGHT, STORM))
})
