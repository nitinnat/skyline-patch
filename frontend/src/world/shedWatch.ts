import type * as THREE from 'three'
import type { Animals } from '../api/types'
import type { Post } from './cat'
import type { Spot } from './flock'
import { play, reducedMotion } from './motion'
import { hash, type Rand, rng } from './plants/kit'
import { visitorAsset } from './visitorModels'

export type Mice = Animals['mice']

// Hours since the sun last rose and last set.
export interface SunClock {
  sinceRise: number
  sinceSet: number
}

export interface Wall {
  from: Spot
  to: Spot
}

// Hours of daylight the cat sits out by the shed door after a night it caught the mouse there.
const PROUD = 1
const SIZE = 0.28
// How fast the mouse runs along the wall, in tiles a second, how far it goes in one dash, and how long it stops between
// dashes, in seconds.
const RUN = 0.9
const DASH = { min: 0.3, max: 1.1 }
const STOP = { min: 0.6, max: 2.8 }
// It keeps out of sight while the gardener is this near, in tiles.
const SHY = 1.2

// The first hour of daylight after a night a cat caught the mouse at the shed.
export const proudMorning = (mice: Mice, { sinceRise, sinceSet }: SunClock) =>
  sinceRise < sinceSet && sinceRise < PROUD && (mice.nights[0]?.caught ?? false)

// From sunset to sunrise on a night a mouse comes: an evening is tonight's, and the small hours are the night just past.
export const mouseOut = (mice: Mice, { sinceRise, sinceSet }: SunClock, now: Date) =>
  sinceSet < sinceRise && (now.getHours() >= 12 ? mice.tonight : (mice.nights[0]?.mouse ?? false))

// Along the shed's side wall, back to front, just clear of the eave so it can be seen from above, and the cat's place
// beside its door, facing out.
export function shedSpots({ x, z, w, d, door }: { x: number; z: number; w: number; d: number; door: number }) {
  const front = z + (d - 0.6) / 2
  const side = x - (w - 0.5) / 2 - 0.4
  return {
    wall: { from: { x: side, y: 0, z: z - (d - 0.6) / 2 + 0.2 }, to: { x: side, y: 0, z: front + 0.05 } },
    post: { at: { x: x + door + 0.8, y: 0, z: front + 0.35 }, face: 0 },
  }
}

// One field mouse slipping along a wall in short dashes, stopping to sniff, turning back at either end. Pure and
// stepped by the caller.
export function createMouse({ from, to }: Wall, rand: Rand) {
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  const start = rand() * length
  const mouse = { along: start, goal: start, way: 1, wait: STOP.min, time: 0, stride: 0, x: 0, z: 0, heading: 0 }
  const place = () => {
    const t = mouse.along / length
    mouse.x = from.x + (to.x - from.x) * t
    mouse.z = from.z + (to.z - from.z) * t
    mouse.heading = Math.atan2(to.x - from.x, to.z - from.z) + (mouse.way > 0 ? 0 : Math.PI)
  }
  place()
  return {
    mouse,
    step(dt: number) {
      mouse.time += dt
      if (mouse.goal === mouse.along) {
        mouse.wait -= dt
        if (mouse.wait > 0) return
        const dash = DASH.min + rand() * (DASH.max - DASH.min)
        if (rand() < 0.25 || mouse.along + mouse.way * dash < 0 || mouse.along + mouse.way * dash > length) mouse.way = -mouse.way
        mouse.goal = Math.min(length, Math.max(0, mouse.along + mouse.way * dash))
        mouse.wait = STOP.min + rand() * (STOP.max - STOP.min)
      }
      const move = Math.min(Math.abs(mouse.goal - mouse.along), RUN * dt)
      mouse.along += Math.sign(mouse.goal - mouse.along) * move
      if (Math.abs(mouse.goal - mouse.along) < 1e-6) mouse.goal = mouse.along
      mouse.stride += move
      place()
    },
  }
}

interface Keeper {
  keep: (at: Post | null, already: boolean) => void
}

// The mouse watch on the farm: the one mouse at the shed on a night one comes, and the cat that caught it sitting
// proudly by the shed door through the first hour of the morning after.
export function addShedWatch(
  scene: THREE.Object3D,
  { wall, post }: ReturnType<typeof shedSpots>,
  { cat, mice, hero }: { cat: () => Keeper | null; mice: () => Mice | null; hero: Spot },
) {
  const runner = createMouse(wall, rng(hash(`mouse:${wall.from.x},${wall.from.z}`)))
  const still = reducedMotion()
  let body: THREE.Object3D | null = null
  let disposed = false
  void visitorAsset('deer_mouse').then((asset) => {
    if (!asset || disposed) return
    body = asset.create().body
    body.name = 'deer_mouse'
    body.scale.setScalar(SIZE)
    body.visible = false
    body.traverse((part) => {
      part.castShadow = true
    })
    scene.add(body)
  })
  // The cat last told where to be: one met for the first time is found already at its post.
  let kept: Keeper | null = null
  let last = 0
  const stop = play((t) => {
    const dt = Math.min(0.05, t - last)
    last = t
    const clock: SunClock | undefined = scene.userData.sunClock
    const night = mice()
    const keeper = cat()
    keeper?.keep(night && clock && proudMorning(night, clock) ? post : null, keeper !== kept)
    if (night) kept = keeper
    if (!body) return true
    const { mouse } = runner
    body.visible = !!night && !!clock && mouseOut(night, clock, new Date()) && Math.hypot(hero.x - mouse.x, hero.z - mouse.z) > SHY
    if (!body.visible) return true
    if (!still) runner.step(dt)
    const running = mouse.goal !== mouse.along
    body.position.set(mouse.x, running ? 0.012 * Math.abs(Math.sin(mouse.stride * 26)) : 0, mouse.z)
    body.rotation.y = mouse.heading + (running ? 0 : 0.12 * Math.sin(mouse.time * 7) * Math.sin(mouse.time * 1.3))
    return true
  })
  return {
    mouse: runner.mouse,
    dispose() {
      disposed = true
      stop()
      body?.removeFromParent()
    },
  }
}
