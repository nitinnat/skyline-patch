import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { merged, tinted } from '../farm/farmModels'
import { keep } from '../world/shared'
import { extent, gaps, type InteriorPlan, type Opening, type Room, roomAt, type Side } from './plan'

export const WALL_TALL = 3
export const CUT = 0.5
// The layer of what only casts shadows: the front walls and the ceiling the camera looks in past.
export const SHADOW_ONLY = 1
const THICK = 0.3
export const INNER = 0.2
const PANEL = 1.05
const SILL = 1.1
const LINTEL = 2.45
const DOOR_TOP = 2.55
const TRIM = 0x6e4f35
const FRAME = 0xf3ece0
const VOID = 0x3a2c22
const BOARDS = [0xb07f50, 0xc29463, 0xa97a4c, 0xbd8f5e, 0xb48555, 0xc69a69]
const TILES = [0xdccbb0, 0xd3c09f, 0xcfba96, 0xd8c6a6]
const BRICKS = [0xa86a4f, 0xb5775a, 0x9d6148, 0xb87f62, 0xa3684e, 0xc08a6c]
const MORTAR = 0xb9ab95
// How wide the boards of a board-lined wall are, and how much each one's tone strays from the room's.
const BOARD = 0.42
const GRAIN = [1, 0.94, 1.04, 0.97, 0.91, 1.02]

// The surfaces of a building's inside: matte for wood, plaster and cloth, glossy for glaze and tile. Each piece's
// colour rides on its geometry, so a whole room is a handful of draws.
export interface Finishes {
  matte: THREE.MeshStandardMaterial
  glossy: THREE.MeshStandardMaterial
}

// A room draws every build in it with these, so no one build owns them: the room that made them frees them as it goes.
export const createFinishes = (): Finishes => ({
  matte: keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 })),
  glossy: keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32 })),
})

// Bevels this small read the same cut once as rounded, from as far as the camera stands.
const SHARP = 0.02
const roundedKey = (w: number, h: number, d: number, r: number) => `in-${w.toFixed(3)}-${h.toFixed(3)}-${d.toFixed(3)}-${r}`

// A painted rounded box, centred at x, y, z.
export function block(
  parent: THREE.Object3D,
  material: THREE.Material,
  color: number,
  [w, h, d]: [number, number, number],
  [x, y, z]: [number, number, number],
  r = 0.015,
) {
  const radius = Math.min(r, w / 2, h / 2, d / 2)
  const geometry = tinted(roundedKey(w, h, d, radius), color, () => new RoundedBoxGeometry(w, h, d, radius > SHARP ? 2 : 1, radius))
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

// A wall seen from its room: `u` runs along it, `w` into the room from the wall's line, and `normal` points inward.
export interface Face {
  side: Side
  line: number
  normal: THREE.Vector3
}

export const faceOf = (room: Room, side: Side): Face => {
  if (side === 'north') return { side, line: room.y, normal: new THREE.Vector3(0, 0, 1) }
  if (side === 'south') return { side, line: room.y + room.h, normal: new THREE.Vector3(0, 0, -1) }
  if (side === 'west') return { side, line: room.x, normal: new THREE.Vector3(1, 0, 0) }
  return { side, line: room.x + room.w, normal: new THREE.Vector3(-1, 0, 0) }
}

const along = ({ side }: Face) => (side === 'north' || side === 'south' ? 'x' : 'z')

// The world point `u` along a face, `v` up and `w` into the room.
export function onFace(face: Face, u: number, v: number, w: number): [number, number, number] {
  const into = face.line + w * (face.normal.x + face.normal.z)
  return along(face) === 'x' ? [u, v, into] : [into, v, u]
}

// A box's size laid on a face: `su` along it, `sv` up, `sw` into the room.
export const sizeOn = (face: Face, su: number, sv: number, sw: number): [number, number, number] =>
  along(face) === 'x' ? [su, sv, sw] : [sw, sv, su]

export const turnOf = (face: Face) => Math.atan2(face.normal.x, face.normal.z)

interface Hole {
  from: number
  to: number
  bottom: number
  top: number
  opening: Opening
}

// One wall of a room, from end to end, with the holes cut in it.
interface Run {
  face: Face
  room: Room
  from: number
  to: number
  inner: boolean
  low: boolean
  holes: Hole[]
}

// An arch is cut to the top of its wall, so the way through reads from above as a break in the wall.
const holeOf = (room: Room, opening: Opening): Hole => {
  const start = (opening.side === 'north' || opening.side === 'south' ? room.x : room.y) + opening.at
  const top = { door: DOOR_TOP, arch: WALL_TALL, window: LINTEL }[opening.kind]
  return { from: start, to: start + opening.width, bottom: opening.kind === 'window' ? SILL : 0, top, opening }
}

// The stretches of a run between the given holes.
function between(from: number, to: number, holes: Hole[]) {
  const spans: [number, number][] = []
  let at = from
  for (const hole of holes) {
    spans.push([at, hole.from])
    at = hole.to
  }
  spans.push([at, to])
  return spans.filter(([a, b]) => b - a > 0.05)
}

// Every wall once: an outer wall for each room side on the edge of the plan, and one wall between two rooms, drawn from
// the west or north room, open where an arch joins them.
function runs(plan: InteriorPlan): Run[] {
  const { width, depth } = extent(plan)
  return plan.rooms.flatMap((room) =>
    (['north', 'south', 'west', 'east'] as const).flatMap((side) => {
      const face = faceOf(room, side)
      const ns = side === 'north' || side === 'south'
      const beyond = { x: side === 'west' ? room.x - 1 : side === 'east' ? room.x + room.w : room.x, y: side === 'north' ? room.y - 1 : side === 'south' ? room.y + room.h : room.y }
      const next = roomAt(plan, beyond)
      if (next && (side === 'north' || side === 'west')) return []
      const own = plan.openings.filter((opening) => opening.side === side && opening.room === room.key)
      const through = (beside: Room) =>
        plan.openings.filter((opening) => opening.room === beside.key && gaps(plan, opening).some(([, out]) => roomAt(plan, out) === room))
      const holes = [...own.map((opening) => holeOf(room, opening)), ...(next ? through(next).map((opening) => holeOf(next, opening)) : [])]
      const from = ns ? room.x - (room.x === 0 && !next ? THICK : 0) : room.y
      const to = ns ? room.x + room.w + (room.x + room.w === width && !next ? THICK : 0) : room.y + room.h
      return [{ face, room, from, to, inner: Boolean(next), low: side === 'south' && room.y + room.h === depth, holes: holes.sort((a, b) => a.from - b.from) }]
    }),
  )
}

// The pieces of wall between and around the holes, each as a span along the run and a height range.
function pieces({ from, to, holes }: Run, tall: number) {
  const out: { a: number; b: number; y0: number; y1: number }[] = []
  let at = from
  for (const hole of holes) {
    if (hole.from > at) out.push({ a: at, b: hole.from, y0: 0, y1: tall })
    if (hole.bottom > 0) out.push({ a: hole.from, b: hole.to, y0: 0, y1: Math.min(hole.bottom, tall) })
    if (hole.top < tall) out.push({ a: hole.from, b: hole.to, y0: hole.top, y1: tall })
    at = hole.to
  }
  if (to > at) out.push({ a: at, b: to, y0: 0, y1: tall })
  return out.filter(({ a, b, y0, y1 }) => b - a > 0.001 && y1 - y0 > 0.001)
}

function wallBody(group: THREE.Group, finishes: Finishes, run: Run, tall: number, painted: boolean) {
  const { face, room, inner } = run
  const thick = inner ? INNER : THICK
  const middle = inner ? 0 : -THICK / 2
  for (const { a, b, y0, y1 } of pieces(run, tall)) {
    const bands = painted
      ? [
          [y0, Math.min(y1, PANEL), room.panel],
          [Math.max(y0, PANEL), y1, room.plaster],
        ]
      : [[y0, y1, room.plaster]]
    for (const [low, high, color] of bands)
      if (high - low > 0.001)
        block(group, finishes.matte, color, sizeOn(face, b - a, high - low, thick), onFace(face, (a + b) / 2, (low + high) / 2, middle), 0.004)
    if (painted && room.lining === 'boards' && y1 > PANEL) boards(group, finishes, face, room.plaster, a, b, Math.max(y0, PANEL), y1)
  }
}

// Upright boards over the plaster band of a board-lined wall, each its own tone, the seams between them dark.
function boards(group: THREE.Group, finishes: Finishes, face: Face, color: number, a: number, b: number, low: number, high: number) {
  for (let u = Math.floor(a / BOARD) * BOARD; u < b; u += BOARD) {
    const from = Math.max(u, a)
    const to = Math.min(u + BOARD, b)
    if (to - from < 0.02) continue
    const tone = new THREE.Color(color).multiplyScalar(GRAIN[Math.abs(Math.round(u / BOARD)) % GRAIN.length]).getHex()
    block(group, finishes.matte, tone, sizeOn(face, to - from - 0.014, high - low, 0.02), onFace(face, (from + to) / 2, (low + high) / 2, 0.01), 0.004)
  }
}

// Baseboard, chair rail and the timber plate along the top on each face of a wall, broken by its doorways, and the
// plate also by whatever is cut to its top.
function wallTrim(group: THREE.Group, finishes: Finishes, run: Run, tall: number) {
  const { face, inner, from, to } = run
  const faces = inner ? [face, { ...face, normal: face.normal.clone().negate() }] : [face]
  const depth = inner ? INNER / 2 : 0
  for (const side of faces)
    for (const [a, b] of between(from, to, run.holes.filter(({ bottom }) => bottom === 0))) {
      const u = (a + b) / 2
      block(group, finishes.matte, TRIM, sizeOn(side, b - a, 0.16, 0.035), onFace(side, u, 0.08, depth + 0.017), 0.008)
      if (tall > PANEL) block(group, finishes.matte, TRIM, sizeOn(side, b - a, 0.05, 0.05), onFace(side, u, PANEL, depth + 0.025), 0.01)
    }
  const capW = (inner ? INNER : THICK) + 0.04
  const capAt = inner ? 0 : -THICK / 2
  const ends = inner ? 0 : 0.02
  for (const [a, b] of between(from - ends, to + ends, run.holes.filter(({ bottom, top }) => bottom < tall && top >= tall)))
    block(group, finishes.matte, run.low ? 0x8a6a4c : TRIM, sizeOn(face, b - a, 0.1, capW), onFace(face, (a + b) / 2, tall + 0.05, capAt), 0.02)
}

function openingTrim(group: THREE.Group, finishes: Finishes, run: Run, hole: Hole, tall: number) {
  const { face, inner } = run
  const faces = inner ? [face, { ...face, normal: face.normal.clone().negate() }] : [face]
  const depth = inner ? INNER / 2 : 0
  const color = hole.opening.kind === 'window' ? FRAME : TRIM
  const top = Math.min(hole.top, tall)
  for (const side of faces) {
    const bottom = Math.max(hole.bottom, 0)
    for (const edge of [hole.from - 0.05, hole.to + 0.05])
      block(group, finishes.matte, color, sizeOn(side, 0.1, top - bottom + (top < tall ? 0.1 : 0), 0.04), onFace(side, edge, (bottom + top) / 2, depth + 0.02), 0.01)
    if (top < tall) block(group, finishes.matte, color, sizeOn(side, hole.to - hole.from + 0.2, 0.12, 0.05), onFace(side, (hole.from + hole.to) / 2, top + 0.06, depth + 0.025), 0.012)
    if (hole.opening.kind === 'window')
      block(group, finishes.matte, color, sizeOn(side, hole.to - hole.from + 0.26, 0.07, 0.2), onFace(side, (hole.from + hole.to) / 2, hole.bottom - 0.035, depth + 0.07), 0.015)
  }
  if (hole.opening.kind !== 'door') return
  const sill = sizeOn(face, hole.to - hole.from, 0.04, THICK + 0.04)
  block(group, finishes.matte, 0x8a6a4c, sill, onFace(face, (hole.from + hole.to) / 2, 0.02, -THICK / 2), 0.01)
}

// The window glass and what shows through it, placed on the outer face of the wall, looking into the room.
export interface Pane {
  centre: THREE.Vector3
  width: number
  height: number
  turn: number
  shown: boolean
}

function panes(all: Run[]): Pane[] {
  return all.flatMap((run) =>
    run.holes
      .filter(({ opening }) => opening.kind === 'window')
      .map((hole) => {
        const [x, y, z] = onFace(run.face, (hole.from + hole.to) / 2, (hole.bottom + hole.top) / 2, -THICK * 0.62)
        return { centre: new THREE.Vector3(x, y, z), width: hole.to - hole.from, height: hole.top - hole.bottom, turn: turnOf(run.face), shown: !run.low }
      }),
  )
}

function mullions(group: THREE.Group, finishes: Finishes, pane: Pane) {
  const holder = new THREE.Group()
  holder.position.copy(pane.centre)
  holder.rotation.y = pane.turn
  const { width, height } = pane
  block(holder, finishes.matte, FRAME, [width, 0.06, 0.06], [0, 0, 0.04], 0.01)
  block(holder, finishes.matte, FRAME, [0.06, height, 0.06], [0, 0, 0.04], 0.01)
  for (const y of [-height / 2 + 0.04, height / 2 - 0.04]) block(holder, finishes.matte, FRAME, [width, 0.08, 0.08], [0, y, 0.02], 0.01)
  for (const x of [-width / 2 + 0.04, width / 2 - 0.04]) block(holder, finishes.matte, FRAME, [0.08, height, 0.08], [x, 0, 0.02], 0.01)
  group.add(holder)
}

// Planks running east to west in staggered lengths, or square tiles, each its own tone, over a dark underlay that
// shows in the seams; or bricks laid in a running bond over pale mortar.
function floor(group: THREE.Group, finishes: Finishes, room: Room, seed: number) {
  const pick = (k: number, of: number[]) => of[Math.abs(Math.floor(Math.sin((k + seed) * 91.7) * 1000)) % of.length]
  if (room.floor === 'bricks') {
    const [long, wide] = [0.5, 0.25]
    block(group, finishes.matte, MORTAR, [room.w, 0.03, room.h], [room.x + room.w / 2, 0.015, room.y + room.h / 2], 0)
    for (let r = 0; r < room.h / wide; r++)
      for (let x = room.x - (r % 2 ? long / 2 : 0), k = 0; x < room.x + room.w; x += long, k++) {
        const a = Math.max(x, room.x)
        const b = Math.min(x + long, room.x + room.w)
        if (b - a > 0.08) block(group, finishes.matte, pick(r * 11 + k, BRICKS), [b - a - 0.03, 0.05, wide - 0.03], [(a + b) / 2, 0.025, room.y + (r + 0.5) * wide], 0.012)
      }
    return
  }
  if (room.floor === 'boards') {
    const row = 0.25
    for (let r = 0; r < room.h / row; r++) {
      let x = room.x - ((r * 0.37) % 1.1)
      for (let k = 0; x < room.x + room.w; k++) {
        const length = [1.6, 2.1, 1.3, 1.85][(r + k) % 4]
        const a = Math.max(x, room.x)
        const b = Math.min(x + length, room.x + room.w)
        if (b - a > 0.08) block(group, finishes.matte, pick(r * 7 + k, BOARDS), [b - a - 0.012, 0.05, row - 0.014], [(a + b) / 2, 0.025, room.y + (r + 0.5) * row], 0.006)
        x += length
      }
    }
    return
  }
  const tile = 0.5
  for (let r = 0; r < room.h / tile; r++)
    for (let c = 0; c < room.w / tile; c++)
      block(group, finishes.glossy, pick(r * 13 + c, TILES), [tile - 0.025, 0.05, tile - 0.025], [room.x + (c + 0.5) * tile, 0.025, room.y + (r + 0.5) * tile], 0.012)
}

// The rooms' floors and walls, built once: what the camera sees, and a full-height copy of the front walls with a
// ceiling that only casts shadows, so the window light falls in through the windows alone. Sun falls freely into a
// glass room.
export function buildShell(plan: InteriorPlan, finishes: Finishes) {
  const { width, depth } = extent(plan)
  const all = runs(plan)
  const seen = new THREE.Group()
  block(seen, finishes.matte, VOID, [width + THICK * 2, 0.04, depth + THICK * 2], [width / 2, 0.005, depth / 2], 0)
  plan.rooms.forEach((room, k) => floor(seen, finishes, room, k * 17))
  for (const run of all) {
    const tall = run.low || run.room.lining === 'glass' ? CUT : WALL_TALL
    wallBody(seen, finishes, run, tall, !run.low)
    if (run.room.lining !== 'glass') wallTrim(seen, finishes, run, tall)
    for (const hole of run.holes) if (hole.bottom < tall) openingTrim(seen, finishes, run, hole, tall)
  }
  const glass = panes(all)
  for (const pane of glass) if (pane.shown) mullions(seen, finishes, pane)
  const caster = new THREE.Group()
  const roofed = plan.rooms.filter(({ lining }) => lining !== 'glass')
  for (const run of all.filter(({ low, room }) => low && roofed.includes(room))) wallBody(caster, finishes, { ...run, low: false }, WALL_TALL, false)
  if (roofed.length) block(caster, finishes.matte, VOID, [width + THICK * 2, 0.2, depth + THICK * 2], [width / 2, WALL_TALL + 0.2, depth / 2], 0)
  const shadow = merged(caster)
  shadow.traverse((part) => {
    part.layers.set(SHADOW_ONLY)
    part.castShadow = true
  })
  return { seen: merged(seen), shadow, panes: glass }
}

// One mesh of a quad per pane, `inset` in front of the glass, for the sky, the rain and the snow seen through it.
export function paneQuads(panes: Pane[], inset: number, material: THREE.Material, shade?: (y: number) => THREE.Color) {
  const quads = panes
    .filter(({ shown }) => shown)
    .map(({ centre, width, height, turn }) => {
      const quad = new THREE.PlaneGeometry(width, height, 1, 4)
      if (shade) {
        const position = quad.attributes.position
        const colors = Array.from({ length: position.count }, (_, i) => shade(position.getY(i) / height + 0.5).toArray()).flat()
        quad.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      }
      return quad.applyMatrix4(new THREE.Matrix4().makeRotationY(turn).setPosition(centre).multiply(new THREE.Matrix4().makeTranslation(0, 0, inset)))
    })
  const mesh = new THREE.Mesh(quads.length ? mergeGeometries(quads) : new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3)), material)
  mesh.visible = quads.length > 0
  quads.forEach((quad) => quad.dispose())
  return mesh
}
