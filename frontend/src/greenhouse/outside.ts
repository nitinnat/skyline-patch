import * as THREE from 'three'
import { landscapePart } from '../farm/landscapeModels'
import { treeModels } from '../farm/treeModels'
import { keyOf, placed, treeMaterial } from '../farm/woods'
import { frosted } from '../world/frost'
import { treeLook, worldLook } from '../world/palette'
import { only, type Season } from '../world/season'

const GROUND = { x: 3.5, z: -10, w: 64, d: 72 }
const seeded = (k: number) => Math.abs(Math.sin(k * 127.1 + 311.7) * 43758.5453) % 1
// The box shrubs along its walls and the trees at its back corners and beyond the hedge, as the farm plants them.
const SHRUBS = [[-1.5, 0.9, 1.1], [-1.4, 3.9, 0.95], [-1.7, 2.4, 0.8], [8.5, 0.8, 1.05], [8.6, 3.6, 1.2], [8.3, 5.4, 0.8]]
const TREES = [
  { x: -3.6, z: -1.6, scale: 0.8, turn: 0.4, pine: false },
  { x: 10.6, z: -1.2, scale: 0.75, turn: 2.1, pine: false },
  { x: -0.8, z: -6.6, scale: 0.85, turn: 1.3, pine: true },
  { x: 4.6, z: -7.8, scale: 0.9, turn: 4.0, pine: false },
  { x: 9.4, z: -6.2, scale: 0.8, turn: 5.2, pine: true },
]

const turned = (x: number, z: number, size: number, turn: number) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3().setScalar(size))

// A copy of a painted part placed by `matrix`, its paint multiplied by `color` where its `weight` says so: what the
// farm's instance colour does, baked in so the room can merge the view into a few meshes.
function painted(part: THREE.BufferGeometry, matrix: THREE.Matrix4, attribute: 'color' | 'paint', color: THREE.Color, tinted = (_k: number) => 1) {
  const geometry = part.clone().applyMatrix4(matrix)
  const paint = geometry.getAttribute(attribute)
  for (let k = 0; k < paint.count; k++) {
    const by = (c: number) => 1 + (c - 1) * tinted(k)
    paint.setXYZ(k, paint.getX(k) * by(color.r), paint.getY(k) * by(color.g), paint.getZ(k) * by(color.b))
  }
  return geometry
}

function mesh(group: THREE.Group, name: string, geometry: THREE.BufferGeometry, material: THREE.Material, shadow: boolean) {
  const shown = Object.assign(new THREE.Mesh(geometry, material), { name })
  shown.castShadow = shadow
  shown.receiveShadow = true
  group.add(shown)
}

// The farm round the greenhouse in the season's colours, seen through its glass and rimed or snowed on with the farm:
// mottled grass, the path from its door, a clipped hedge behind it, box shrubs along its walls, and the farm's own trees
// at its back corners and beyond the hedge, bare in winter as the farm's are.
export function farmOutside(group: THREE.Group, season: Season) {
  const mix = only(season)
  const look = worldLook(mix)
  const matte = frosted(new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true }))
  const ground = new THREE.PlaneGeometry(GROUND.w, GROUND.d, 46, 40).rotateX(-Math.PI / 2).deleteAttribute('uv')
  const position = ground.attributes.position
  const patch = (x: number, z: number) => 0.5 + 0.3 * Math.sin(x * 0.45 + Math.sin(z * 0.3) * 2) + 0.2 * Math.sin(z * 0.6 - x * 0.2)
  const tone = new THREE.Color()
  const colors = Array.from({ length: position.count }, (_, i) => {
    const t = THREE.MathUtils.clamp(patch(position.getX(i), position.getZ(i)) + (seeded(i) - 0.5) * 0.15, 0, 1) * 2
    return tone.lerpColors(look.grass[Math.floor(t)], look.grass[Math.min(2, Math.floor(t) + 1)], t % 1).toArray()
  }).flat()
  ground.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  mesh(group, 'outside-ground', ground.translate(GROUND.x, -0.03, GROUND.z), matte, false)
  const path = new THREE.PlaneGeometry(1.2, 9).rotateX(-Math.PI / 2).deleteAttribute('uv').translate(3.5, 0.005, 9.9)
  mesh(group, 'outside-path', path.setAttribute('color', new THREE.Float32BufferAttribute(Array(path.attributes.position.count).fill(look.ground.path[0].toArray()).flat(), 3)), matte, false)

  const hedge = landscapePart('hedge')
  const box = landscapePart('box')
  for (let x = -7, k = 0; x < 14; x += 1, k++)
    mesh(group, 'outside-hedge', painted(hedge, turned(x, -3.4, 1.2 + 0.08 * seeded(k + 40), 0), 'color', tone.copy(look.hedge[0]).lerp(look.hedge[1], seeded(k))), matte, true)
  for (const [x, z, size] of SHRUBS)
    mesh(group, 'outside-shrub', painted(box, turned(x, z, size, seeded(x * z) * 6), 'color', tone.copy(look.hedge[0]).lerp(look.hedge[1], seeded(x + z)).offsetHSL(0, 0, -0.03)), matte, true)
  for (const geometry of [hedge, box]) geometry.dispose()

  const models = treeModels()
  if (!models) return
  const leaves = frosted(treeMaterial())
  for (const tree of TREES) {
    const standing = { ...tree, ...treeLook(mix, tree, seeded(tree.x * 3 + tree.z) * 0.35) }
    const key = keyOf(standing, season)
    const model = models.get(key)
    if (!model) continue
    const crown = standing.crown(season === 'winter' && !tree.pine ? 2 : 1, tone).multiplyScalar(2)
    const paint = model.getAttribute('paint')
    mesh(group, `outside-${key}`, painted(model, placed(tree).clone(), 'paint', crown, (k) => paint.getW(k)), leaves, false)
  }
}
