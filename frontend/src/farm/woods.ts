import * as THREE from 'three'
import { clock } from '../world/motion'
import { treeLook, type WorldLook } from '../world/palette'
import { swayAmp } from '../world/plants/kit'
import { type Season, type SeasonMix, SEASONS } from '../world/season'
import { outlineOf, paint, TREE } from './farmModels'
import type { FarmPlan, Tree } from './farmPlan'
import { farTwin, shadowTwin } from './slim'
import { TREE_KINDS, treeAtlas, treeKey, type TreeLook, treeModels, type TreeModels } from './treeModels'

const SWAY = `#include <begin_vertex>
#ifdef USE_INSTANCING
vec3 treeRoot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
float treeBend = uSwayAmp * 0.5 * max(position.y - 0.8, 0.0);
float treePhase = treeRoot.x * 1.7 + treeRoot.z * 1.3;
transformed.x += treeBend * (sin(uSwayTime * 1.1 + treePhase) * 0.7 + sin(uSwayTime * 2.3 + treePhase * 1.3) * 0.3);
transformed.z += treeBend * sin(uSwayTime * 0.9 + treePhase + 1.7) * 0.5;
#endif`

const TINT = `#include <color_vertex>
vTreePaint = paint.rgb;
#ifdef USE_INSTANCING_COLOR
vColor = vec4(1.0);
vTreePaint *= mix(vec3(1.0), instanceColor.rgb * 2.0, paint.a);
#endif`

// A card of leaves or needles, whose texture coordinates run one atlas width over, thins away as it turns edge on to
// the eye, where its cut-out would show as streaks.
const EDGE_ON = `#ifdef USE_MAP
if (vMapUv.x > 1.0) diffuseColor.a *= smoothstep(0.12, 0.35, abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition))));
#endif
#include <alphatest_fragment>`

// The one material of an authored tree: its bark, leaves and needles cut out of the atlas, its wood as painted, its
// foliage's painted light and shade multiplied by twice the tree's own colour, and the whole of it bending in the wind
// from the trunk up.
export function treeMaterial() {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide, map: treeAtlas() ?? null, alphaTest: 0.4 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayTime = clock
    shader.uniforms.uSwayAmp = swayAmp
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 paint;\nvarying vec3 vTreePaint;\nuniform float uSwayTime;\nuniform float uSwayAmp;')
      .replace('#include <color_vertex>', TINT)
      .replace('#include <begin_vertex>', SWAY)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTreePaint;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTreePaint;')
      .replace('#include <alphatest_fragment>', EDGE_ON)
  }
  material.customProgramCacheKey = () => 'tree'
  return material
}

const matrix = new THREE.Matrix4()
const quaternion = new THREE.Quaternion()
const turned = new THREE.Quaternion()
const across = new THREE.Vector3()
const up = new THREE.Vector3(0, 1, 0)
const at = new THREE.Vector3()
const scale = new THREE.Vector3()
const shade = new THREE.Color()
const noise = (x: number, y: number) => {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return n - Math.floor(n)
}

function instances(geometry: THREE.BufferGeometry, material: THREE.Material, count: number, name: string) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(count, 1))
  mesh.count = count
  mesh.name = name
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

export type Standing = Tree & ReturnType<typeof treeLook>

const mainSeason = (mix: SeasonMix) => SEASONS.reduce((best, season) => (mix[season] > mix[best] ? season : best))
// A broadleaf still in leaf through the winter keeps its full crown, in the lightest of its winter greens.
const LEAFY: Record<Season, TreeLook<'broadleaf'>> = { spring: 'spring', summer: 'summer', autumn: 'autumn', winter: 'summer' }

// Which of its kind's variants a tree is, and how far it is stretched off the model's own shape, from where it stands.
export const variantOf = ({ x, z }: Pick<Tree, 'x' | 'z'>, variants: number) => Math.floor(noise(x * 5.3, z * 9.1) * variants)
// The most a tree leans off upright, in radians.
export const LEAN = 0.035
export const placed = ({ x, z, scale: size, turn }: Tree) => {
  const wide = size * (0.92 + 0.16 * noise(x * 3.1, z * 1.7))
  const way = noise(x * 6.1, z * 2.7) * Math.PI * 2
  quaternion.setFromAxisAngle(across.set(Math.cos(way), 0, Math.sin(way)), LEAN * noise(x * 2.3, z * 5.9)).multiply(turned.setFromAxisAngle(up, turn))
  return matrix.compose(at.set(x, 0, z), quaternion, scale.set(wide, size * (0.9 + 0.2 * noise(x * 7.7, z * 4.3)), wide))
}

export const keyOf = (tree: Standing, season: Season) =>
  tree.pine
    ? treeKey('conifer', variantOf(tree, TREE_KINDS.conifer.variants), 'evergreen')
    : treeKey('broadleaf', variantOf(tree, TREE_KINDS.broadleaf.variants), tree.bare ? 'bare' : LEAFY[season])

// The authored trees: an instanced mesh for each variant and look standing, each tree turned, leant and stretched its
// own way and its foliage in its own colour for the season. A tree on the map casts its shadow from its light version
// and is drawn from it zoomed out.
function authored(group: THREE.Group, trees: Standing[], look: WorldLook, light: boolean, models: TreeModels, material: THREE.Material) {
  const season = mainSeason(look.mix)
  const stands = new Map<string, Standing[]>()
  for (const tree of trees) {
    const key = keyOf(tree, season)
    stands.set(key, [...(stands.get(key) ?? []), tree])
  }
  return [...stands].flatMap(([key, standing]) => {
    const [geometry, coarse] = [models.get(key), models.get(`${key}-light`)]
    if (!geometry || !coarse) return []
    const mesh = instances(light ? coarse : geometry, material, standing.length, `${light ? 'woods' : 'tree'}-${key}`)
    standing.forEach((tree, i) => {
      mesh.setMatrixAt(i, placed(tree))
      mesh.setColorAt(i, tree.crown(season === 'winter' && !tree.pine ? 2 : 1, shade))
    })
    group.add(mesh)
    if (light) mesh.castShadow = false
    else group.add(shadowTwin(mesh, coarse), farTwin(mesh, coarse))
    return [mesh]
  })
}

// The trees built in code, which stand only when the authored ones cannot be had.
function codeBuilt(group: THREE.Group, trees: Standing[], look: WorldLook, light: boolean) {
  const prefix = light ? 'woods' : 'tree'
  const bark = paint(look.bark)
  const stand = (mesh: THREE.InstancedMesh, standing: Standing[], layer?: number) => {
    standing.forEach(({ x, z, scale: size, turn, crown }, i) => {
      mesh.setMatrixAt(i, matrix.compose(at.set(x, 0, z), quaternion.setFromAxisAngle(up, turn), scale.setScalar(size)))
      if (layer !== undefined) mesh.setColorAt(i, crown(layer, shade))
    })
    mesh.castShadow = !light
    group.add(mesh)
    return mesh
  }
  const meshes = [stand(instances(TREE.trunk(light), bark, trees.length, `${prefix}-trunk`), trees)]
  const bare = trees.filter((tree) => tree.bare)
  if (bare.length) meshes.push(stand(instances(TREE.bare(), bark, bare.length, `${prefix}-limbs`), bare))
  for (const pine of [false, true]) {
    const leafy = trees.filter((tree) => tree.pine === pine && !tree.bare)
    const layers = pine ? TREE.pine(light) : TREE.round(light)
    layers.forEach((layer, k) => {
      const name = `${prefix}-${pine ? 'pine' : 'crown'}-${k}`
      const mesh = stand(instances(layer, new THREE.MeshStandardMaterial({ roughness: 0.85 }), leafy.length, name), leafy, k)
      if (!light) group.add(shadowTwin(mesh, outlineOf(layer)))
      meshes.push(mesh)
    })
  }
  return meshes
}

// The trees on the map and the woods round it, coloured for the season. The woods are `light`: coarser trees, which
// read the same from the distance the camera keeps from them, and no shadow, since the sun's shadow camera covers only
// the map. The farm waits for the authored trees before its first land is built, so these are them unless their files
// could not be had.
export function plantTrees(land: THREE.Group, plan: Pick<FarmPlan, 'trees' | 'woods'>, look: WorldLook) {
  const group = Object.assign(new THREE.Group(), { name: 'trees' })
  land.add(group)
  const looked = (planned: Tree[]) =>
    planned.map((tree) => ({ ...tree, ...treeLook(look.mix, tree, noise(tree.x * 3, tree.z * 7) * 0.35) }))
  const [trees, woods] = [looked(plan.trees), looked(plan.woods)]
  const models = treeModels()
  const material = treeMaterial()
  const stand = (standing: Standing[], light: boolean) =>
    models ? authored(group, standing, look, light, models, material) : codeBuilt(group, standing, look, light)
  return { trees, meshes: [...stand(trees, false), ...stand(woods, true)] }
}
