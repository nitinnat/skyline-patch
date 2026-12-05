import * as THREE from 'three'
import { expect, test } from 'vitest'
import { demoFarm } from '../test/handlers'
import { SEASONS } from '../world/season'
import type { SunPhase } from '../world/sun'
import { chimneyTop, cottage, upgradeModel } from './cottage'
import { disposeOwned, Glow } from './farmModels'
import { planFarm } from './farmPlan'
import { chimneySmoke, COLD_F, fireLit, homeStep, type HomeState, lanternLit } from './home'

const sky = (phase: SunPhase['phase']): SunPhase => ({
  elevation: phase === 'day' ? 40 : phase === 'dusk' ? 0 : -30,
  azimuth: 200,
  phase,
  day: phase === 'day' ? 1 : 0,
  dusk: phase === 'dusk' ? 1 : 0,
  night: phase === 'night' ? 1 : 0,
})
const [building] = planFarm(demoFarm).buildings

test('a bought upgrade is held back from the next farm until its moment, then built and drawn', () => {
  let home: HomeState = { kind: 'shown', level: 1 }
  home = homeStep(home, { type: 'hold' })
  home = homeStep(home, { type: 'farm', level: 2 })
  expect(home).toEqual({ kind: 'held', level: 1 })

  home = homeStep(home, { type: 'show', level: 2 })
  expect(home).toEqual({ kind: 'building', level: 1, to: 2 })
  expect(homeStep(home, { type: 'farm', level: 2 })).toBe(home)

  expect(homeStep(home, { type: 'built' })).toEqual({ kind: 'shown', level: 2 })
})

test('a farm with upgrades from elsewhere is drawn at once, and a moment for one already drawn plays nothing', () => {
  const home = homeStep({ kind: 'shown', level: 0 }, { type: 'farm', level: 3 })

  expect(home).toEqual({ kind: 'shown', level: 3 })
  expect(homeStep(home, { type: 'show', level: 3 })).toBe(home)
})

test('the porch lantern lights at dusk and stays lit through the night', () => {
  expect(lanternLit(sky('day'))).toBe(false)
  expect(lanternLit(sky('dusk'))).toBe(true)
  expect(lanternLit(sky('night'))).toBe(true)
})

test('the hearth is lit, and the chimney smokes, only on cold days or at night', () => {
  expect(fireLit(sky('day'), 72)).toBe(false)
  expect(fireLit(sky('dusk'), 72)).toBe(false)
  expect(fireLit(sky('day'), COLD_F)).toBe(false)
  expect(fireLit(sky('day'), null)).toBe(false)
  expect(fireLit(sky('day'), COLD_F - 1)).toBe(true)
  expect(fireLit(sky('night'), 72)).toBe(true)
})

test('the smoke fades in while the fire is lit and is gone soon after it goes out', () => {
  const smoke = chimneySmoke(chimneyTop(building))
  expect(smoke.mesh.visible).toBe(true)
  smoke.tick(0.1, false)
  expect(smoke.mesh.visible).toBe(false)

  for (let t = 0; t < 3; t += 0.1) smoke.tick(0.1, true)
  expect(smoke.mesh.visible).toBe(true)
  expect(smoke.mesh.material).toMatchObject({ opacity: 0.55 })

  for (let t = 0; t < 3; t += 0.1) smoke.tick(0.1, false)
  expect(smoke.mesh.visible).toBe(false)
  smoke.dispose()
})

const drawn = (model: THREE.Object3D) => {
  let meshes = 0
  let triangles = 0
  model.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    meshes++
    triangles += part.geometry.attributes.position.count / 3
  })
  return { meshes, triangles }
}

test.each([1, 2, 3, 4])('upgrade %i builds on its own and merges into the cottage for a handful of draws', (level) => {
  const glow = new Glow()
  const part = upgradeModel(building, glow, { level, season: 'summer' })
  const before = cottage(building, glow, { level: level - 1, season: 'summer' })
  const after = cottage(building, glow, { level, season: 'summer' })

  expect(drawn(part).triangles).toBeGreaterThan(200)
  expect(drawn(after).meshes - drawn(before).meshes).toBeLessThanOrEqual(4)
  expect(drawn(after).triangles).toBeGreaterThan(drawn(before).triangles)
  for (const model of [part, before, after]) disposeOwned(model)
  glow.dispose()
})

test.each(SEASONS)('the window boxes are in flower for %s', (season) => {
  const glow = new Glow()
  const colours = new Set<string>()
  upgradeModel(building, glow, { level: 1, season }).traverse((part) => {
    const color = part instanceof THREE.Mesh && part.geometry.attributes.color
    if (!color) return
    for (let i = 0; i < color.count; i += 30) colours.add(`${color.getX(i).toFixed(2)},${color.getY(i).toFixed(2)}`)
  })

  expect(colours.size).toBeGreaterThanOrEqual(3)
  glow.dispose()
})

test('the fully built cottage keeps the base lamp light and adds no other light', () => {
  const glow = new Glow()
  const lights = (level: number) => {
    let count = 0
    cottage(building, glow, { level, season: 'winter' }).traverse((part) => void (part instanceof THREE.PointLight && count++))
    return count
  }

  expect([0, 1, 2, 3, 4].map(lights)).toEqual([1, 1, 1, 1, 1])
  glow.dispose()
})
