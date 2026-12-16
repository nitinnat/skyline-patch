import * as THREE from 'three'
import { expect, test } from 'vitest'
import { demoLandFarm } from '../test/handlers'
import { dugPond } from '../test/meadow'
import { worldLook } from '../world/palette'
import { only } from '../world/season'
import { disposeOwned } from './farmModels'
import { planFarm } from './farmPlan'
import { buildScenery } from './wildLand'

const waterOf = (pond: THREE.Object3D) => {
  const found: { mesh: THREE.Mesh; material: THREE.MeshStandardMaterial }[] = []
  pond.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material instanceof THREE.MeshStandardMaterial && part.material.transparent)
      found.push({ mesh: part, material: part.material })
  })
  return found
}

test('a dug pond lies on its tiles beside the brook as still water that freezes over with the brook', () => {
  const plan = planFarm(dugPond(demoLandFarm))
  expect(plan.scenery.d).toHaveLength(14)
  const scenery = buildScenery(plan, worldLook(only('winter')))
  const pond = scenery.getObjectByName('pond')
  const brook = scenery.getObjectByName('brook')
  if (!pond || !brook) throw new Error('no pond or brook')
  const water = waterOf(pond)
  expect(water.length).toBeGreaterThanOrEqual(2)
  for (const { material } of [...water, ...waterOf(brook)]) expect(material.customProgramCacheKey()).toMatch(/frost$/)
  const box = new THREE.Box3().setFromObject(water[0].mesh)
  const xs = plan.scenery.d.map(({ x }) => x)
  const ys = plan.scenery.d.map(({ y }) => y)
  expect(box.min.x).toBeGreaterThanOrEqual(Math.min(...xs))
  expect(box.max.x).toBeLessThanOrEqual(Math.max(...xs) + 1)
  expect(box.min.z).toBeGreaterThanOrEqual(Math.min(...ys))
  expect(box.max.y).toBeLessThan(0.05)
  disposeOwned(scenery)
})

test('without a dug pond there is no pond', () => {
  const scenery = buildScenery(planFarm(demoLandFarm), worldLook(only('summer')))
  expect(scenery.getObjectByName('pond')?.children ?? []).toEqual([])
  disposeOwned(scenery)
})
