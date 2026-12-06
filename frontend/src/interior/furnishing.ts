import * as THREE from 'three'
import type { Piece } from '../api/types'
import { merged } from '../farm/farmModels'
import { yawOf } from '../farm/turns'
import { centreOf, isHung, type Placed, type Spot, windowOf } from './furniture'
import { pieceModel } from './furnitureModels'
import { type InteriorPlan, roomAt, type Side } from './plan'
import type { Glows } from './registry'
import { type Finishes, INNER } from './shell'

const SIDES: Side[] = ['north', 'east', 'south', 'west']

// Where a piece's model stands in the room: the middle of its tiles, or for a picture or curtains the face of the wall
// behind it, along the middle of its tile or its window, turned to face into the room.
export function poseOf(plan: InteriorPlan, piece: Piece, at: Spot) {
  const yaw = yawOf(at.turns)
  if (!isHung(piece)) {
    const { x, y } = centreOf(piece, at)
    return { x, z: y, yaw, span: 1 }
  }
  const side = SIDES[at.turns]
  const room = roomAt(plan, at)
  const opening = piece.spot === 'window' ? windowOf(plan, at) : undefined
  if (!room) return { x: at.x + 0.5, z: at.y + 0.5, yaw, span: 1 }
  const beyond = {
    x: side === 'west' ? room.x - 1 : side === 'east' ? room.x + room.w : at.x,
    y: side === 'north' ? room.y - 1 : side === 'south' ? room.y + room.h : at.y,
  }
  const inset = roomAt(plan, beyond) ? INNER / 2 : 0
  const ns = side === 'north' || side === 'south'
  const along = opening ? (ns ? room.x : room.y) + opening.at + opening.width / 2 : (ns ? at.x : at.y) + 0.5
  const line = { north: room.y + inset, south: room.y + room.h - inset, west: room.x + inset, east: room.x + room.w - inset }[side]
  return { x: ns ? along : line, z: ns ? line : along, yaw, span: opening?.width ?? 1 }
}

export function posedPiece(plan: InteriorPlan, piece: Piece, at: Spot, finishes: Finishes, glows: Glows) {
  const { x, z, yaw, span } = poseOf(plan, piece, at)
  const model = pieceModel(piece.key, finishes, glows, span)
  model.position.set(x, 0, z)
  model.rotation.y = yaw
  return model
}

// Every piece placed in a room, drawn as one mesh per finish however many there are, with a box per piece to tap.
// The merged geometry is its own; the finishes belong to the room.
export class Furnishing {
  readonly group = new THREE.Group()
  private boxes: { id: number; box: THREE.Box3 }[] = []
  private drawn = ''

  constructor(
    private readonly plan: InteriorPlan,
    private readonly finishes: Finishes,
    private readonly glows: Glows,
  ) {}

  // Rebuilds only when what is placed has changed; says whether it did.
  set(placed: Placed[]) {
    const drawn = JSON.stringify(placed.map(({ id, piece, at }) => [id, piece.key, at]))
    if (drawn === this.drawn) return false
    this.drawn = drawn
    this.clear()
    const holder = new THREE.Group()
    this.boxes = placed.map(({ id, piece, at }) => {
      const model = posedPiece(this.plan, piece, at, this.finishes, this.glows)
      holder.add(model)
      model.updateMatrixWorld(true)
      return { id, box: new THREE.Box3().setFromObject(model) }
    })
    if (placed.length) this.group.add(merged(holder))
    console.info(`[furnishing] ${this.plan.key}: ${placed.length} pieces drawn`)
    return true
  }

  // The piece under a ray, nearest first.
  pick(ray: THREE.Ray) {
    const hits = this.boxes
      .map(({ id, box }) => ({ id, at: ray.intersectBox(box, new THREE.Vector3()) }))
      .filter((hit): hit is { id: number; at: THREE.Vector3 } => hit.at !== null)
      .sort((a, b) => a.at.distanceTo(ray.origin) - b.at.distanceTo(ray.origin))
    return hits[0]?.id ?? null
  }

  private clear() {
    for (const child of [...this.group.children]) {
      child.removeFromParent()
      child.traverse((part) => part instanceof THREE.Mesh && part.geometry.dispose())
    }
  }

  dispose() {
    this.clear()
    this.group.removeFromParent()
  }
}
