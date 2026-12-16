import * as THREE from 'three'
import { sfx } from '../audio'
import { buildHero, type Hero } from '../world'
import { ACTION_SECONDS, type Action, type Pose } from '../world/heroAnim'
import type { Outfit } from '../world/types'
import type { FarmOut } from '../api/types'
import { bridge } from './bridge'
import { centre } from './farmPlan'
import { shortestTurn } from './follow'
import { arrival, type Direction, DIRECTIONS, directionTo, findPath, type Interaction, interactionAt, type Point, surfaceAt } from './grid'
import { outline, shadowChild, VIEW_ERROR } from './slim'

// Seconds a step takes: a stroll by keys and on quest visits, a hurry to whatever a tap opened, and the briskest a long
// round leg is ever walked, so it never reads as a scurry.
export const STEP_S = { stroll: 0.2, hurry: 0.12, brisk: 0.08 }
// A door he can reach in this long he hurries to; a farther one he sets off for while the fade takes him in.
const DOOR_WALK_S = 2
export const fadesIn = (route: Point[]) => route.length * STEP_S.hurry > DOOR_WALK_S
// A morning round's leg longer than this at a stroll he hurries, and one too long even for a hurry he walks faster still,
// up to a brisk step, so the next pot is never a long wait away.
const ROUND_LEG_S = 3
export const legStep = (route: Point[]) =>
  route.length * STEP_S.stroll > ROUND_LEG_S
    ? Math.max(STEP_S.brisk, Math.min(STEP_S.hurry, ROUND_LEG_S / route.length))
    : STEP_S.stroll
export const HERO_SCALE = 1.45
export const FACING: Record<Direction, number> = { up: Math.PI, down: 0, left: -Math.PI / 2, right: Math.PI / 2 }

// He casts his shadow from each part's outline, riding the part through every pose: within the view's error of the
// part itself, so the shadow keeps its shape at the closest zoom, from a fraction of the triangles.
const outlines = new Map<string, THREE.BufferGeometry>()
function castOutlines(hero: THREE.Object3D) {
  hero.updateMatrixWorld()
  const casters: THREE.Mesh[] = []
  hero.traverse((part) => part instanceof THREE.Mesh && part.castShadow && casters.push(part))
  const size = new THREE.Vector3()
  for (const mesh of casters) {
    const error = VIEW_ERROR / Math.max(...mesh.getWorldScale(size).toArray())
    const key = `${mesh.geometry.uuid} ${error}`
    let shape = outlines.get(key)
    if (!shape) outlines.set(key, (shape = outline(mesh.geometry, error)))
    shadowChild(mesh, shape)
  }
}

// The tiles he walks: the farm's, or a building's floor inside.
export interface Ground<I> {
  path(from: Point, to: Point): Point[] | null
  arrival(at: Point, held: Direction | undefined, route: Point[]): { next: Point | null; interaction: I | null }
  surface(at: Point): 'grass' | 'path'
  spot(at: Point): { x: number; z: number }
  door(at: Point): { bell: boolean } | null
}

export function farmGround(farm: FarmOut, blocked: Set<string>): Ground<Interaction> {
  return {
    path: (from, to) => findPath(farm, blocked, from, to),
    arrival: (at, held, route) => arrival(farm, blocked, at, held, route),
    surface: (at) => surfaceAt(farm, at),
    spot: centre,
    door(at) {
      const door = interactionAt(farm, at)
      return door && door.kind !== 'land' && door.kind !== 'plant' ? { bell: door.kind === 'shop' } : null
    },
  }
}

// The player: where he stands, the route he walks and the keys held, one tile per step. `announce` hears what he comes
// to rest at, or null as he walks off.
export class HeroWalker<I extends { kind: string } = Interaction> {
  readonly body = Object.assign(new THREE.Group(), { name: 'hero' })
  tile: Point
  private route: Point[] = []
  private walking = false
  private stepS = STEP_S.stroll
  private held: Direction[] = []
  private readonly step = { from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1 }
  private facing = 0
  private pose: Pose = 'idle'
  private acting: { action: Action; left: number } | null = null
  // Where he steps to within his tile to tend a pot or sit on a bench, until he walks on.
  private standing: THREE.Vector3 | null = null
  private seated: 'sit' | 'sitGround' | null = null
  private hero: Hero | null = null
  private opened: I | null = null
  private gone = false

  constructor(
    private ground: Ground<I>,
    start: Point,
    private readonly onTile: (rested: boolean) => void,
    private readonly announce: (interaction: I | null) => void,
  ) {
    this.tile = start
  }

  load(look: { outfit: Outfit; beard: boolean }) {
    buildHero(look).then(
      (hero) => {
        if (this.gone) return
        hero.object.scale.setScalar(HERO_SCALE)
        castOutlines(hero.object)
        hero.play(this.pose)
        this.body.add(hero.object)
        this.hero = hero
      },
      (error: unknown) => {
        console.error('[farm] the character could not load', error)
        if (!this.gone) bridge.emit('hero-failed', null)
      },
    )
  }

  get loaded() {
    return this.hero !== null
  }

  // New ground: the route still heads for the same tile, around whatever now stands in the way.
  setGround(ground: Ground<I>) {
    this.ground = ground
    const end = this.route.at(-1)
    this.route = end ? (ground.path(this.tile, end) ?? []) : []
  }

  get moving() {
    return this.walking
  }

  get steering() {
    return this.held.length > 0
  }

  // The way he faces, to the nearest quarter turn.
  get heading() {
    const off = (direction: Direction) => Math.abs(shortestTurn(this.facing, FACING[direction]))
    return DIRECTIONS.reduce((best, direction) => (off(direction) < off(best) ? direction : best))
  }

  get destination() {
    return this.route.at(-1)
  }

  press(key: Direction) {
    this.held = [...this.held.filter((held) => held !== key), key]
  }

  release(key?: Direction) {
    this.held = key ? this.held.filter((held) => held !== key) : []
  }

  stop() {
    this.route = []
    this.held = []
    this.acting = null
  }

  act(action: Action | null, { at, face }: { at: { x: number; z: number }; face: number }) {
    this.facing = face
    this.standing = new THREE.Vector3(at.x, 0.02, at.z)
    this.acting = action && { action, left: ACTION_SECONDS[action] }
    this.seated = null
  }

  // Settles him onto a seat at `at`, or on the grass there, facing `face`, until he walks off.
  sit({ at, face }: { at: { x: number; z: number }; face: number }, onGrass = false) {
    this.act(null, { at, face })
    this.seated = onGrass ? 'sitGround' : 'sit'
  }

  // Turns him where he sits or stands, to face a point.
  faceTowards(x: number, z: number) {
    const { position } = this.body
    this.facing = Math.atan2(x - position.x, z - position.z)
  }

  // A tap's route, or `undefined` to keep walking where he was going. `opened` is a panel the tap opened at once.
  walkTo(route: Point[] | undefined, opened: I | null, stepS = STEP_S.stroll) {
    this.opened = opened
    if (!route) return
    this.route = route
    this.stepS = stepS
  }

  // Turns him where he stands, to face what is beside him.
  turn(direction: Direction) {
    this.facing = FACING[direction]
  }

  // Puts him on a tile at once, facing `face`, without announcing what is there.
  stand(tile: Point, face = this.facing) {
    this.tile = tile
    const { x, z } = this.ground.spot(tile)
    this.body.position.set(x, 0.02, z)
    this.body.rotation.y = face
    this.facing = face
    this.standing = null
    this.seated = null
    this.step.t = 1
    this.walking = false
    this.route = []
    this.onTile(true)
  }

  tick(dt: number) {
    const held = this.held.at(-1)
    if (held) {
      this.route = []
      this.stepS = STEP_S.stroll
    }
    if (this.walking) this.advance(dt)
    else {
      if (this.standing) this.body.position.lerp(this.standing, Math.min(1, dt * 8))
      if (held) this.facing = FACING[held]
      const next = this.onward().next
      if (next) {
        if (!this.opened) this.announce(null)
        this.walk(next)
      }
    }
    if (this.acting) this.acting = this.acting.left > dt ? { ...this.acting, left: this.acting.left - dt } : null
    const pose = this.walking ? 'walk' : (this.acting?.action ?? this.seated ?? 'idle')
    if (pose !== this.pose) this.hero?.play(pose)
    this.pose = pose
    this.body.rotation.y += shortestTurn(this.body.rotation.y, this.facing) * Math.min(1, dt * 14)
    this.hero?.update(dt, 1 / this.stepS)
  }

  private onward() {
    const step = this.ground.arrival(this.tile, this.held.at(-1), this.route)
    this.route.shift()
    return step
  }

  private walk(next: Point) {
    this.walking = true
    this.acting = null
    this.standing = null
    this.seated = null
    this.facing = FACING[directionTo(this.tile, next)]
    this.step.from.copy(this.body.position)
    const { x, z } = this.ground.spot(next)
    this.step.to.set(x, 0.02, z)
    this.step.t = 0
    this.tile = next
    sfx.play('step', { surface: this.ground.surface(next) })
  }

  private advance(dt: number) {
    this.step.t = Math.min(1, this.step.t + dt / this.stepS)
    this.body.position.lerpVectors(this.step.from, this.step.to, this.step.t)
    if (this.step.t < 1) return
    this.arrive()
    const door = !this.walking && this.ground.door(this.tile)
    if (door) sfx.play('door', door)
  }

  private arrive() {
    this.walking = false
    const { next, interaction } = this.onward()
    if (next) {
      this.onTile(false)
      return this.walk(next)
    }
    this.onTile(true)
    if (interaction?.kind !== this.opened?.kind || !interaction) this.announce(interaction)
    this.opened = null
  }

  dispose() {
    this.gone = true
    if (this.hero) this.body.remove(this.hero.object)
  }
}
