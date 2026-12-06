import * as THREE from 'three'
import { sfx } from '../audio'
import type { Piece } from '../api/types'
import { bridge, type FurnishMode } from '../farm/bridge'
import type { Point } from '../farm/grid'
import { PlaceGhost } from '../farm/placeGhost'
import { furnitureBlocks, type Grid, isHung, nearestSpot, type Placed, type Spot, spotsFor } from './furniture'
import { poseOf } from './furnishing'
import { pieceModel } from './furnitureModels'
import { type InteriorPlan, key } from './plan'
import type { Glows } from './registry'
import type { Finishes } from './shell'

// What a placement needs to know about the room as it is now.
export interface Room {
  pieceOf: (id: number) => Piece | undefined
  placed: Placed[]
  grid: Grid
  fixed: Point[]
  hero: Point
}

// How far from a tap the nearest free spot may be and still take it: a tap on a wall meets the floor beyond it.
const REACH = { floor: 1.5, rug: 1.5, wall: 3, window: 3 }

const sameSpot = (a: Spot, b: Spot) => a.x === b.x && a.y === b.y && a.turns === b.turns

// The piece being placed inside, shown as the farm's ghost over the spot it would take: it hovers over free floor or
// snaps to free wall and windows, held lower while the spot saves, and lands once the room shows it saved there. A
// picture's ghost turns to face out from whichever wall it hovers at. Its parts are the shared piece geometry on the
// room's own finishes, so nothing is freed when it goes.
export class FurnishPlacer {
  readonly group = new THREE.Group()
  private mode: FurnishMode | null = null
  private ghost: { ghost: PlaceGhost; holder: THREE.Group; inner: THREE.Group; piece: Piece; spot: Spot; span: number } | null = null
  private spots: Spot[] = []

  constructor(
    private readonly plan: InteriorPlan,
    private readonly finishes: Finishes,
    private readonly glows: Glows,
    private readonly calm: () => boolean,
  ) {}

  // The piece whose ghost stands in for it, so the room leaves it out.
  get hidden() {
    return this.ghost?.ghost.id ?? null
  }

  get placing() {
    return this.mode !== null
  }

  set(mode: FurnishMode | null, room: Room) {
    const before = this.mode
    this.mode = mode
    if (mode && this.ghost?.ghost.id !== mode.id) this.summon(mode, room)
    const ghosting = this.ghost
    if (!ghosting) return
    const { ghost } = ghosting
    if (!mode) {
      if (ghost.aiming) ghost.send({ type: 'leave' })
      return
    }
    if (mode.at) {
      this.aim(mode.at)
      ghost.send({ type: 'hold', at: mode.at })
      return
    }
    ghost.send({ type: 'release' })
    if (before?.turns !== mode.turns) this.respot(room)
  }

  // The room changed: a piece bought a moment ago can now be summoned, a held spot lands once the room shows the piece
// saved there, and the ghost leaves if it was refused.
  refresh(room: Room) {
    if (this.mode && !this.ghost) this.summon(this.mode, room)
    const ghosting = this.ghost
    if (!ghosting) return
    const held = ghosting.ghost.held
    if (held) {
      const saved = room.placed.find(({ id }) => id === ghosting.ghost.id)
      if (saved && sameSpot(saved.at, ghosting.spot)) ghosting.ghost.send({ type: 'land' })
      else if (!this.mode) ghosting.ghost.send({ type: 'leave' })
      return
    }
    if (ghosting.ghost.aiming) this.respot(room)
  }

  hover(at: { x: number; y: number }) {
    const ghosting = this.ghost
    if (!ghosting?.ghost.aiming) return
    const spot = nearestSpot(ghosting.piece, this.spots, at)
    if (spot && !sameSpot(spot, ghosting.spot)) this.aim(spot)
  }

  // The spot a tap asks for, if a free one is near it.
  tap(at: { x: number; y: number }) {
    const ghosting = this.ghost
    if (!ghosting?.ghost.aiming) return null
    const spot = nearestSpot(ghosting.piece, this.spots, at)
    if (!spot) return null
    const { x, z } = poseOf(this.plan, ghosting.piece, spot)
    if (Math.hypot(x - at.x, z - at.y) > REACH[ghosting.piece.spot]) return null
    this.aim(spot)
    return spot
  }

  tick(dt: number) {
    const beat = this.ghost?.ghost.tick(dt)
    if (beat === 'impact') sfx.play('place')
    if (beat !== 'done') return false
    this.drop()
    return true
  }

  private others(room: Room) {
    return room.placed.filter(({ id }) => id !== this.mode?.id)
  }

  private respot(room: Room) {
    const ghosting = this.ghost
    if (!ghosting) return
    const others = this.others(room)
    const blocked = new Set([...room.fixed, ...furnitureBlocks(others)].map(key))
    this.spots = spotsFor(this.plan, room.grid, ghosting.piece, this.mode?.turns ?? 0, others, blocked, room.hero)
    const keep = this.spots.find((spot) => spot.x === ghosting.spot.x && spot.y === ghosting.spot.y)
    const spot = keep ?? nearestSpot(ghosting.piece, this.spots, { x: room.hero.x + 0.5, y: room.hero.y + 0.5 })
    if (spot) this.aim(spot)
    else bridge.emit('furnish-aim', null)
  }

  private summon(mode: FurnishMode, room: Room) {
    this.drop()
    const furniture = room.placed.find(({ id }) => id === mode.id)
    const piece = room.pieceOf(mode.id)
    if (!piece) return
    const inner = pieceModel(piece.key, this.finishes, this.glows)
    const holder = new THREE.Group()
    holder.add(inner)
    const start = furniture?.at ?? { x: room.hero.x, y: room.hero.y, turns: mode.turns }
    const size = isHung(piece) ? { key: piece.key, w: 1, h: 1 } : piece
    const ghost = new PlaceGhost(mode.id, size, holder, start, this.calm(), {
      turns: isHung(piece) ? 0 : mode.turns,
      from: furniture ? 0 : undefined,
    })
    this.ghost = { ghost, holder, inner, piece, spot: start, span: 1 }
    this.group.add(holder)
    this.respot(room)
  }

  private aim(spot: Spot) {
    const ghosting = this.ghost
    if (!ghosting) return
    const { ghost, piece } = ghosting
    const pose = poseOf(this.plan, piece, spot)
    if (pose.span !== ghosting.span) {
      ghosting.holder.remove(ghosting.inner)
      ghosting.inner = pieceModel(piece.key, this.finishes, this.glows, pose.span)
      ghosting.holder.add(ghosting.inner)
      ghosting.span = pose.span
    }
    const { inner } = ghosting
    if (isHung(piece)) inner.position.set(pose.x - spot.x - 0.5, 0, pose.z - spot.y - 0.5)
    else {
      inner.position.set(0, 0, 0)
      ghost.turn(spot.turns)
    }
    inner.rotation.y = pose.yaw
    ghost.aim(spot)
    ghosting.spot = spot
    bridge.emit('furnish-aim', spot)
  }

  private drop() {
    const ghosting = this.ghost
    if (!ghosting) return
    ghosting.ghost.model.removeFromParent()
    this.ghost = null
  }

  dispose() {
    this.drop()
    this.group.removeFromParent()
  }
}
