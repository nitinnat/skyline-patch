import * as THREE from 'three'
import { BAT, BAT_KEYS, type BatKey, type BatOut } from './bats'
import { MEET } from './flock'
import { reducedMotion } from './motion'
import { poseVisitor, type VisitorAsset, type VisitorModel, visitorAsset } from './visitorModels'
import type { Spot } from './visitors'

// The model's wingspan is about two units; this brings a bat to about half the gardener's height across.
const SIZE = 0.3
const BEATS = 7
// How the two hunt: the big brown bat in wide, low loops over the pond and grass; the red bat higher and wider, every
// so often dropping in a tight spiral towards the ground and climbing back.
const LOOP = { low: { radius: 2.2, height: 1.4 }, high: { radius: 3, height: 3.6 } }
const SPIRAL = { every: 14, drop: 2.6, turns: 3 }
const FADE = 1.5
// How far apart bats over the same spot keep their loops.
const SPREAD = 1.5

// Where a hunting bat is at `time` seconds, on its own `seed` in [0, 1), looping erratically round `home`: two
// unrelated circlings and a quick jink, as it turns after insects.
export function batPath(time: number, seed: number, home: Spot, flight: 'low' | 'high'): Spot {
  const { radius, height } = LOOP[flight]
  const a = seed * 6.28
  const w = 0.55 + 0.2 * seed
  let x = Math.sin(w * time + a) + 0.45 * Math.sin(2.9 * w * time + 2 * a) + 0.12 * Math.sin(7.3 * time + 3 * a)
  let z = Math.cos(w * time + a) + 0.4 * Math.sin(2.3 * w * time + a) + 0.12 * Math.cos(6.1 * time + 5 * a)
  let y = height + 0.35 * Math.sin(1.7 * time + a) + 0.15 * Math.sin(5.1 * time + 2 * a)
  if (flight === 'high') {
    const into = ((time + seed * SPIRAL.every) % SPIRAL.every) / SPIRAL.every
    const dive = into > 0.7 ? Math.sin((Math.PI * (into - 0.7)) / 0.3) : 0
    const spin = into * SPIRAL.every * SPIRAL.turns
    x = x * (1 - 0.6 * dive) + 0.35 * dive * Math.sin(spin)
    z = z * (1 - 0.6 * dive) + 0.35 * dive * Math.cos(spin)
    y -= SPIRAL.drop * dive
  }
  return { x: home.x + x * radius, y: home.y + y, z: home.z + z * radius }
}

const SEED: Record<BatKey, number> = { big_brown_bat: 0.21, eastern_red_bat: 0.68 }

interface Bat {
  id: string
  key: BatKey
  seed: number
  home: Spot
  shown: number
  at: Spot
  model: VisitorModel | null
}

// The night's bats on the farm, each drawn with its authored model and flapping its wings as it hunts. Reduced motion
// hides them, as it hides all the farm's wildlife.
export function createBatFlight(scale: number) {
  const group = new THREE.Group()
  group.name = 'bats'
  const bats: Bat[] = []
  const ahead = new THREE.Vector3()
  const assets = new Map<BatKey, VisitorAsset>()
  let disposed = false
  for (const key of BAT_KEYS)
    void visitorAsset(key).then((asset) => {
      if (asset && !disposed) assets.set(key, asset)
    })

  const dress = (bat: Bat) => {
    const asset = assets.get(bat.key)
    if (!asset) return null
    bat.model = asset.create()
    bat.model.body.name = bat.key
    group.add(bat.model.body)
    return bat.model
  }

  return {
    group,
    // The bats out now, each over one of `homes`, for its flight; those already out keep flying.
    settle(out: BatOut[], homes: Record<'low' | 'high', Spot[]>) {
      const wanted = out.flatMap(({ key, count }) => Array.from({ length: count }, (_, i) => ({ id: `${key}:${i}`, key, i })))
      for (const bat of bats.filter(({ id }) => !wanted.some((want) => want.id === id))) {
        bat.model?.body.removeFromParent()
        bats.splice(bats.indexOf(bat), 1)
      }
      for (const { id, key, i } of wanted) {
        const spots = homes[BAT[key].flight.value]
        if (!spots.length || bats.some((bat) => bat.id === id)) continue
        const seed = (SEED[key] + i * 0.37) % 1
        const spot = spots[Math.floor(seed * spots.length)]
        const home = { x: spot.x + SPREAD * Math.cos(seed * 6.28), y: spot.y, z: spot.z + SPREAD * Math.sin(seed * 6.28) }
        const bat: Bat = { id, key, seed, home, shown: 0, at: { x: 0, y: 0, z: 0 }, model: null }
        bats.push(bat)
      }
    },
    // Moves every bat to `time` seconds; the key of an unmet bat now within meeting reach of `hero`, if any.
    step(time: number, dt: number, hero: Spot, known: Set<string> | null) {
      group.visible = bats.length > 0 && !reducedMotion()
      if (!group.visible) return null
      let met: BatKey | null = null
      for (const bat of bats) {
        const flight = BAT[bat.key].flight.value
        bat.shown = Math.min(1, bat.shown + dt / FADE)
        bat.at = batPath(time, bat.seed, bat.home, flight)
        if (known && !known.has(bat.key) && Math.hypot(bat.at.x - hero.x, bat.at.z - hero.z) < MEET) met = bat.key
        const model = bat.model ?? dress(bat)
        if (!model) continue
        const next = batPath(time + 0.05, bat.seed, bat.home, flight)
        ahead.set(next.x - bat.at.x, next.y - bat.at.y, next.z - bat.at.z)
        const level = Math.hypot(ahead.x, ahead.z)
        const later = batPath(time + 0.1, bat.seed, bat.home, flight)
        const turn = Math.atan2(later.x - next.x, later.z - next.z) - Math.atan2(ahead.x, ahead.z)
        const bank = THREE.MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * 6, -0.7, 0.7)
        model.body.position.set(bat.at.x, bat.at.y, bat.at.z)
        model.body.rotation.set(-Math.atan2(ahead.y, level), Math.atan2(ahead.x, ahead.z), -bank, 'YXZ')
        model.body.scale.setScalar(SIZE * scale * bat.shown)
        poseVisitor(model, 'bat', { flap: 0.75 * Math.sin(time * BEATS * 2 * Math.PI + bat.seed * 6.28) - 0.1, spread: 1, throat: 0 })
      }
      return met
    },
    // Where a bat of `key` is now, for the label over one just met.
    at: (key: BatKey) => bats.find((bat) => bat.key === key)?.at ?? null,
    dispose() {
      disposed = true
      group.removeFromParent()
      for (const bat of bats) bat.model?.body.removeFromParent()
      bats.length = 0
      assets.clear()
    },
  }
}
