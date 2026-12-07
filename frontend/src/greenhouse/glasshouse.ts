import * as THREE from 'three'
import { tinted } from '../farm/farmModels'
import { box } from './trays'

const FRAME = 0xf4f2ea
const SILL = 0xd8d0c0
const GUTTER = 0x59605d
const POST = 0.08
const BAR = 0.035
// How far apart the main posts stand, about; each bay between them is split again by a slim glazing bar.
const BAY = 0.95

// A glasshouse from the middle of its floor: `w` by `d` between its wall lines, glazed from a knee wall `wall` thick and
// `knee` tall up to the eaves and over a ridged roof, with a doorway `door` wide at `doorX` in the south wall, framed
// from `floor` up to `doorTop`. Cut away, the south wall and roof the camera looks in through are bare glass.
export interface Glasshouse {
  w: number
  d: number
  knee: number
  eave: number
  ridge: number
  wall: number
  doorX: number
  door: number
  doorTop: number
  floor: number
  cutaway?: boolean
}

// A glass pane from `a` to `b` along the ground plan, `low` to `high` up; a gable end is a pentagon up to `peak`.
function pane(group: THREE.Group, glass: THREE.Material, [ax, az]: [number, number], [bx, bz]: [number, number], low: number, high: number, peak?: number) {
  const length = Math.hypot(bx - ax, bz - az)
  const shape = new THREE.Shape()
  shape.moveTo(-length / 2, low)
  shape.lineTo(length / 2, low)
  shape.lineTo(length / 2, high)
  if (peak !== undefined) shape.lineTo(0, peak)
  shape.lineTo(-length / 2, high)
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), glass)
  mesh.position.set((ax + bx) / 2, 0, (az + bz) / 2)
  mesh.rotation.y = -Math.atan2(bz - az, bx - ax)
  mesh.castShadow = false
  group.add(mesh)
}

const stops = (length: number) => {
  const bays = Math.max(2, Math.round(length / BAY))
  return Array.from({ length: bays + 1 }, (_, k) => -length / 2 + (k * length) / bays)
}

// White-painted posts and glazing bars, a rail across every wall, a stone sill on the knee wall, eaves with gutters,
// rafters up to a crested ridge with a finial at each gable, all in `solid`; the glass between them in `panes`.
export function glasshouse(solid: THREE.Group, panes: THREE.Group, matte: THREE.Material, glass: THREE.Material, g: Glasshouse) {
  const { w, d, knee, eave, ridge, wall, doorX, door, doorTop, floor, cutaway = false } = g
  const rail = knee + (eave - knee) * 0.55
  const roofAt = (z: number) => eave + (ridge - eave) * (1 - Math.abs(z) / (d / 2))
  const inDoor = (x: number, margin: number) => Math.abs(x - doorX) < door / 2 + margin
  const xs = stops(w)
  const zs = stops(d)
  const upright = (x: number, z: number, size: number, from: number, to: number) => box(solid, matte, FRAME, [size, to - from, size], [x, (from + to) / 2, z])
  const alongX = (a: number, b: number, y: number, z: number, [tall, deep]: [number, number], color = FRAME) =>
    box(solid, matte, color, [b - a, tall, deep], [(a + b) / 2, y, z])
  const alongZ = (a: number, b: number, y: number, x: number, [tall, deep]: [number, number], color = FRAME) =>
    box(solid, matte, color, [deep, tall, b - a], [x, y, (a + b) / 2])
  const southSpans: [number, number][] = [
    [-w / 2, doorX - door / 2],
    [doorX + door / 2, w / 2],
  ]

  for (const z of [-d / 2, d / 2]) {
    const south = z > 0
    const bare = south && cutaway
    xs.forEach((x, k) => {
      if (bare) return
      if (!south || !inDoor(x, 0.08)) upright(x, z, POST, knee, eave)
      const half = (x + xs[k + 1]) / 2
      if (k < xs.length - 1 && (!south || !inDoor(half, 0.04))) upright(half, z, BAR, knee, eave)
    })
    for (const [a, b] of south ? southSpans : [[-w / 2, w / 2]]) {
      if (!bare) alongX(a, b, rail, z, [0.04, 0.05])
      alongX(a - (a === -w / 2 ? 0.06 : 0), b + (b === w / 2 ? 0.06 : 0), knee + 0.025, z, [0.05, wall + 0.08], SILL)
    }
    if (bare) continue
    alongX(-w / 2 - POST / 2, w / 2 + POST / 2, eave, z, [POST, POST])
    alongX(-w / 2 - 0.08, w / 2 + 0.08, eave - 0.02, z + (south ? 0.09 : -0.09), [0.06, 0.08], GUTTER)
  }
  for (const x of [-w / 2, w / 2]) {
    zs.forEach((z, k) => {
      if (k > 0 && k < zs.length - 1) upright(x, z, POST, knee, roofAt(z))
      const half = (z + zs[k + 1]) / 2
      if (k < zs.length - 1) upright(x, half, BAR, knee, roofAt(half))
    })
    alongZ(-d / 2, d / 2, rail, x, [0.04, 0.05])
    alongZ(-d / 2, d / 2, eave, x, [0.05, 0.05])
    alongZ(-d / 2 - 0.06, d / 2 + 0.06, knee + 0.025, x, [0.05, wall + 0.08], SILL)
  }
  for (const side of [-1, 1]) upright(doorX + side * (door / 2), d / 2, POST, floor, doorTop)
  alongX(doorX - door / 2, doorX + door / 2, doorTop, d / 2, [0.07, POST])

  const slope = Math.hypot(d / 2, ridge - eave)
  const pitch = Math.atan2(ridge - eave, d / 2)
  for (const x of xs)
    for (const end of cutaway ? [-1] : [-1, 1]) box(solid, matte, FRAME, [0.06, 0.06, slope], [x, (eave + ridge) / 2, (end * d) / 4]).rotation.x = end * pitch
  alongX(-w / 2 - 0.1, w / 2 + 0.1, ridge + 0.02, 0, [0.09, 0.1])
  for (let x = -w / 2 + 0.15; x < w / 2 - 0.1; x += 0.22) box(solid, matte, FRAME, [0.025, 0.07, 0.025], [x, ridge + 0.1, 0])
  alongX(-w / 2, w / 2, ridge + 0.14, 0, [0.02, 0.025])
  const knob = tinted('greenhouse-finial', FRAME, () => new THREE.SphereGeometry(0.055, 10, 8))
  for (const end of [-1, 1]) {
    box(solid, matte, FRAME, [0.05, 0.22, 0.05], [(end * (w + 0.2)) / 2, ridge + 0.13, 0])
    const finial = new THREE.Mesh(knob, matte)
    finial.position.set((end * (w + 0.2)) / 2, ridge + 0.28, 0)
    finial.castShadow = true
    solid.add(finial)
  }

  pane(panes, glass, [-w / 2, -d / 2], [w / 2, -d / 2], knee, eave)
  for (const [a, b] of southSpans) pane(panes, glass, [a, d / 2], [b, d / 2], knee, eave)
  pane(panes, glass, [doorX - door / 2, d / 2], [doorX + door / 2, d / 2], doorTop, eave)
  for (const x of [-w / 2, w / 2]) pane(panes, glass, [x, -d / 2], [x, d / 2], knee, eave, ridge)
  for (const end of [-1, 1]) {
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(w, slope), glass)
    roof.position.set(0, (eave + ridge) / 2, (end * d) / 4)
    roof.rotation.x = -Math.PI / 2 + end * pitch
    roof.castShadow = false
    panes.add(roof)
  }
}
