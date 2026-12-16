import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FarmOut, Yard } from '../api/types'
import { frosted } from '../world/frost'
import { hash, rng } from '../world/plants/kit'
import { keep } from '../world/shared'
import { modelParts } from './buildingModels'
import { merged, type Sign, TINT } from './farmModels'
import type { Point } from './grid'
import { farmPathLinks, type PathPiece, pathPiece } from './landscape'
import { loadLettering } from './lettering'

// The balcony's pieces authored in Blender by `assets/yards/rebuild.sh`, each under a node of its own in one file, kept
// for the life of the page: planks one to four tiles long, the deck's fascia and its corner, three walkway pavers, the
// kerb and its corner, the railing's post and span, the gate, the name board, its stand and the plate its name is
// painted on, the farm path's pieces, two of each, with the gap the path leaves in the walkway's kerb, and the garden
// fence's post and its span of two rails, one tile long, round a bed yard.
export interface YardKit {
  planks: THREE.BufferGeometry[]
  fascia: THREE.BufferGeometry
  corner: THREE.BufferGeometry
  pavers: THREE.BufferGeometry[]
  kerb: THREE.BufferGeometry
  kerbCorner: THREE.BufferGeometry
  post: THREE.BufferGeometry
  span: THREE.BufferGeometry
  gate: THREE.BufferGeometry
  stand: THREE.BufferGeometry
  board: THREE.BufferGeometry
  plate: THREE.Box3
  path: Record<PathPiece, THREE.BufferGeometry[]>
  kerbGap: THREE.BufferGeometry
  fencePost: THREE.BufferGeometry
  fenceRail: THREE.BufferGeometry
}

const FILE = 'models/yards/balcony.glb'
let kit: YardKit | undefined
let loading: Promise<void> | undefined

async function fetchKit(): Promise<YardKit | undefined> {
  const found = await modelParts(FILE)
  if (!found) return undefined
  const piece = (name: string) => {
    const geometry = found.parts.get(name)
    if (!geometry) throw new Error(`${FILE} has no ${name}`)
    return keep(geometry)
  }
  const body = (name: string) => piece(`${name}_Body`)
  const paving = (name: string) => [0, 1].map((variant) => body(`Path${name}${variant}`))
  return {
    planks: [1, 2, 3, 4].map((length) => body(`Plank${length}`)),
    fascia: body('Fascia'),
    corner: body('Corner'),
    pavers: [0, 1, 2].map((variant) => body(`Paver${variant}`)),
    kerb: body('Kerb'),
    kerbCorner: body('KerbCorner'),
    post: body('Post'),
    span: body('Span'),
    gate: body('Gate'),
    stand: body('Stand'),
    board: body('Board'),
    plate: new THREE.Box3().setFromObject(new THREE.Mesh(piece('Board_Sign'))),
    path: { end: paving('End'), straight: paving('Straight'), corner: paving('Corner'), tee: paving('Tee'), cross: paving('Cross') },
    kerbGap: body('KerbGap'),
    fencePost: body('FencePost'),
    fenceRail: body('FenceRail'),
  }
}

// Settles once the kit and the lettering for its name boards have loaded or could not be. The farm waits for it before
// its first land, so the yards built in code show only when the file could not be had; then the next land asks again.
export function loadYardModels() {
  loading ??= Promise.all([fetchKit(), loadLettering()])
    .then(([found]) => {
      kit = found
    })
    .catch((error: unknown) => console.warn('[yardModels] Could not load the balcony kit', error))
    .finally(() => {
      if (!kit) loading = undefined
    })
  return loading
}

// The loaded kit, or undefined while there is none, which it then asks for.
export function yardKit() {
  if (!kit) void loadYardModels()
  return kit
}

const UP = new THREE.Vector3(0, 1, 0)
const ONE = new THREE.Vector3(1, 1, 1)
const turn = new THREE.Quaternion()

// A copy of `geometry` stood at (x, z), turned by `angle` and its colour scaled by `tone`.
function laid(geometry: THREE.BufferGeometry, x: number, z: number, angle = 0, tone = 1) {
  const copy = geometry.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), turn.setFromAxisAngle(UP, angle), ONE))
  const color = copy.getAttribute('color')
  for (let i = 0; i < color.count; i++) color.setXYZ(i, color.getX(i) * tone, color.getY(i) * tone, color.getZ(i) * tone)
  return copy
}

type Tile = [x: number, z: number, angle: number]
type Rect = Pick<Yard, 'x' | 'y' | 'w' | 'h'>

// The middles of the tiles along each edge of `rect`, each turned so its piece's +z side faces out of that edge, and
// its four corner tiles turned so the piece's +z and +x sides face out of both edges they meet.
function rim({ x, y, w, h }: Rect) {
  const edges: Tile[] = []
  for (let i = 0; i < w; i++) edges.push([x + i + 0.5, y + h - 0.5, 0], [x + i + 0.5, y + 0.5, Math.PI])
  for (let j = 0; j < h; j++) edges.push([x + w - 0.5, y + j + 0.5, Math.PI / 2], [x + 0.5, y + j + 0.5, -Math.PI / 2])
  const corners: Tile[] = [
    [x + w - 0.5, y + h - 0.5, 0],
    [x + w - 0.5, y + 0.5, Math.PI / 2],
    [x + 0.5, y + 0.5, Math.PI],
    [x + 0.5, y + h - 0.5, -Math.PI / 2],
  ]
  return { edges, corners }
}

const inside = ({ x, y, w, h }: Rect, tileX: number, tileY: number) => tileX >= x && tileX < x + w && tileY >= y && tileY < y + h

// The deck over a balcony at its real size, two planks to a cell in rows of whole-tile lengths staggered from row to
// row, its fascia round the edge, and the paved walkway round it with a kerb to the grass, open where the path comes in.
function balconyPieces(kit: YardKit, yard: Yard, path: (at: Point) => boolean) {
  const pieces: THREE.BufferGeometry[] = []
  for (let row = 0; row < yard.h * 2; row++) {
    const random = rng(hash(`deck:${yard.area_id}:${row}`))
    const z = yard.y + (row + 0.5) / 2
    for (let from = yard.x, first = true; from < yard.x + yard.w; first = false) {
      const length = Math.min(yard.x + yard.w - from, first ? 1 + Math.floor(random() * 4) : 2 + Math.floor(random() * 3))
      pieces.push(laid(kit.planks[length - 1], from + length / 2, z, random() < 0.5 ? 0 : Math.PI, 0.94 + random() * 0.1))
      from += length
    }
  }
  const deck = rim(yard)
  for (const [x, z, angle] of deck.edges) pieces.push(laid(kit.fascia, x, z, angle))
  for (const [x, z, angle] of deck.corners) pieces.push(laid(kit.corner, x, z, angle))
  const ring = { x: yard.x - 1, y: yard.y - 1, w: yard.w + 2, h: yard.h + 2 }
  const random = rng(hash(`walk:${yard.area_id}`))
  for (let tileY = ring.y; tileY < ring.y + ring.h; tileY++)
    for (let tileX = ring.x; tileX < ring.x + ring.w; tileX++) {
      if (inside(yard, tileX, tileY)) continue
      const paver = kit.pavers[Math.floor(random() * kit.pavers.length)]
      pieces.push(laid(paver, tileX + 0.5, tileY + 0.5, (Math.floor(random() * 4) * Math.PI) / 2, 0.95 + random() * 0.08))
    }
  const walk = rim(ring)
  const corner = ([x, z]: Tile) => walk.corners.some(([cx, cz]) => cx === x && cz === z)
  const outside = ([x, z, angle]: Tile) => ({ x: Math.floor(x + Math.round(Math.sin(angle))), y: Math.floor(z + Math.round(Math.cos(angle))) })
  for (const tile of walk.edges) if (!corner(tile)) pieces.push(laid(path(outside(tile)) ? kit.kerbGap : kit.kerb, ...tile))
  for (const tile of walk.corners) pieces.push(laid(kit.kerbCorner, ...tile))
  return pieces
}

// The paving's finish: the farm's matte paint, rimed by frost and darkened by rain like the ground.
export const PAVED = keep(frosted(TINT.clone()))
PAVED.userData.ground = true

// Every balcony's deck and walkway as one mesh, drawn in one call. `path` tells the tiles of the farm's path.
export function balconyFloor(kit: YardKit, yards: Yard[], path: (at: Point) => boolean) {
  const pieces = yards.flatMap((yard) => balconyPieces(kit, yard, path))
  const floor = new THREE.Mesh(mergeGeometries(pieces), PAVED)
  floor.name = 'balcony-floor'
  floor.receiveShadow = true
  return floor
}

// The farm's own path on `tiles`, each laid with the piece that fits the sides it runs out of, turned and toned its
// own way, as one mesh drawn in one call.
export function farmPath(kit: YardKit, farm: FarmOut, tiles: Point[]) {
  const pieces = tiles.map(({ x, y }) => {
    const { piece, turns } = pathPiece(farmPathLinks(farm, { x, y }))
    const random = rng(hash(`path:${x},${y}`))
    const variants = kit.path[piece]
    const turn = turns[Math.floor(random() * turns.length)]
    return laid(variants[Math.floor(random() * variants.length)], x + 0.5, y + 0.5, (turn * Math.PI) / 2, 0.95 + random() * 0.08)
  })
  const path = new THREE.Mesh(mergeGeometries(pieces), PAVED)
  path.name = 'farm-path'
  path.receiveShadow = true
  return path
}

// The authored gate, and the yard's name painted by `sign` on the board beside the path, on the side away from any door.
// The board stands just outside the railing, so its legs do not read as the railing's posts.
export function authoredGate(kit: YardKit, name: string, sign: Sign, side: 1 | -1) {
  const group = new THREE.Group()
  const x = side * 2.05
  const back = -0.4
  const stand = new THREE.Mesh(kit.stand, TINT)
  stand.position.set(x, 0, back)
  const board = new THREE.Group()
  board.position.set(x, 1.05, back)
  board.rotation.x = -0.45
  board.add(new THREE.Mesh(kit.board, TINT))
  const { x: w, y: h } = kit.plate.getSize(new THREE.Vector3())
  for (const face of [1, -1]) {
    const plate = sign(name, w, h)
    kit.plate.getCenter(plate.position)
    plate.position.z *= face
    plate.rotation.y = face > 0 ? 0 : Math.PI
    board.add(plate)
  }
  group.add(new THREE.Mesh(kit.gate, TINT), stand, board)
  group.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material === TINT) part.castShadow = true
  })
  return merged(group)
}
