import * as THREE from 'three'
import type { FarmOut, Tiles } from '../api/types'
import type { WorldLook } from '../world/palette'
import { outlineOf, TINT } from './farmModels'
import { benches, DIRECTIONS, type Direction, within } from './grid'
import { FACING } from './heroWalker'
import { grassAt } from './meadow'
import { authoredTrail } from './meadowModels'
import { shadowChild } from './slim'

const STEP: Record<Direction, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
// Where on its tile's side a mown edge stands, from the tile's corner, and how it turns to face the trail.
const SIDE: Record<Direction, [number, number]> = { up: [0.5, 0], down: [0.5, 1], left: [0, 0.5], right: [1, 0.5] }
// Each pass of the mower leaves the grass laid one way, then the other, lighter and darker by turns along the trail.
const STRIPE = [0.95, 1.05]
const MOWN_LIGHT = 0.4

// Where he sits on a bench: over the middle of its seat, a hand back from the middle of its tile.
export function seatOf({ tile, facing }: { tile: { x: number; y: number }; facing: Direction }) {
  const [dx, dz] = STEP[facing]
  return { at: { x: tile.x + 0.5 - dx * 0.04, z: tile.y + 0.5 - dz * 0.04 }, face: FACING[facing] }
}

function mownGround(trails: [number, number][][], look: WorldLook) {
  const positions: number[] = []
  const colors: number[] = []
  const colour = new THREE.Color()
  for (const trail of trails)
    trail.forEach(([x, y], k) => {
      for (const [dx, dz] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) {
        grassAt(x + dx, y + dz, look.grass, colour).lerp(look.grass[2], MOWN_LIGHT).multiplyScalar(STRIPE[k % 2])
        positions.push(x + dx, 0, y + dz)
        colors.push(colour.r, colour.g, colour.b)
      }
    })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3 })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'mown-trail'
  mesh.position.y = 0.008
  mesh.receiveShadow = true
  return mesh
}

// The meadow's edge along each side of a trail tile that meets standing meadow, the season's grass colour.
function mownEdges(farm: FarmOut, plots: { rect: Tiles; trail: [number, number][] }[], look: WorldLook) {
  const geometry = authoredTrail('mown_edge')
  const spots: { x: number; z: number; turn: number }[] = []
  for (const { rect, trail } of plots) {
    const mown = new Set(trail.map(([x, y]) => `${x},${y}`))
    for (const [x, y] of trail)
      for (const side of DIRECTIONS) {
        const next = { x: x + STEP[side][0], y: y + STEP[side][1] }
        if (mown.has(`${next.x},${next.y}`) || !within(rect, next) || farm.layout.rows[next.y]?.[next.x] !== 'g') continue
        spots.push({ x: x + SIDE[side][0], z: y + SIDE[side][1], turn: FACING[side] + Math.PI })
      }
  }
  if (!geometry || !spots.length) return null
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, color: look.grass[1] })
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length)
  const matrix = new THREE.Matrix4()
  const spin = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  spots.forEach(({ x, z, turn }, i) =>
    mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(x, 0, z), spin.setFromAxisAngle(up, turn), new THREE.Vector3(1, 1, 1))),
  )
  mesh.name = 'mown-edge'
  mesh.receiveShadow = true
  return mesh
}

function bench(at: { x: number; y: number }, facing: Direction) {
  const geometry = authoredTrail('lookout_bench')
  if (!geometry) return null
  const mesh = new THREE.Mesh(geometry, TINT)
  shadowChild(mesh, outlineOf(geometry))
  mesh.position.set(at.x + 0.5, 0, at.y + 0.5)
  mesh.rotation.y = FACING[facing]
  mesh.name = 'lookout-bench'
  mesh.receiveShadow = true
  return mesh
}

// Every bought meadow's mown trail: the cut grass striped along it, the meadow's edge standing against it once the
// meadow has `grown` past bare soil, and the lookout bench at its end. The authored geometry is the page's; dispose
// frees what is made here.
export function buildTrails(farm: FarmOut, look: WorldLook, grown: Set<string>) {
  const group = new THREE.Group()
  group.name = 'trails'
  const laid = farm.land.filter(({ owned, trail }) => owned && trail.length > 1)
  const ground = mownGround(
    laid.map(({ trail }) => trail),
    look,
  )
  const edges = mownEdges(
    farm,
    laid.filter(({ key }) => grown.has(key)),
    look,
  )
  const seats = benches(farm).flatMap(({ tile, facing }) => bench(tile, facing) ?? [])
  group.add(ground, ...(edges ? [edges] : []), ...seats)
  group.visible = laid.length > 0
  return {
    group,
    dispose() {
      ground.geometry.dispose()
      ground.material.dispose()
      edges?.dispose()
      edges?.material.dispose()
    },
  }
}
