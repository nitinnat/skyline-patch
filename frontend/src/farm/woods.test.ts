import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import { demoLandFarm } from '../test/handlers'
import { serveTrees } from '../test/trees'
import { SHADOW_ONLY } from '../world/light'
import { worldLook } from '../world/palette'
import { only, SEASONS, type Season } from '../world/season'
import { disposeOwned } from './farmModels'
import { planFarm } from './farmPlan'
import { FAR_ONLY, NEAR_ONLY } from './slim'
import { loadTreeModels } from './treeModels'
import { buildScenery } from './wildLand'
import { LEAN, plantTrees, variantOf } from './woods'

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
// What the trees cost a frame up close: a mesh is drawn once in view, unless it is only a shadow's stand-in or the far
// version, and once more into the shadow map if it casts.
const passes = (mesh: THREE.InstancedMesh) => ([1, 1 << NEAR_ONLY].includes(mesh.layers.mask) ? 1 : 0) + (mesh.castShadow ? 1 : 0)
const cost = (land: THREE.Object3D) => ({
  calls: drawn(land).reduce((sum, mesh) => sum + passes(mesh), 0),
  triangles: drawn(land).reduce((sum, mesh) => sum + (passes(mesh) * mesh.count * (mesh.geometry.index?.count ?? 0)) / 3, 0),
})
const names = (land: THREE.Object3D) => drawn(land).map(({ name }) => name)

// The woods as the code builds them, measured before the authored trees are asked for.
const built = SEASONS.map((season) => cost(planted(season).land))

beforeEach(async () => {
  serveTrees()
  await loadTreeModels()
})

test.each(SEASONS.map((season, k) => [season, built[k]] as const))(
  'in %s the authored trees cost no more triangles than the code-built ones, and at most three calls more',
  (season, before) => {
    const authored = cost(planted(season).land)

    expect(names(planted(season).land).filter((name) => /trunk|crown|pine-\d|limbs/.test(name))).toEqual([])
    expect(authored.triangles).toBeLessThanOrEqual(before.triangles)
    expect(authored.calls).toBeLessThanOrEqual(before.calls + 3)
  },
)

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

test.each(SEASONS)('in %s every tree stands once, in the look the season gives it', (season) => {
  const { land, trees, meshes } = planted(season)
  const count = (pattern: RegExp) => meshes.filter(({ name }) => pattern.test(name)).reduce((sum, mesh) => sum + mesh.count, 0)
  const leafy = { spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'summer' }[season]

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

test('in winter every broadleaf stands bare and every conifer keeps its needles', () => {
  const { trees, meshes } = planted('winter')

  expect(trees.filter(({ pine }) => !pine).every(({ bare }) => bare)).toBe(true)
  expect(meshes.filter(({ name }) => /^(tree|woods)-broadleaf/.test(name)).every(({ name }) => /-bare$/.test(name))).toBe(true)
  expect(meshes.filter(({ name }) => /^(tree|woods)-conifer\/\d-evergreen$/.test(name)).length).toBeGreaterThan(0)
})

test('each tree leans its own way, never more than LEAN off upright', () => {
  const { meshes } = planted('summer')
  const [matrix, up] = [new THREE.Matrix4(), new THREE.Vector3(0, 1, 0)]
  const leans = meshes.flatMap((mesh) =>
    Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, matrix)
      return up.clone().transformDirection(matrix).angleTo(up)
    }),
  )

  expect(Math.max(...leans)).toBeLessThanOrEqual(LEAN + 1e-6)
  expect(new Set(leans.map((lean) => lean.toFixed(5))).size).toBeGreaterThan(leans.length / 2)
})

test('the trees on the map cast their shadows from their light versions and the woods off it cast nothing', () => {
  const { land } = planted('summer')
  const casting = drawn(land).filter(({ castShadow }) => castShadow)

  expect(casting.length).toBeGreaterThan(0)
  expect(casting.every((mesh) => mesh.layers.mask === 1 << SHADOW_ONLY && mesh.name.endsWith('-shadow') && !mesh.name.startsWith('woods'))).toBe(true)
  for (const twin of casting) {
    const shown = land.getObjectByName(twin.name.replace(/-shadow$/, ''))
    expect(shown instanceof THREE.InstancedMesh && twin.geometry.index && shown.geometry.index && twin.geometry.index.count < shown.geometry.index.count).toBe(true)
  }
})

test.each(SEASONS)('in %s every tree on the map is drawn zoomed out from its light version in its place', (season) => {
  const { land } = planted(season)
  const shown = drawn(land).filter(({ layers }) => layers.mask === 1 << NEAR_ONLY)
  const trees = drawn(land).filter(({ name }) => /^(tree|fruit-tree)-/.test(name) && !/-(shadow|far)$/.test(name))

  expect(shown.map(({ name }) => name).sort()).toEqual(trees.map(({ name }) => name).sort())
  for (const mesh of shown) {
    const far = land.getObjectByName(`${mesh.name}-far`)
    const shadow = land.getObjectByName(`${mesh.name}-shadow`)
    if (!(far instanceof THREE.InstancedMesh && shadow instanceof THREE.InstancedMesh)) throw new Error(`${mesh.name} has no far version`)
    expect(far.layers.mask).toBe(1 << FAR_ONLY)
    for (const part of ['instanceMatrix', 'instanceColor', 'count', 'material'] as const) expect(far[part], `${mesh.name} ${part}`).toBe(mesh[part])
    expect(far.geometry).toBe(shadow.geometry)
    expect(far.castShadow).toBe(false)
  }
  expect(drawn(land).filter(({ name }) => name.endsWith('-far')).length).toBe(shown.length)
})

test('freeing the land frees its trees, their instances and their materials', () => {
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
