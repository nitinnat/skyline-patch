import * as THREE from 'three'
import type { WeatherNow } from '../api/types'
import type { SoundName, SoundOptions } from '../audio'
import { type Creature, creature } from '../world/flock'
import { hash, type Rand, rng } from '../world/plants/kit'
import { play, reducedMotion } from '../world/motion'
import type { Season } from '../world/season'
import { loadVisitorFlock } from '../world/visitorFlock'
import type { Spot } from '../world/visitors'
import { VISITORS } from '../world/visitors'
import { HIVE_SOUND, hiveSeason, hiveSounds } from './animalSeasons'
import type { PlannedDecoration } from './farmPlan'
import { yawOf } from './turns'

// University of Maine Cooperative Extension, "Background: Honeybee Flight Activity Index": no flight below 54°F, none
// in rain or in wind above 15 mph, and none without light.
export const FLIGHT_F = 54
export const CALM_MPH = 15
export const PER_HIVE = 5
// Bees are drawn for this many hives at most, so a row of hives keeps the farm inside its draw budget.
export const MOST_HIVES = 2
// How far a forager goes for a bloom, in tiles; with none in reach the bees fly short loops before the hive.
export const REACH = 16
const SPEED = 1.8
// He leans in to listen for this long; the stir he sets off at the entrance swells, holds and eases back over STIR.
export const STIR = 4.5
const FAN = { rise: 0.6, hold: 2.6, spread: 0.05, out: 0.05 }
const HONEYBEE = VISITORS.findIndex(({ key }) => key === 'honeybee')
const SIZE = 0.09 * 1.6 * VISITORS[HONEYBEE].size

export const beeWeather = ({ temperature_f, wind_mph }: Pick<WeatherNow, 'temperature_f' | 'wind_mph'>, wet: number, dark: number) =>
  temperature_f !== null && temperature_f >= FLIGHT_F && (wind_mph ?? 0) <= CALM_MPH && wet < 0.05 && dark < 0.5

type Leg = 'in' | 'out' | 'working' | 'home'

export interface Forager {
  leg: Leg
  hive: number
  slot: number
  wait: number
  t: number
  span: number
  from: Spot
  to: Spot
  bee: Creature
}

export type Entrance = Spot & { face: number }

// Where each placed hive's bees come and go: the slot over its landing board, on the face it turns to.
const SLOT = { y: 0.33, out: 0.42 }
export const hiveEntrances = (decorations: Pick<PlannedDecoration, 'key' | 'x' | 'z' | 'turns'>[]): Entrance[] =>
  decorations
    .filter(({ key }) => key === 'beehive')
    .map(({ x, z, turns }) => {
      const face = yawOf(turns)
      return { x: x + Math.sin(face) * SLOT.out, y: SLOT.y, z: z + Math.cos(face) * SLOT.out, face }
    })

const smooth = (low: number, high: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - low) / (high - low)))
  return t * t * (3 - 2 * t)
}

// How stirred a hive is `since` seconds after he leaned in: rising, holding, then easing back to nothing by STIR.
export const stirLevel = (since: number) => (since < 0 || since >= STIR ? 0 : smooth(0, FAN.rise, since) * (1 - smooth(FAN.hold, STIR, since)))

const ahead = (from: Pick<Spot, 'x' | 'z'>, to: Pick<Spot, 'x' | 'z'>) => Math.hypot(to.x - from.x, to.z - from.z)

// The hive's bees, pure and stepped by the caller. Each is in the hive, on its way out to a bloom, working it, or on
// its way home; one in the hive goes out again only in flying weather, and one out always comes home.
export function createForagers(rand: Rand) {
  let hives: Entrance[] = []
  let blooms: Spot[][] = []
  let all: Forager[] = []
  let stirred: number[] = []

  const send = (f: Forager, from: Spot, to: Spot, leg: Leg) => {
    f.from = from
    f.to = to
    f.leg = leg
    f.t = 0
    f.span = Math.max(0.6, ahead(from, to) / SPEED)
  }

  const goOut = (f: Forager) => {
    const near = blooms[f.hive]
    const hive = hives[f.hive]
    const loop = { x: hive.x + (rand() - 0.5) * 3, y: 0.9 + rand() * 0.6, z: hive.z + (rand() - 0.5) * 3 }
    send(f, hive, near.length ? near[Math.floor(rand() * near.length)] : loop, 'out')
  }

  const at = (f: Forager, p: number) => {
    const s = p * p * (3 - 2 * p)
    const lift = Math.sin(Math.PI * p) * Math.min(1.4, 0.3 + ahead(f.from, f.to) * 0.12)
    f.bee.x = f.from.x + (f.to.x - f.from.x) * s
    f.bee.y = f.from.y + (f.to.y - f.from.y) * s + lift
    f.bee.z = f.from.z + (f.to.z - f.from.z) * s
  }

  // A bee at home comes out onto the landing board to fan while the hive is stirred, one fewer as it settles again.
  const fan = (f: Forager, level: number) => {
    const { bee } = f
    const { x, y, z, face } = hives[f.hive]
    const along = (f.slot - (PER_HIVE - 1) / 2) * FAN.spread + 0.01 * Math.sin(bee.clock * 2 + bee.seed * 7)
    bee.shown = level > (f.slot + 0.5) / PER_HIVE ? 1 : 0
    bee.x = x + Math.cos(face) * along + Math.sin(face) * FAN.out
    bee.y = y - 0.03
    bee.z = z - Math.sin(face) * along + Math.cos(face) * FAN.out
    bee.heading = face + Math.PI
  }

  return {
    get all() {
      return all
    },
    inhabit(placed: Entrance[], flowers: Spot[]) {
      const entrances = placed.slice(0, MOST_HIVES)
      hives = entrances
      stirred = entrances.map(() => -1)
      blooms = entrances.map((hive) => flowers.filter((bloom) => ahead(hive, bloom) <= REACH))
      all = entrances.flatMap((hive, h) =>
        Array.from({ length: PER_HIVE }, (_, i) => {
          const bee = creature('bee', i, rand())
          bee.visitor = HONEYBEE
          return { leg: 'in' as Leg, hive: h, slot: i, wait: rand() * 4, t: 0, span: 1, from: hive, to: hive, bee }
        }),
      )
    },
    // He leans in at a hive: it stirs from now, or carries on stirring if it already was.
    stir(hive: number) {
      if (stirLevel(stirred[hive]) === 0) stirred[hive] = 0
    },
    stirOf(hive: number) {
      return stirLevel(stirred[hive])
    },
    step(dt: number, flying: boolean) {
      stirred = stirred.map((since) => (since < 0 || since >= STIR ? -1 : since + dt))
      for (const f of all) {
        const { bee } = f
        bee.clock += dt
        bee.flap = 0.35 + 0.45 * Math.sin(bee.clock * 70)
        if (f.leg === 'in') {
          const level = stirLevel(stirred[f.hive])
          if (level > 0) fan(f, level)
          else bee.shown = 0
          f.wait -= dt
          if (flying && f.wait <= 0 && level === 0) goOut(f)
          continue
        }
        bee.shown = 1
        if (f.leg === 'working') {
          f.wait -= dt
          bee.x = f.to.x + 0.12 * Math.sin(bee.clock * 2.3 + bee.seed * 9)
          bee.y = f.to.y + 0.08 + 0.05 * Math.sin(bee.clock * 3.1)
          bee.z = f.to.z + 0.12 * Math.cos(bee.clock * 1.9 + bee.seed * 5)
          if (f.wait <= 0 || !flying) send(f, { x: bee.x, y: bee.y, z: bee.z }, hives[f.hive], 'home')
          continue
        }
        const was = { x: bee.x, z: bee.z }
        f.t = Math.min(f.span, f.t + dt)
        at(f, f.t / f.span)
        if (bee.x !== was.x || bee.z !== was.z) bee.heading = Math.atan2(bee.x - was.x, bee.z - was.z)
        if (f.t < f.span) continue
        if (f.leg === 'home') {
          f.leg = 'in'
          f.wait = 1 + rand() * 3
        } else {
          f.leg = 'working'
          f.wait = 2 + rand() * 3
        }
      }
    },
  }
}

interface Hives {
  season: Season
  hero: THREE.Vector3
  sound: (name: SoundName, options: SoundOptions) => void
}

// The bees of every placed hive, drawn as the field guide's honeybee and heard close by; nothing while reduced motion is
// asked for. In winter the colony stays clustered inside, heard but not seen.
export function addHiveBees(scene: THREE.Object3D, flying: () => boolean, { season, hero, sound }: Hives) {
  const object = new THREE.Group()
  const random = rng(hash('hive'))
  const foragers = createForagers(random)
  const state = hiveSeason(season)
  const hear = hiveSounds(state, random)
  const models = loadVisitorFlock(object)
  const turn = new THREE.Euler(0, 0, 0, 'YXZ')
  let hives: Entrance[] = []
  let last = 0
  const stop = reducedMotion()
    ? () => {}
    : play((t) => {
        const dt = Math.min(0.05, t - last)
        last = t
        const heard = hear(dt, hero, hives, Math.max(0, ...hives.map((_, h) => foragers.stirOf(h))))
        if (heard) sound(...heard)
        foragers.step(dt, state === 'foraging' && flying())
        models.hide()
        for (const { bee } of foragers.all) if (bee.shown > 0) models.draw(bee, turn.set(0, bee.heading, 0), SIZE, 0)
        return true
      })
  scene.add(object)
  return {
    inhabit(placed: Entrance[], flowers: Spot[]) {
      hives = placed
      foragers.inhabit(placed, flowers)
    },
    // He leans in to listen at the hive nearest `at`: in a foraging season its bees come out to fan at the entrance,
    // and the hive is heard at once, swelling while it is stirred.
    listen(at: { x: number; z: number }) {
      const away = hives.slice(0, MOST_HIVES).map((hive) => ahead(hive, at))
      if (!away.length) return
      if (state === 'foraging') foragers.stir(away.indexOf(Math.min(...away)))
      sound(HIVE_SOUND[state], { gain: 1 })
    },
    dispose() {
      stop()
      scene.remove(object)
      models.dispose()
    },
  }
}
