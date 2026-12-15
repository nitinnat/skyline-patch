import * as THREE from 'three'
import { sfx } from '../audio'
import type { Piece } from '../api/types'
import { bridge, type FurnishMode } from '../farm/bridge'
import { AimMark, frameGeometry } from '../farm/farmOverlay'
import type { Point } from '../farm/grid'
import { PlaceGhost } from '../farm/placeGhost'
import { startSpot } from '../farm/placement'
import { turned } from '../farm/turns'
import { fits, furnitureBlocks, type Grid, isHung, nearestSpot, type Placed, type Spot, spotsFor, tilesUnder } from './furniture'
import { MARK_Y, poseOf } from './furnishing'
import { pieceModel } from './furnitureModels'
import { type InteriorPlan, key, roomAt } from './plan'
import type { Glows } from './registry'
import type { Finishes } from './shell'

// What a placement needs to know about the room as it is now, the floor at the middle of the view, near which a new
// piece's preview first appears, and whether a point on the floor is in the part of the view nothing covers.
export interface Room {
  pieceOf: (id: number) => Piece | undefined
  placed: Placed[]
  grid: Grid
  fixed: Point[]
  hero: Point
  middle: { x: number; y: number }
  inView: (at: { x: number; y: number }) => boolean
}

const sameSpot = (a: Spot, b: Spot) => a.x === b.x && a.y === b.y && a.turns === b.turns

// Every spot a piece could stand at if nothing else were in the room: floor its footprint covers, or any wall or
// window slot. The preview may go to any of them, outlined green where it fits and red where it does not.
function candidates(grid: Grid, piece: Piece, turns: number): Spot[] {
  if (isHung(piece)) return piece.spot === 'wall' ? grid.walls : grid.windows
  return [...grid.floor]
    .map((tile) => {
      const [x, y] = tile.split(',').map(Number)
      return { x, y, turns }
    })
    .filter((at) => fits(grid, piece, at, []))
}

// The floor a spot takes: a piece's tiles, or for a picture or curtains the tile in front of the wall.
const tilesOf = (piece: Piece, at: Spot) => (isHung(piece) ? [{ x: at.x, y: at.y }] : tilesUnder(piece, at))

const boxOf = (piece: Piece, at: Spot) =>
  isHung(piece) ? { x: at.x, y: at.y, w: 1, h: 1 } : { x: at.x, y: at.y, ...turned(piece, at.turns) }

interface Ghosting {
  ghost: PlaceGhost
  holder: THREE.Group
  inner: THREE.Group
  piece: Piece
  spot: Spot
  span: number
}

// The piece being placed or dragged inside, shown as the farm's ghost on the spot it would take. A tap, or a drag that
// starts on it, moves it to the nearest spot it could stand at, outlined green where it fits and red where it does not,
// with every free spot softly marked; it holds still while its spot saves, and lands once the room shows it saved
// there. A piece dragged in Arrange is `carried` from where it stood, and goes back there if it is let go where it
// cannot stay or its save is refused. Its parts are the shared piece geometry on the room's own finishes; only the
// marks are its own to free.
export class FurnishPlacer {
  readonly group = new THREE.Group()
  private mode: FurnishMode | null = null
  private ghost: Ghosting | null = null
  private carried: { start: Spot; returning: boolean } | null = null
  private spots: Spot[] = []
  private reach: Spot[] = []
  private readonly frame = frameGeometry(0.06)
  private readonly freeMaterial = new THREE.MeshBasicMaterial({ color: 0xfff4d6, transparent: true, opacity: 0.35, depthWrite: false })
  private free: THREE.InstancedMesh
  private readonly outline = new AimMark(MARK_Y + 0.004)

  constructor(
    private readonly plan: InteriorPlan,
    private readonly finishes: Finishes,
    private readonly glows: Glows,
    private readonly calm: () => boolean,
  ) {
    this.free = new THREE.InstancedMesh(this.frame, this.freeMaterial, 0)
    this.group.add(this.free, this.outline.group)
  }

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
    if (mode && this.ghost?.ghost.id !== mode.id) this.summon(mode.id, room)
    const ghosting = this.ghost
    if (!ghosting) return
    const { ghost } = ghosting
    if (!mode) {
      if (ghost.aiming && !this.carried) ghost.send({ type: 'leave' })
      return this.mark()
    }
    this.carried = null
    if (mode.at) {
      this.aim(mode.at)
      ghost.send({ type: 'hold', at: mode.at })
      return this.mark()
    }
    ghost.send({ type: 'release' })
    if (before?.turns !== mode.turns || !this.spots.length) this.respot(room)
  }

  // The room changed: a piece bought a moment ago can now be summoned, a held spot lands once the room shows the piece
  // saved there, and the ghost leaves if it was refused.
  refresh(room: Room) {
    if (this.mode && !this.ghost) this.summon(this.mode.id, room)
    const ghosting = this.ghost
    if (!ghosting) return
    const held = ghosting.ghost.held
    if (held && !this.carried?.returning) {
      const saved = room.placed.find(({ id }) => id === ghosting.ghost.id)
      if (saved && sameSpot(saved.at, ghosting.spot)) ghosting.ghost.send({ type: 'land' })
      else if (!this.mode && !this.carried) ghosting.ghost.send({ type: 'leave' })
      return
    }
    if (ghosting.ghost.aiming) this.respot(room)
  }

  // Whether a press at this floor point is on the preview, or for a small piece a tile round it, so a drag from it
  // carries it.
  under(at: { x: number; y: number }) {
    const ghosting = this.ghost
    if (!ghosting?.ghost.aiming) return false
    const { x, y, w, h } = boxOf(ghosting.piece, ghosting.spot)
    const reach = w * h === 1 ? 1 : 0
    return at.x >= x - reach && at.x < x + w + reach && at.y >= y - reach && at.y < y + h + reach
  }

  // A tap or a finger dragging the preview moves it to the spot nearest it.
  follow(at: { x: number; y: number }) {
    const ghosting = this.ghost
    if (!ghosting?.ghost.aiming) return
    const spot = nearestSpot(ghosting.piece, this.reach, at)
    if (spot && !sameSpot(spot, ghosting.spot)) this.aim(spot)
  }

  // Takes hold of a placed piece to drag it while arranging.
  grab(id: number, room: Room) {
    const placed = room.placed.find((piece) => piece.id === id)
    if (this.mode || this.ghost || !placed) return false
    this.carried = { start: placed.at, returning: false }
    this.summon(id, room)
    return this.ghost !== null
  }

  // Lets go of a dragged piece: put down on a free spot it asks the page to save it there; anywhere else, or taken
  // away from the finger, it goes back.
  drop(commit: boolean) {
    const carried = this.carried
    const ghosting = this.ghost
    if (!carried || !ghosting || carried.returning) return
    const { spot, ghost } = ghosting
    const moved = commit && this.spots.some((free) => sameSpot(free, spot)) && !sameSpot(spot, carried.start)
    if (!moved) return this.goBack(carried.start)
    ghost.send({ type: 'hold', at: spot })
    bridge.emit('furnish-drop', { id: ghost.id, at: spot })
    this.mark()
  }

  // The page's answer to a dropped piece's save: one refused goes back to where the room has it.
  refused(id: number, room: Room) {
    const saved = room.placed.find((piece) => piece.id === id)
    if (this.ghost?.ghost.id === id && this.ghost.ghost.held && saved) this.goBack(saved.at)
  }

  private goBack(start: Spot) {
    this.carried = { start, returning: true }
    this.aim(start)
    this.ghost?.ghost.send({ type: 'hold', at: start })
    this.mark()
  }

  tick(dt: number) {
    const ghosting = this.ghost
    if (this.carried?.returning && ghosting?.ghost.held && ghosting.ghost.over) ghosting.ghost.send({ type: 'land' })
    const beat = ghosting?.ghost.tick(dt)
    if (beat === 'impact') sfx.play('place')
    if (beat !== 'done') return false
    this.dismiss()
    return true
  }

  private respot(room: Room) {
    const ghosting = this.ghost
    if (!ghosting) return
    const { piece } = ghosting
    const id = ghosting.ghost.id
    const others = room.placed.filter((placed) => placed.id !== id)
    const turns = this.mode?.turns ?? ghosting.spot.turns
    const blocked = new Set([...room.fixed, ...furnitureBlocks(others)].map(key))
    this.spots = spotsFor(this.plan, room.grid, piece, turns, others, blocked, room.hero)
    this.reach = candidates(room.grid, piece, turns)
    const turnedHere = isHung(piece) ? ghosting.spot : { ...ghosting.spot, turns }
    const spot = this.reach.find((at) => sameSpot(at, turnedHere)) ?? nearestSpot(piece, this.reach, turnedHere)
    if (spot) this.aim(spot)
    else bridge.emit('furnish-aim', null)
  }

  private summon(id: number, room: Room) {
    this.dismiss()
    const piece = room.pieceOf(id)
    if (!piece) return
    const furniture = room.placed.find((placed) => placed.id === id)
    const turns = this.mode?.turns ?? furniture?.at.turns ?? 0
    const others = room.placed.filter((placed) => placed.id !== id)
    const blocked = new Set([...room.fixed, ...furnitureBlocks(others)].map(key))
    const free = spotsFor(this.plan, room.grid, piece, turns, others, blocked, room.hero)
    const middle = roomAt(this.plan, { x: Math.floor(room.middle.x), y: Math.floor(room.middle.y) })
    const seen = (at: Spot) => {
      const { x, y, w, h } = boxOf(piece, at)
      return [x, x + w].every((u) => [y, y + h].every((v) => room.inView({ x: u, y: v })))
    }
    const near = (at: Spot) => seen(at) && roomAt(this.plan, tilesOf(piece, at)[0]) === middle
    const choice = [free.filter(near), free.filter(seen), free].find((spots) => spots.length) ?? []
    const start =
      furniture?.at ??
      startSpot(choice, (at) => tilesOf(piece, at), room.middle, room.hero) ??
      nearestSpot(piece, candidates(room.grid, piece, turns), room.middle)
    if (!start) return void bridge.emit('furnish-aim', null)
    const inner = pieceModel(piece.key, this.finishes, this.glows)
    const holder = new THREE.Group()
    holder.add(inner)
    const size = isHung(piece) ? { key: piece.key, w: 1, h: 1 } : piece
    const ghost = new PlaceGhost(id, size, holder, start, this.calm(), {
      turns: isHung(piece) ? 0 : start.turns,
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
    const fitting = this.spots.some((free) => sameSpot(free, spot))
    if (!this.carried) bridge.emit('furnish-aim', { at: spot, fits: fitting })
    this.mark()
  }

  // The free spots, and the outline of the spot the preview is over, while it can still move.
  private mark() {
    const ghosting = this.ghost
    const aiming = Boolean(ghosting?.ghost.aiming) && !this.carried?.returning
    const tiles = aiming && ghosting ? [...new Map(this.spots.flatMap((at) => tilesOf(ghosting.piece, at)).map((t) => [key(t), t])).values()] : []
    if (tiles.length > this.free.instanceMatrix.count) {
      this.free.removeFromParent()
      this.free.dispose()
      this.free = new THREE.InstancedMesh(this.frame, this.freeMaterial, tiles.length)
      this.group.add(this.free)
    }
    const matrix = new THREE.Matrix4()
    tiles.forEach(({ x, y }, i) => this.free.setMatrixAt(i, matrix.makeTranslation(x + 0.5, MARK_Y, y + 0.5)))
    this.free.count = tiles.length
    this.free.instanceMatrix.needsUpdate = true
    this.free.computeBoundingSphere()
    this.outline.set(
      aiming && ghosting ? boxOf(ghosting.piece, ghosting.spot) : null,
      ghosting !== null && this.spots.some((free) => sameSpot(free, ghosting.spot)),
    )
  }

  private dismiss() {
    const ghosting = this.ghost
    if (!ghosting) return
    ghosting.ghost.model.removeFromParent()
    this.ghost = null
    this.carried = null
    this.mark()
  }

  dispose() {
    this.dismiss()
    this.group.removeFromParent()
    this.free.dispose()
    this.frame.dispose()
    this.freeMaterial.dispose()
    this.outline.dispose()
  }
}
