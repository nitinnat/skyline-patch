import * as THREE from 'three'
import { moonlitCloth } from '../beds/frostCover'
import { keep } from '../world/shared'

// Horticultural fleece drawn down over a plant too big for a bell on its tile: tied round the pot's rim, it billows out
// to just inside the tile's edges and is gathered over the top of the plant. Leaves that reach past the tile press out
// against it rather than the fleece growing over the next tile.

const CLOTH = new THREE.Color(0xf1f3ec)
const TWINE = new THREE.Color(0x9c8a64)
const SHEER = 0.94
const OPEN = 0.3
const CROWN = 0.72
const FOLD = 0.05
const TIE = 0.035
const AROUND = 48
const UP = 24

const moonlight = { value: 0 }
const cloth = keep(
  new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.9 }),
)
cloth.onBeforeCompile = (shader) => {
  shader.uniforms.uMoonlight = moonlight
  shader.fragmentShader = moonlitCloth(shader.fragmentShader)
}
cloth.customProgramCacheKey = () => 'pot-fleece'

// How far out at `angle` the rounded rectangle `half` wide in x and z reaches, squarer as `power` grows.
const outline = ([hx, hz]: number[], power: number, angle: number) =>
  (Math.abs(Math.cos(angle) / hx) ** power + Math.abs(Math.sin(angle) / hz) ** power) ** (-1 / power)

const geometries = new Map<string, THREE.BufferGeometry>()

// A fleece one unit tall from its tie round a rim `tie` wide to its crown, `half` wide where it billows.
function fleeceGeometry(tie: number[], tiePower: number, half: number[]) {
  const key = [...tie, tiePower, ...half].map((value) => value.toFixed(3)).join(',')
  const found = geometries.get(key)
  if (found) return found
  const positions: number[] = []
  const colors: number[] = []
  const color = new THREE.Color()
  const rows = [-0.04, ...Array.from({ length: UP + 1 }, (_, j) => j / UP)]
  for (const t of rows)
    for (let i = 0; i < AROUND; i++) {
      const angle = (i / AROUND) * Math.PI * 2
      const full = outline(half, 4, angle)
      const tied = Math.min(outline(tie, tiePower, angle) * (t < 0 ? 1.1 : 1), full)
      const open = 1 - (1 - Math.min(Math.max(t, 0) / OPEN, 1)) ** 2
      const crown = t <= CROWN ? 1 : Math.sqrt(1 - ((t - CROWN) / (1 - CROWN)) ** 2)
      const crease = Math.sin(angle * 9 + t * 6 + Math.sin(angle * 4) * 2)
      const k = crown * (1 - FOLD * open * crown * (crease + 1))
      const out = (tied + (full - tied) * open) * k
      positions.push(out * Math.cos(angle), t, out * Math.sin(angle))
      const twine = t >= 0 && t <= TIE
      color.copy(twine ? TWINE : CLOTH).multiplyScalar(0.98 - 0.12 * Math.max(0, crease) * open)
      colors.push(color.r, color.g, color.b, twine ? 1 : SHEER)
    }
  const index: number[] = []
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < AROUND; i++) {
      const [a, b] = [j * AROUND + i, j * AROUND + ((i + 1) % AROUND)]
      index.push(a, a + AROUND, b, b, a + AROUND, b + AROUND)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  geometries.set(key, keep(geometry))
  return geometry
}

// Fleece tied round a rim `tie` wide at height `tieAt`, round if `round` and squared off for a trough, billowing out to
// `half` and drawn over to `top`.
export function buildFleece(tie: number[], round: boolean, tieAt: number, half: number[], top: number) {
  const fleece = new THREE.Mesh(fleeceGeometry(tie, round ? 2 : 6, half), cloth)
  fleece.name = 'fleece'
  fleece.position.y = tieAt
  fleece.scale.y = top - tieAt
  fleece.receiveShadow = true
  fleece.renderOrder = 2
  fleece.onBeforeRender = (_renderer, scene) => (moonlight.value = Number(scene.userData.glow ?? 0))
  return Object.assign(new THREE.Group().add(fleece), { name: 'cloche' })
}
