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
import { hiveSeason, hiveSounds } from './animalSeasons'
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
const HONEYBEE = VISITORS.findIndex(({ key }) => key === 'honeybee')
const SIZE = 0.09 * 1.6 * VISITORS[HONEYBEE].size

export const beeWeather = ({ temperature_f, wind_mph }: Pick<WeatherNow, 'temperature_f' | 'wind_mph'>, wet: number, dark: number) =>
  temperature_f !== null && temperature_f >= FLIGHT_F && (wind_mph ?? 0) <= CALM_MPH && wet < 0.05 && dark < 0.5

type Leg = 'in' | 'out' | 'working' | 'home'

export interface Forager {
  leg: Leg
  hive: number
  wait: number
  t: number
  span: number
  from: Spot
  to: Spot
  bee: Creature
}

// Where each placed hive's bees come and go: the slot over its landing board, on the face it turns to.
const SLOT = { y: 0.33, out: 0.42 }
export const hiveEntrances = (decorations: Pick<PlannedDecoration, 'key' | 'x' | 'z' | 'turns'>[]): Spot[] =>
  decorations
    .filter(({ key }) => key === 'beehive')
    .map(({ x, z, turns }) => ({ x: x + Math.sin(yawOf(turns)) * SLOT.out, y: SLOT.y, z: z + Math.cos(yawOf(turns)) * SLOT.out }))

const ahead = (from: Spot, to: Spot) => Math.hypot(to.x - from.x, to.z - from.z)

// The hive's bees, pure and stepped by the caller. Each is in the hive, on its way out to a bloom, working it, or on
// its way home; one in the hive goes out again only in flying weather, and one out always comes home.
export function createForagers(rand: Rand) {
  let hives: Spot[] = []
  let blooms: Spot[][] = []
  let all: Forager[] = []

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

  return {
    get all() {
      return all
    },
    inhabit(placed: Spot[], flowers: Spot[]) {
      const entrances = placed.slice(0, MOST_HIVES)
      hives = entrances
      blooms = entrances.map((hive) => flowers.filter((bloom) => ahead(hive, bloom) <= REACH))
      all = entrances.flatMap((hive, h) =>
        Array.from({ length: PER_HIVE }, (_, i) => {
          const bee = creature('bee', i, rand())
          bee.visitor = HONEYBEE
          return { leg: 'in' as Leg, hive: h, wait: rand() * 4, t: 0, span: 1, from: hive, to: hive, bee }
        }),
      )
    },
    step(dt: number, flying: boolean) {
      for (const f of all) {
        const { bee } = f
        bee.clock += dt
        bee.flap = 0.35 + 0.45 * Math.sin(bee.clock * 70)
        if (f.leg === 'in') {
          bee.shown = 0
          f.wait -= dt
          if (flying && f.wait <= 0) goOut(f)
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
  let hives: Spot[] = []
  let last = 0
  const stop = reducedMotion()
    ? () => {}
    : play((t) => {
        const dt = Math.min(0.05, t - last)
        last = t
        const heard = hear(dt, hero, hives)
        if (heard) sound(...heard)
        foragers.step(dt, state === 'foraging' && flying())
        models.hide()
        for (const { bee } of foragers.all) if (bee.shown > 0) models.draw(bee, turn.set(0, bee.heading, 0), SIZE, 0)
        return true
      })
  scene.add(object)
  return {
    inhabit(placed: Spot[], flowers: Spot[]) {
      hives = placed
      foragers.inhabit(placed, flowers)
    },
    dispose() {
      stop()
      scene.remove(object)
      models.dispose()
    },
  }
}
