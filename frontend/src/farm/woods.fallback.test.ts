import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { demoLandFarm } from '../test/handlers'
import { worldLook } from '../world/palette'
import { only } from '../world/season'
import { planFarm } from './farmPlan'
import { loadTreeModels, treeModels } from './treeModels'
import { buildScenery } from './wildLand'
import { plantTrees } from './woods'

test('when the trees\' files cannot be had the woods stand in the code-built trees, and nothing is logged', async () => {
  const warned = vi.spyOn(console, 'warn')
  const plan = planFarm(demoLandFarm)
  const look = worldLook(only('summer'))

  expect(treeModels()).toBeUndefined()
  expect(await loadTreeModels()).toBeNull()
  expect(treeModels()).toBeNull()

  const land = new THREE.Group()
  const { meshes } = plantTrees(land, plan, look)
  land.add(buildScenery(plan, look))

  expect(meshes.map(({ name }) => name)).toEqual(expect.arrayContaining(['tree-trunk', 'tree-crown-0', 'woods-pine-2']))
  expect(land.getObjectByName('fruit-crown-0')).toBeDefined()
  expect(warned).not.toHaveBeenCalled()
})
