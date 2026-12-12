import * as THREE from 'three'
import type { CareAction, IndoorPot, QuestKind } from '../api/types'
import type { Spot } from '../farm/beat'
import { bridge } from '../farm/bridge'
import { drawnFrom, potModel } from '../farm/farmLand'
import { disposeOwned, merged } from '../farm/farmModels'
import { markOf } from '../farm/farmPlan'
import type { Point } from '../farm/grid'
import type { HeroWalker } from '../farm/heroWalker'
import { act, actionFor, effectAt, type QuestVisit, stance, type VisitState } from '../farm/visits'
import { playReaction, playWaterSplash } from '../world'
import { reducedMotion } from '../world/motion'
import { onPlantModel } from '../world/plantModels'
import { only, type SeasonNow } from '../world/season'
import { freeFloor, type InteriorInteraction, type InteriorPlan, interiorPath, type Opening, type Room, roomAt, roomOf, type Side } from './plan'
import { block, faceOf, type Finishes, onFace, sizeOn } from './shell'

export type Mount = 'sill' | 'stand' | 'floor'

export interface PlacedPot {
  pot: IndoorPot
  at: Point
  mount: Mount
  position: { x: number; y: number; z: number }
  // The wall a pot on a windowsill sits back against.
  wall: Side | null
}

// The height each mount holds a pot's foot at, the sill's being the height shell.ts cuts its windows from, and how far a
// sill pot sits out from its wall.
export const RESTS: Record<Mount, number> = { sill: 1.1, stand: 0.5, floor: 0.05 }
export const SILL_REACH = 0.24
// The widest a pot may be and the tallest its plant may stand on each mount: a sill's shelf and the window over it, a
// stand's top, and a floor tile the gardener walks round.
export const FITS: Record<Mount, { across: number; tall: number }> = {
  sill: { across: 0.42, tall: 1.1 },
  stand: { across: 0.5, tall: 1.3 },
  floor: { across: 0.8, tall: 1.9 },
}
const STAND = 0x8d6643
// Houseplants keep their leaves whatever the season outside.
export const INDOORS: SeasonNow = { season: 'summer', progress: 0.5, mix: only('summer') }
const STEPS = [{ x: 0, y: -1 }, { x: -1, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }]
const key = ({ x, y }: Point) => `${x},${y}`

const windowsOf = (plan: InteriorPlan, room: Room) =>
  plan.openings.filter((opening) => opening.kind === 'window' && opening.room === room.key)

function windowCentre(room: Room, { side, at, width }: Opening) {
  const mid = at + width / 2
  if (side === 'north') return { x: room.x + mid, y: room.y }
  if (side === 'south') return { x: room.x + mid, y: room.y + room.h }
  if (side === 'west') return { x: room.x, y: room.y + mid }
  return { x: room.x + room.w, y: room.y + mid }
}

const onWall = (room: Room, { x, y }: Point) =>
  x === room.x || x === room.x + room.w - 1 || y === room.y || y === room.y + room.h - 1

// The window over a tile against its wall, if the camera sees that wall: the south walls are cut low in front of it.
function sillOver(plan: InteriorPlan, room: Room, { x, y }: Point) {
  return windowsOf(plan, room).find(({ side, at, width }) => {
    const along = side === 'north' || side === 'south' ? x - room.x + 0.5 : y - room.y + 0.5
    const against = { north: y === room.y, south: false, west: x === room.x, east: x === room.x + room.w - 1 }[side]
    return against && along >= at && along <= at + width
  })
}

function position(room: Room, at: Point, mount: Mount, wall: Side | null) {
  const spot = { x: at.x + 0.5, y: RESTS[mount], z: at.y + 0.5 }
  if (wall === 'north') spot.z = room.y + SILL_REACH
  if (wall === 'west') spot.x = room.x + SILL_REACH
  if (wall === 'east') spot.x = room.x + room.w - SILL_REACH
  return spot
}

// A pot and its plant shrunk to what its mount holds; a balcony's big pot comes indoors at a houseplant's size.
export function fitIndoors(model: THREE.Object3D, mount: Mount) {
  const vessel = model.getObjectByName('vessel')
  const pot = new THREE.Box3().setFromObject(vessel ?? model).getSize(new THREE.Vector3())
  const whole = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3())
  const { across, tall } = FITS[mount]
  model.scale.multiplyScalar(Math.min(1, across / Math.max(pot.x, pot.z), tall / whole.y))
  return model
}

// Indoor pots take the floor left once the fixtures and furniture in `taken` have theirs. In each room, in pot id order,
// they fill its windowsills, then the floor along its walls nearest a window, then the rest of the room. A large pot
// stands on the floor, never under a window. Pots past the room's free floor are not placed.
export function placeIndoorPots(plan: InteriorPlan, taken: Set<string>, pots: IndoorPot[]): PlacedPot[] {
  const free = freeFloor(plan, taken)
  const spots = new Map(
    plan.rooms.map((room) => {
      const windows = windowsOf(plan, room).map((opening) => windowCentre(room, opening))
      const light = ({ x, y }: Point) => Math.min(...windows.map((w) => Math.hypot(x + 0.5 - w.x, y + 0.5 - w.y)))
      const rank = (at: Point) => [sillOver(plan, room, at) ? 0 : 1, onWall(room, at) ? 0 : 1, light(at), at.y, at.x]
      const order = (a: Point, b: Point) => {
        const [p, q] = [rank(a), rank(b)]
        return p.reduce((found, value, i) => found || value - q[i], 0)
      }
      return [room.key, free.filter((at) => roomAt(plan, at) === room).sort(order)]
    }),
  )
  return [...pots]
    .sort((a, b) => a.id - b.id)
    .flatMap((pot) => {
      const room = roomOf(plan, pot.room)
      const open = spots.get(pot.room) ?? []
      const k = open.findIndex((at) => pot.size !== 'L' || !sillOver(plan, room, at))
      const [at] = k < 0 ? [] : open.splice(k, 1)
      if (!at) return []
      const sill = sillOver(plan, room, at)
      const mount: Mount = pot.size === 'L' ? 'floor' : sill ? 'sill' : 'stand'
      const wall = mount === 'sill' && sill ? sill.side : null
      return [{ pot, at, mount, position: position(room, at, mount, wall), wall }]
    })
}

// A three-legged timber stand that lifts a pot off the floor, or a deep shelf under a window for a pot on its sill.
function mountFor(group: THREE.Group, f: Finishes, plan: InteriorPlan, { mount, position: { x, z }, wall, at }: PlacedPot) {
  if (mount === 'stand') {
    const top = RESTS.stand
    block(group, f.matte, STAND, [0.44, 0.04, 0.44], [x, top - 0.02, z], 0.015)
    for (const turn of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3])
      block(group, f.matte, STAND, [0.04, top - 0.04, 0.04], [x + Math.sin(turn) * 0.15, (top - 0.04) / 2, z + Math.cos(turn) * 0.15], 0.012)
  }
  const room = roomAt(plan, at)
  if (!wall || !room) return
  const face = faceOf(room, wall)
  block(group, f.matte, STAND, sizeOn(face, 0.9, 0.05, 0.46), onFace(face, wall === 'north' ? x : z, RESTS.sill - 0.025, 0.23), 0.012)
}

export interface IndoorHost {
  plan: InteriorPlan
  finishes: Finishes
  scene: THREE.Object3D
  walker: () => HeroWalker<InteriorInteraction>
  // Where a point shows on screen, for the coins to fly from; null when out of view.
  screenAt: (at: THREE.Vector3) => Spot | null
}

// A building's houseplants: drawn on the floor its fixtures and furniture leave, and visited when an answer names one.
// The gardener walks beside the pot and tends it; a pot elsewhere, or reduced motion, lands at once.
export class IndoorPlants {
  group = new THREE.Group()
  blocked = new Set<string>()
  private placed: PlacedPot[] = []
  private drawn = ''
  private readonly models = new Map<number, THREE.Object3D>()
  private visits: QuestVisit[] = []
  private visiting: VisitState<QuestVisit> | null = null
  private pending = false
  private shown: { pots: IndoorPot[]; taken: Point[] } = { pots: [], taken: [] }
  // A plant model one of the pots waits on has settled, so the pots are drawn again on the next frame: once, however
  // many settled since the last.
  private modelsLoaded = false
  private readonly stopModels = onPlantModel((url) => {
    if (drawnFrom(this.placed, INDOORS, url)) this.modelsLoaded = true
  })

  constructor(private readonly host: IndoorHost) {}

  get pots() {
    return this.placed
  }

  // Redraws when the pots or the floor they may take have changed, and says whether it did.
  set(pots: IndoorPot[], taken: Point[]) {
    const rooms = new Set(this.host.plan.rooms.map(({ key }) => key))
    const own = pots.filter(({ room }) => rooms.has(room))
    const drawn = JSON.stringify([own, taken])
    if (drawn === this.drawn) return false
    this.drawn = drawn
    this.shown = { pots: own, taken }
    this.draw()
    return true
  }

  private draw() {
    const { pots: own, taken } = this.shown
    const parent = this.group.parent
    this.group.removeFromParent()
    disposeOwned(this.group)
    this.group = new THREE.Group()
    this.models.clear()
    const takenTiles = new Set(taken.map(key))
    this.placed = placeIndoorPots(this.host.plan, takenTiles, own)
    const mounts = new THREE.Group()
    for (const placed of this.placed) {
      const { pot, position } = placed
      const model = fitIndoors(potModel({ pot, x: position.x, z: position.z, bed: false, mark: markOf(pot) }, INDOORS), placed.mount)
      model.position.set(position.x, position.y, position.z)
      this.models.set(pot.id, model)
      this.group.add(model)
      mountFor(mounts, this.host.finishes, this.host.plan, placed)
    }
    if (mounts.children.length) this.group.add(merged(mounts))
    parent?.add(this.group)
    this.blocked = new Set([...takenTiles, ...this.placed.map(({ at }) => key(at))])
  }

  visit(potId: number, kind: QuestKind, care: CareAction) {
    if (!this.models.has(potId) || reducedMotion()) return this.land({ potId, kind, care })
    this.visits.push({ potId, kind, care })
    if (!this.visiting) this.next()
  }

  private next(): void {
    const visit = this.visits.shift()
    this.visiting = visit ? { visit, phase: 'walking' } : null
    this.announce()
    if (!visit) return
    const walker = this.host.walker()
    const route = walker.steering ? null : this.routeTo(visit.potId)
    if (!route) {
      this.land(visit)
      return this.next()
    }
    walker.walkTo(route, null)
    if (!route.length && !walker.moving) this.reach()
  }

  private beside(potId: number) {
    const placed = this.placed.find(({ pot }) => pot.id === potId)
    return placed ? STEPS.map(({ x, y }) => ({ x: placed.at.x + x, y: placed.at.y + y })) : []
  }

  private routeTo(potId: number) {
    const { tile } = this.host.walker()
    const routes = this.beside(potId).flatMap((to) => {
      const path = to.x === tile.x && to.y === tile.y ? [] : interiorPath(this.host.plan, this.blocked, tile, to)
      return path ? [path] : []
    })
    return routes.sort((a, b) => a.length - b.length).at(0) ?? null
  }

  // He has come to rest: beside the pot he was sent to he tends it, anywhere else it lands without him.
  reach() {
    if (this.visiting?.phase !== 'walking') return
    const { visit } = this.visiting
    const walker = this.host.walker()
    const { tile } = walker
    const placed = this.placed.find(({ pot }) => pot.id === visit.potId)
    if (!placed || !this.beside(visit.potId).some(({ x, y }) => x === tile.x && y === tile.y)) {
      this.land(visit)
      return this.next()
    }
    const pot = { tile_x: placed.at.x, tile_y: placed.at.y, w: 1, h: 1 }
    walker.act(actionFor(visit.kind), stance(tile, pot, (at) => !this.blocked.has(key(at))))
    this.visiting = { visit, phase: 'acting', elapsed: 0 }
  }

  tick(dt: number) {
    if (this.modelsLoaded) {
      this.modelsLoaded = false
      this.draw()
    }
    if (this.visiting?.phase !== 'acting') return
    const { visit } = this.visiting
    const { state, land } = act(this.visiting, dt)
    this.visiting = state
    if (land) this.land(visit)
    if (!state) this.next()
  }

  // The answer lands: water splashes into the pot, the plant reacts, and the coins fly from where it shows.
  private land({ potId, kind, care }: QuestVisit) {
    const model = this.models.get(potId)
    bridge.emit('visit-landed', { potId, at: model ? this.host.screenAt(model.position) : null })
    if (!model) return
    if (kind === 'water') playWaterSplash(this.host.scene, model.position.clone().setY(model.position.y + 0.3))
    playReaction(() => this.models.get(potId), care)
  }

  // The owner raised the sheet over a visit, or left: every answered effect lands now instead of playing out unseen.
  resolve() {
    const { visiting } = this
    if (!visiting) return
    const landed = visiting.phase === 'acting' && visiting.elapsed >= effectAt(visiting.visit.kind)
    const unlanded = landed ? this.visits : [visiting.visit, ...this.visits]
    this.visits = []
    this.visiting = null
    this.host.walker().stop()
    unlanded.forEach((visit) => this.land(visit))
    this.announce()
  }

  dispose() {
    this.resolve()
    this.stopModels()
  }

  private announce() {
    const pending = this.visiting !== null
    if (pending === this.pending) return
    this.pending = pending
    bridge.emit('visits-pending', pending)
  }
}
