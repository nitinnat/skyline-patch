import * as THREE from 'three'
import { sfx } from '../audio'
import type { FarmOut } from '../api/types'
import { buildHero, type Hero } from '../world'
import { ACTION_SECONDS, type Action, type Pose } from '../world/heroAnim'
import type { Outfit } from '../world/types'
import { bridge } from './bridge'
import { centre } from './farmPlan'
import { shortestTurn } from './follow'
import {
  arrival,
  type Direction,
  directionTo,
  findPath,
  type Interaction,
  interactionAt,
  type Point,
  surfaceAt,
} from './grid'

const STEP_S = 0.2
const HERO_SCALE = 1.45
const FACING: Record<Direction, number> = { up: Math.PI, down: 0, left: -Math.PI / 2, right: Math.PI / 2 }

// The player on the farm: where he stands, the route he walks and the keys held, one tile per step.
export class HeroWalker {
  readonly body = Object.assign(new THREE.Group(), { name: 'hero' })
  tile: Point
  private route: Point[] = []
  private walking = false
  private held: Direction[] = []
  private readonly step = { from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1 }
  private facing = 0
  private pose: Pose = 'idle'
  private acting: { action: Action; left: number } | null = null
  // Where he steps to within his tile to tend a pot, until he walks on.
  private standing: THREE.Vector3 | null = null
  private hero: Hero | null = null
  private opened: Interaction | null = null
  private gone = false

  constructor(
    private farm: FarmOut,
    private blocked: Set<string>,
    private readonly onTile: (rested: boolean) => void,
  ) {
    this.tile = { x: farm.layout.spawn[0], y: farm.layout.spawn[1] }
  }

  load(look: { outfit: Outfit; beard: boolean }) {
    buildHero(look).then(
      (hero) => {
        if (this.gone) return
        hero.object.scale.setScalar(HERO_SCALE)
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

  // A new farm: the route still heads for the same tile, around whatever now stands in the way.
  setFarm(farm: FarmOut, blocked: Set<string>) {
    this.farm = farm
    this.blocked = blocked
    const end = this.route.at(-1)
    this.route = end ? (findPath(farm, blocked, this.tile, end) ?? []) : []
  }

  get moving() {
    return this.walking
  }

  get steering() {
    return this.held.length > 0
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

  act(action: Action, { at, face }: { at: { x: number; z: number }; face: number }) {
    this.facing = face
    this.standing = new THREE.Vector3(at.x, 0.02, at.z)
    this.acting = { action, left: ACTION_SECONDS[action] }
  }

  // A tap's route, or `undefined` to keep walking where he was going. `opened` is a panel the tap opened at once.
  walkTo(route: Point[] | undefined, opened: Interaction | null) {
    this.opened = opened
    if (route) this.route = route
  }

  stand(tile: Point) {
    this.tile = tile
    const { x, z } = centre(tile)
    this.body.position.set(x, 0.02, z)
    this.standing = null
    this.step.t = 1
    this.arrive()
  }

  tick(dt: number) {
    const held = this.held.at(-1)
    if (held) this.route = []
    if (this.walking) this.advance(dt)
    else {
      if (this.standing) this.body.position.lerp(this.standing, Math.min(1, dt * 8))
      if (held) this.facing = FACING[held]
      const next = this.onward().next
      if (next) {
        if (!this.opened) bridge.emit('interact', null)
        this.walk(next)
      }
    }
    if (this.acting) this.acting = this.acting.left > dt ? { ...this.acting, left: this.acting.left - dt } : null
    const pose = this.walking ? 'walk' : (this.acting?.action ?? 'idle')
    if (pose !== this.pose) this.hero?.play(pose)
    this.pose = pose
    this.body.rotation.y += shortestTurn(this.body.rotation.y, this.facing) * Math.min(1, dt * 14)
    this.hero?.update(dt)
  }

  private onward() {
    const step = arrival(this.farm, this.blocked, this.tile, this.held.at(-1), this.route)
    this.route.shift()
    return step
  }

  private walk(next: Point) {
    this.walking = true
    this.acting = null
    this.standing = null
    this.facing = FACING[directionTo(this.tile, next)]
    this.step.from.copy(this.body.position)
    const { x, z } = centre(next)
    this.step.to.set(x, 0.02, z)
    this.step.t = 0
    this.tile = next
    sfx.play('step', { surface: surfaceAt(this.farm, next) })
  }

  private advance(dt: number) {
    this.step.t = Math.min(1, this.step.t + dt / STEP_S)
    this.body.position.lerpVectors(this.step.from, this.step.to, this.step.t)
    if (this.step.t < 1) return
    this.arrive()
    const door = !this.walking && interactionAt(this.farm, this.tile)
    if (door && (door.kind === 'shop' || door.kind === 'shed')) sfx.play('door', { bell: door.kind === 'shop' })
  }

  private arrive() {
    this.walking = false
    const { next, interaction } = this.onward()
    if (next) {
      this.onTile(false)
      return this.walk(next)
    }
    this.onTile(true)
    if (interaction?.kind !== this.opened?.kind || !interaction) bridge.emit('interact', interaction)
    this.opened = null
  }

  dispose() {
    this.gone = true
  }
}
