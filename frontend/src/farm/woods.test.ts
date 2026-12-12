import * as THREE from 'three'
import { afterEach, expect, test } from 'vitest'
import { demoLandFarm } from '../test/handlers'
import { serveTrees } from '../test/trees'
import { SHADOW_ONLY } from '../world/light'
import { worldLook } from '../world/palette'
import { only, SEASONS, type Season } from '../world/season'
import { disposeOwned } from './farmModels'
import { planFarm } from './farmPlan'
import { disposeTreeModels, loadTreeModels } from './treeModels'
import { buildScenery } from './wildLand'
import { plantTrees, variantOf } from './woods'

afterEach(disposeTreeModels)

const plan = planFarm(demoLandFarm)

function planted(season: Season, scene: THREE.Object3D = new THREE.Scene()) {
  const land = new THREE.Group()
  scene.add(land)
  const look = worldLook(only(season))
  const { trees, meshes } = plantTrees(land, plan, look)
  land.add(buildScenery(plan, look))
  return { land, trees, meshes }
}

const drawn = (land: THREE.Object3D) => {
  const found: THREE.InstancedMesh[] = []
  land.traverse((part) => {
    if (part instanceof THREE.InstancedMesh && ['trees', 'fruit-trees'].includes(part.parent?.name ?? '')) found.push(part)
  })
  return found
}
// What the trees cost a frame: a mesh is drawn once in view, unless it is only a shadow's stand-in, and once more into
// the shadow map if it casts.
const passes = (mesh: THREE.InstancedMesh) => (mesh.layers.mask === 1 ? 1 : 0) + (mesh.castShadow ? 1 : 0)
const cost = (land: THREE.Object3D) => ({
  calls: drawn(land).reduce((sum, mesh) => sum + passes(mesh), 0),
  triangles: drawn(land).reduce((sum, mesh) => sum + (passes(mesh) * mesh.count * (mesh.geometry.index?.count ?? 0)) / 3, 0),
})
const names = (land: THREE.Object3D) => drawn(land).map(({ name }) => name)

test('the woods stand in code-built trees at once, and in the authored ones as soon as those load', async () => {
  serveTrees()
  const { land, meshes } = planted('summer')
  const before = [...meshes]

  expect(names(land)).toContain('tree-trunk')
  expect(names(land)).toContain('fruit-crown-0')

  await loadTreeModels()
  await Promise.resolve()

  expect(names(land).filter((name) => /trunk|crown|pine-\d|limbs/.test(name))).toEqual([])
  expect(names(land)).toEqual(expect.arrayContaining(['tree-broadleaf/1-summer', 'woods-conifer/3-evergreen', 'fruit-tree-1-fruit']))
  expect(meshes.every((mesh) => mesh.parent && !before.includes(mesh))).toBe(true)
})

test('the code-built trees stay when the authored ones cannot be had, and on land that has gone', async () => {
  serveTrees('broadleaf.glb')
  const failed = planted('summer')
  await loadTreeModels()
  await Promise.resolve()

  expect(names(failed.land)).toContain('tree-crown-0')

  disposeTreeModels()
  serveTrees()
  const gone = planted('summer', new THREE.Group())
  await loadTreeModels()
  await Promise.resolve()

  expect(names(gone.land)).toContain('tree-crown-0')
})

test.each(SEASONS)('in %s the authored trees cost no more triangles than the code-built ones, and at most three calls more', async (season) => {
  serveTrees()
  const built = cost(planted(season).land)
  await loadTreeModels()

  const authored = cost(planted(season).land)

  expect(authored.triangles).toBeLessThanOrEqual(built.triangles)
  expect(authored.calls).toBeLessThanOrEqual(built.calls + 3)
})

test('the woods mix three broadleaves and three conifers, and no two neighbouring trees are the same', () => {
  const all = [...plan.trees, ...plan.woods]
  const kinds = (pine: boolean) => new Set(all.filter((tree) => tree.pine === pine).map((tree) => variantOf(tree, 3)))

  expect(kinds(false)).toEqual(new Set([0, 1, 2]))
  expect(kinds(true)).toEqual(new Set([0, 1, 2]))
  const same = all.filter((tree) =>
    all.some(
      (other) =>
        other !== tree &&
        Math.hypot(other.x - tree.x, other.z - tree.z) < 1.6 &&
        other.pine === tree.pine &&
        variantOf(other, 3) === variantOf(tree, 3) &&
        Math.abs(other.turn - tree.turn) < 0.05 &&
        Math.abs(other.scale - tree.scale) < 0.01,
    ),
  )
  expect(same).toEqual([])
})

test.each(SEASONS)('in %s every tree stands once, in the look the season gives it', async (season) => {
  serveTrees()
  await loadTreeModels()

  const { land, trees, meshes } = planted(season)
  const count = (pattern: RegExp) => meshes.filter(({ name }) => pattern.test(name)).reduce((sum, mesh) => sum + mesh.count, 0)
  const leafy = { spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'autumn' }[season]

  expect(count(/^tree-/)).toBe(plan.trees.length)
  expect(count(/^woods-/)).toBe(plan.woods.length)
  expect(count(/^tree-conifer/)).toBe(trees.filter(({ pine }) => pine).length)
  expect(count(/^tree-broadleaf\/\d-bare$/)).toBe(trees.filter(({ bare }) => bare).length)
  expect(count(new RegExp(`^tree-broadleaf/\\d-${leafy}$`))).toBe(trees.filter(({ pine, bare }) => !pine && !bare).length)
  const fruit = { spring: 'blossom', summer: 'fruit', autumn: 'fruit', winter: 'bare' }[season]
  expect(names(land).filter((name) => name.startsWith('fruit-tree'))).toEqual(
    expect.arrayContaining([expect.stringMatching(new RegExp(`^fruit-tree-\\d-${fruit}$`))]),
  )
})

test('the trees on the map cast their shadows from their far versions and the woods off it cast nothing', async () => {
  serveTrees()
  await loadTreeModels()

  const { land } = planted('summer')
  const casting = drawn(land).filter(({ castShadow }) => castShadow)

  expect(casting.length).toBeGreaterThan(0)
  expect(casting.every((mesh) => mesh.layers.mask === 1 << SHADOW_ONLY && mesh.name.endsWith('-shadow') && !mesh.name.startsWith('woods'))).toBe(true)
  for (const twin of casting) {
    const shown = land.getObjectByName(twin.name.replace(/-shadow$/, ''))
    expect(shown instanceof THREE.InstancedMesh && twin.geometry.index && shown.geometry.index && twin.geometry.index.count < shown.geometry.index.count).toBe(true)
  }
})

test('freeing the land frees its trees, their instances and their materials', async () => {
  serveTrees()
  await loadTreeModels()
  const { land } = planted('autumn')
  const freed = { geometries: new Set<THREE.BufferGeometry>(), materials: new Set<THREE.Material>(), instances: 0 }
  for (const mesh of drawn(land)) {
    mesh.geometry.addEventListener('dispose', () => freed.geometries.add(mesh.geometry))
    mesh.addEventListener('dispose', () => freed.instances++)
    for (const material of [mesh.material].flat()) material.addEventListener('dispose', () => freed.materials.add(material))
  }

  disposeOwned(land)

  expect(freed.geometries).toEqual(new Set(drawn(land).map(({ geometry }) => geometry)))
  expect(freed.instances).toBe(drawn(land).length)
  expect(freed.materials.size).toBe(2)
})
