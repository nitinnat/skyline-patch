import * as THREE from 'three'
import { tinted } from '../farm/farmModels'
import { block } from '../interior/shell'
import { worldLook } from '../world/palette'
import { only, type Season } from '../world/season'

const GROUND = { x: 3.5, z: -10, w: 64, d: 72 }
const seeded = (k: number) => Math.abs(Math.sin(k * 127.1 + 311.7) * 43758.5453) % 1

// A rounded bush or tree crown: a low-poly ball squashed a little, centred at x, y, z.
function crown(group: THREE.Group, material: THREE.Material, color: THREE.Color, radius: number, [x, y, z]: [number, number, number]) {
  const mesh = new THREE.Mesh(tinted(`gh-crown-${radius}`, color.getHex(), () => new THREE.IcosahedronGeometry(radius, 1)), material)
  mesh.position.set(x, y, z)
  mesh.scale.y = 0.85
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
}

// The farm round the greenhouse in the season's colours, seen through its glass: mottled grass, the path from its door,
// a clipped hedge behind it, shrubs along its walls, and trees at its back corners and beyond the hedge.
export function farmOutside(group: THREE.Group, matte: THREE.Material, season: Season) {
  const look = worldLook(only(season))
  const ground = new THREE.PlaneGeometry(GROUND.w, GROUND.d, 46, 40).rotateX(-Math.PI / 2).deleteAttribute('uv')
  const position = ground.attributes.position
  const patch = (x: number, z: number) => 0.5 + 0.3 * Math.sin(x * 0.45 + Math.sin(z * 0.3) * 2) + 0.2 * Math.sin(z * 0.6 - x * 0.2)
  const tone = new THREE.Color()
  const colors = Array.from({ length: position.count }, (_, i) => {
    const t = THREE.MathUtils.clamp(patch(position.getX(i), position.getZ(i)) + (seeded(i) - 0.5) * 0.15, 0, 1) * 2
    return tone.lerpColors(look.grass[Math.floor(t)], look.grass[Math.min(2, Math.floor(t) + 1)], t % 1).toArray()
  }).flat()
  ground.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const grass = new THREE.Mesh(ground, matte)
  grass.position.set(GROUND.x, -0.03, GROUND.z)
  grass.receiveShadow = true
  group.add(grass)
  block(group, matte, look.ground.path[0].getHex(), [1.2, 0.04, 9], [3.5, -0.01, 9.9], 0.01)
  for (let x = -7, k = 0; x < 14; x += 1.5, k++)
    block(group, matte, look.hedge[k % 2].getHex(), [1.56, 0.85 + 0.12 * seeded(k + 40), 0.9], [x, 0.45, -3.4], 0.3)
  for (const [x, z, size] of [[-1.5, 0.9, 0.55], [-1.4, 3.9, 0.45], [-1.7, 2.4, 0.35], [8.5, 0.8, 0.5], [8.6, 3.6, 0.6], [8.3, 5.4, 0.35]])
    crown(group, matte, look.hedge[0], size, [x, size * 0.75, z])
  for (const [x, z] of [[-3.6, -1.6], [10.6, -1.2], [-0.8, -6.6], [4.6, -7.8], [9.4, -6.2]]) {
    block(group, matte, look.bark, [0.24, 1.9, 0.24], [x, 0.95, z], 0.05)
    crown(group, matte, look.hedge[1], 1.15, [x, 2.5, z])
    crown(group, matte, look.hedge[0], 0.8, [x + 0.55, 3.05, z + 0.25])
  }
}
