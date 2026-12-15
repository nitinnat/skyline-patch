import * as THREE from 'three'
import { keep } from '../world/shared'

// Horticultural fleece drawn down over a plant too big for a bell on its tile: tied with twine round the pot's rim, where
// it gathers in folds, it billows out to just inside the tile's edges and is drawn over the top of the plant. Like real
// fleece it gathers the plant's branches in, so nothing pokes through it.

export interface Fleece {
  tie: number[]
  round: boolean
  tieAt: number
  half: number[]
  top: number
}

const CLOTH = new THREE.Color(0xf1f3ec)
const TWINE = new THREE.Color(0x6e5a3a)
const SHEER = 0.68
const OPEN = 0.3
const CROWN = 0.72
const FOLD = 0.05
const TIE = 0.05
const CORD = 1.03
const GATHER = 0.07
const PLEATS = 18
const SKIRT = [-0.06, -0.035, -0.015]
const ROOM = 0.95
const AROUND = 96
const UP = 24
const RISE = Array.from({ length: UP }, (_, j) => TIE + 0.02 + ((j + 1) / UP) * (1 - TIE - 0.02))

const cloth = keep(
  new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.9 }),
)

// How far out at `angle` the rounded rectangle `half` wide in x and z reaches, squarer as `power` grows.
const outline = ([hx, hz]: number[], power: number, angle: number) =>
  (Math.abs(Math.cos(angle) / hx) ** power + Math.abs(Math.sin(angle) / hz) ** power) ** (-1 / power)

const tiePower = (round: boolean) => (round ? 2 : 6)
const opening = (t: number) => 1 - (1 - Math.min(Math.max(t, 0) / OPEN, 1)) ** 2
const crowning = (t: number) => (t <= CROWN ? 1 : Math.sqrt(Math.max(0, 1 - ((t - CROWN) / (1 - CROWN)) ** 2)))
const bunching = (t: number) => (t < 0 ? 0.6 : Math.min(1, Math.max(0, (t - TIE) / 0.04)) * (1 - opening(t)))
// The least share of its reach the cloth comes in to at `t`, in the deepest of its creases and pleats.
const least = (t: number) => (1 - 2 * FOLD * opening(t) * crowning(t)) * (1 - GATHER * bunching(t))

// How far out the fleece reaches at height `t` of its rise and `angle` round it, before its creases.
function reach(tie: number[], power: number, half: number[], t: number, angle: number) {
  const full = outline(half, 4, angle)
  const tied = Math.min(outline(tie, power, angle), full)
  return (tied + (full - tied) * opening(t)) * crowning(t)
}

// The least the cloth reaches at `t` as drawn: straight between the rows of its rise, so inside its curve near the crown.
function drawnReach(tie: number[], power: number, half: number[], t: number, angle: number) {
  const j = RISE.findIndex((row) => row >= t)
  if (j < 1) return reach(tie, power, half, t, angle) * least(t)
  const k = (t - RISE[j - 1]) / (RISE[j] - RISE[j - 1])
  const at = (row: number) => reach(tie, power, half, row, angle) * least(row)
  return at(RISE[j - 1]) * (1 - k) + at(RISE[j]) * k
}

// Gathers each plant in toward the middle of the pot, its stem and its spread alike, until every point of it sits inside
// the fleece, its height kept. Drawn in about the fleece's own axis, a point keeps its bearing, so one pass finds how far.
export function gatherUnder({ tie, round, tieAt, half, top }: Fleece, plants: THREE.Object3D[]) {
  const power = tiePower(round)
  const point = new THREE.Vector3()
  for (const plant of plants) {
    plant.updateMatrixWorld(true)
    let drawn = 1
    plant.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh)) return
      const position = mesh.geometry.getAttribute('position')
      for (let i = 0; i < position.count; i++) {
        const { x, y, z } = point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
        const t = Math.max(0, (y - tieAt) / (top - tieAt))
        drawn = Math.min(drawn, (drawnReach(tie, power, half, t, Math.atan2(z, x)) * ROOM) / Math.hypot(x, z))
      }
    })
    if (drawn === 1) continue
    plant.position.x *= drawn
    plant.position.z *= drawn
    plant.scale.x *= drawn
    plant.scale.z *= drawn
    plant.updateMatrixWorld(true)
  }
}

const geometries = new Map<string, THREE.BufferGeometry>()

// A fleece one unit tall from its tie round a rim `tie` wide to its crown, `half` wide where it billows: a gathered frill
// below the twine, pleats bunched just above it that ease out as the cloth opens, and soft creases down to the crown.
function fleeceGeometry(tie: number[], power: number, half: number[]) {
  const key = [...tie, power, ...half].map((value) => value.toFixed(3)).join(',')
  const found = geometries.get(key)
  if (found) return found
  const positions: number[] = []
  const colors: number[] = []
  const color = new THREE.Color()
  const rows: [number, boolean][] = [
    ...SKIRT.map((t): [number, boolean] => [t, false]),
    [-0.012, false],
    [-0.01, true],
    [TIE + 0.01, true],
    [TIE + 0.012, false],
    ...RISE.map((t): [number, boolean] => [t, false]),
  ]
  for (const [t, twine] of rows)
    for (let i = 0; i < AROUND; i++) {
      const angle = (i / AROUND) * Math.PI * 2
      const full = outline(half, 4, angle)
      const tied = Math.min(outline(tie, power, angle), full)
      const pleat = Math.sin(angle * PLEATS + Math.sin(angle * 5) * 1.5)
      const open = opening(t)
      const crown = crowning(t)
      const crease = Math.sin(angle * 9 + t * 6 + Math.sin(angle * 4) * 2)
      const bunched = bunching(t)
      const out = twine
        ? tied * CORD
        : Math.min(reach(tie, power, half, t, angle) * (1 + (t < 0 ? 0.04 * (t / SKIRT[0]) : 0)) * (1 - FOLD * open * crown * (crease + 1)) * (1 + GATHER * bunched * pleat), full)
      positions.push(out * Math.cos(angle), t, out * Math.sin(angle))
      color.copy(twine ? TWINE : CLOTH).multiplyScalar(twine ? 1 : 0.98 - 0.12 * Math.max(0, crease) * open - 0.1 * Math.max(0, -pleat) * bunched)
      colors.push(color.r, color.g, color.b, twine ? 1 : SHEER * (1 - 0.6 * Math.max(0, t / SKIRT[0])))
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
export function buildFleece({ tie, round, tieAt, half, top }: Fleece) {
  const fleece = new THREE.Mesh(fleeceGeometry(tie, tiePower(round), half), cloth)
  fleece.name = 'fleece'
  fleece.position.y = tieAt
  fleece.scale.y = top - tieAt
  fleece.receiveShadow = true
  fleece.renderOrder = 2
  return Object.assign(new THREE.Group().add(fleece), { name: 'cloche' })
}
