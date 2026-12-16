import type { Rand } from './plants/kit'
import type { HostSpot } from './hosts'
import {
  type Body,
  type Habitat,
  haunting,
  hosted,
  hostSpots,
  type Lure,
  NIGHT,
  type Sky,
  type Spot,
  SPOTS,
  spotsAt,
  VISITORS,
  type Visitor,
  weight,
  welcome,
} from './visitors'

export type { Habitat, Sky, Spot }

export interface Heard {
  flutter: boolean
  hum: boolean
  met: Creature | null
  // A visitor that has just settled on a plant its caterpillars eat.
  laid: Creature | null
}

export type Kind = Body
export type Mode = 'away' | 'flying' | 'settled' | 'laying' | 'hover' | 'ground' | 'perched' | 'running' | 'leaving'

export interface Creature {
  kind: Kind
  index: number
  visitor: number
  stay: number
  mode: Mode
  seed: number
  x: number
  y: number
  z: number
  from: Spot
  to: Spot
  // The plant it came to lay on, if a host drew it rather than flowers or a light.
  host: HostSpot | null
  t: number
  span: number
  lift: number
  strides: number
  wait: number
  hop: number
  clock: number
  shown: number
  heading: number
  tilt: number
  flap: number
  spread: number
}

export const FLEE = { butterfly: 2, bird: 2.5, ground: 2.2 }
export const REST = { min: 6, max: 12 }
// How long a butterfly or moth stays on a host plant, laying, before it goes.
export const LAY = { min: 6, max: 10 }
export const PERCH_CHANCE = 0.15
export const MOST = { butterfly: 4, bee: 3, bird: 3, moth: 6, mammal: 2, amphibian: 2 }
// How close the gardener comes to a visitor to meet it, in tiles: just outside where birds take flight.
export const MEET = 2.6
// How long a visitor stays before it moves on and another may take its place, and how long that place stays empty.
export const STAY = { min: 40, max: 110 }
const GAP = { min: 4, max: 12 }
const ALREADY_OUT = 0.25
const HUM = 1.6
const HOP = 0.22
const FADE = 0.8
const FOLDED = 0.32

// How an animal on the ground gets about: its pace in tiles a second, its bounds to the tile, and how high it bounds.
const GAIT = { mammal: { pace: 2.4, bounds: 2.2, height: 0.1 }, amphibian: { pace: 1.1, bounds: 1.6, height: 0.08 } }
type Gait = (typeof GAIT)['mammal']

// Too cold for butterflies, bees and moths to fly, in °F.
export const CHILLY = 50
export const chilly = (temperatureF: number | null) => temperatureF !== null && temperatureF < CHILLY

// The pieces a bird comes to perch on, rather than to forage the ground about them.
const PERCHED = new Set<Lure>(['bath', 'nest_box', 'log_pile', 'feeder'])

// Where a visitor goes: the piece it seeks out this month, or else what drew it if anything did, otherwise its kind's
// usual places. Mammals forage the open grass whatever drew them, and keep the trees to run to.
export function spotsFor(visitor: Visitor, home: Habitat, month: number) {
  const lure = haunting(visitor, home, month)?.lure ?? visitor.lure
  if (visitor.body === 'moth') return home.lamps
  if (visitor.body === 'bird') return lure && PERCHED.has(lure) ? spotsAt(home, lure) : home.ground
  if (visitor.body === 'mammal') return home.ground
  if (visitor.body === 'amphibian') return lure === 'water' ? home.banks : home.ground
  return lure ? spotsAt(home, lure) : home.flowers
}

// Somewhere for a visitor to go: what drew it, its kind's usual places, or a plant its caterpillars eat.
const somewhere = (visitor: Visitor, home: Habitat, month: number) => spotsFor(visitor, home, month).length > 0 || hosted(visitor, home) > 0

const open = (body: Body, home: Habitat, sky: Sky) => {
  for (const visitor of VISITORS) if (visitor.body === body && welcome(visitor, home, sky) && somewhere(visitor, home, sky.month)) return true
  return false
}
const some = (body: Body, home: Habitat, sky: Sky, many: number) => (open(body, home, sky) ? Math.min(MOST[body], Math.floor(many)) : 0)

// Who is out for the light, the weather and the season, and how many: a garden with more in bloom, a bird bath, a
// feeder, a pond, an arch or a bee hotel draws more of the creatures they bring, never more than MOST of each. At
// night one owl hunts. Trees bring more of the animals that keep to cover, and water more of the frogs.
export function census(
  home: Habitat,
  sky: Sky,
  into: Record<Kind, number> = { butterfly: 0, bee: 0, bird: 0, moth: 0, mammal: 0, amphibian: 0 },
) {
  const { dark, wet } = sky
  const dry = wet < 0.05
  const birds = dark >= NIGHT ? 1 : dry ? 2 + home.baths.length / SPOTS.bath + home.feeders.length / SPOTS.feeder : 1
  into.butterfly = dark < 0.3 && dry ? some('butterfly', home, sky, 2 + home.blooms.length + home.arches.length / SPOTS.arch) : 0
  into.bee = dark < 0.15 && dry ? some('bee', home, sky, 1 + home.blooms.length + home.ponds.length / SPOTS.pond + home.hotels.length / SPOTS.bee_hotel) : 0
  into.bird = home.ground.length ? some('bird', home, sky, birds) : 0
  into.moth = dark > 0.4 && wet < 0.5 ? some('moth', home, sky, home.lamps.length * 2) : 0
  into.mammal = some('mammal', home, sky, 1 + home.shelter.length / SPOTS.cover)
  into.amphibian = some('amphibian', home, sky, 1 + home.banks.length / SPOTS.water)
  return into
}

const KINDS: Kind[] = ['butterfly', 'bee', 'bird', 'moth', 'mammal', 'amphibian']

const creature = (kind: Kind, index: number, seed: number): Creature => ({
  kind,
  index,
  visitor: VISITORS.findIndex((visitor) => visitor.body === kind),
  stay: 0,
  mode: 'away',
  seed,
  x: 0,
  y: 0,
  z: 0,
  from: { x: 0, y: 0, z: 0 },
  to: { x: 0, y: 0, z: 0 },
  host: null,
  t: 0,
  span: 1,
  lift: 0,
  strides: 1,
  wait: 0,
  hop: HOP,
  clock: seed * 10,
  shown: 0,
  heading: seed * Math.PI * 2,
  tilt: 0,
  flap: 0,
  spread: 1,
})

const westToEast = (spots: Spot[]) => [...spots].sort((a, b) => a.x - b.x)
const sorted = (habitat: Habitat): Habitat => ({
  ...habitat,
  flowers: westToEast(habitat.flowers),
  blooms: westToEast(habitat.blooms),
  ground: westToEast(habitat.ground),
})
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z)
const smooth = (p: number) => p * p * (3 - 2 * p)
const copy = (into: Spot, x: number, y: number, z: number) => {
  into.x = x
  into.y = y
  into.z = z
}

// The small lives of the farm, pure and stepped by the caller: which creatures are out for the light and weather,
// where each is and what it is doing. Every creature is one explicit mode, and the visitor it is drawn as is chosen
// as it arrives, from those the season, weather and farm allow, weighted by what draws them. After a while it moves
// on and another comes. Each one arrives in its own share of its places from west to east, so they spread over the
// farm rather than bunch, and nothing is allocated per step.
export function createFlock(habitat: Habitat, rand: Rand) {
  let home = sorted(habitat)
  const all = KINDS.flatMap((kind) => Array.from({ length: MOST[kind] }, (_, index) => creature(kind, index, rand())))
  const wanted: Record<Kind, number> = { butterfly: 0, bee: 0, bird: 0, moth: 0, mammal: 0, amphibian: 0 }
  // The visitors already in the guide; until the caller says which, nobody is new.
  let seen: Set<string> | null = null
  // Butterflies raised on his plants that have just come out, each to arrive from its plant as the next one does.
  const hatching: { index: number; at: Spot }[] = []
  let month = 1
  const visitor = (c: Creature) => VISITORS[c.visitor]
  const flowers = (c: Creature) => spotsFor(visitor(c), home, month)
  // A bird come to perch on a piece rather than to forage the ground.
  const posted = (c: Creature) => c.kind === 'bird' && flowers(c) !== home.ground
  const perches = (c: Creature) => (posted(c) ? flowers(c) : home.perches)
  const pace = (c: Creature) => visitor(c).speed ?? 1
  // A visitor not yet in the guide, now met: true once for each kind.
  const meet = (c: Creature) => {
    if (!seen || seen.has(visitor(c).key)) return false
    seen.add(visitor(c).key)
    return true
  }

  const out = (index: number) => {
    for (const c of all) if (c.visitor === index && c.mode !== 'away') return true
    return false
  }
  const odds = (index: number, c: Creature, sky: Sky) => {
    const one = VISITORS[index]
    if (one.body !== c.kind || !welcome(one, home, sky) || !somewhere(one, home, sky.month)) return 0
    return weight(one, home, sky.month) * (out(index) ? ALREADY_OUT : 1)
  }
  const choose = (c: Creature, sky: Sky) => {
    let total = 0
    for (let i = 0; i < VISITORS.length; i++) total += odds(i, c, sky)
    let left = rand() * total
    for (let i = 0; i < VISITORS.length; i++) {
      left -= odds(i, c, sky)
      if (left < 0) return i
    }
    return c.visitor
  }

  const taken = (spot: Spot) => {
    for (const c of all) if (c.mode !== 'away' && apart(c.to, spot) < 0.3) return true
    return false
  }

  // A free spot within reach of `near` and clear of the gardener: a few random draws, then a scan of the rest; failing
  // that, the reachable spot farthest from him, taken or not.
  const pick = <T extends Spot>(spots: T[], hero: Spot, clear: number, near?: Spot, reach = Infinity) => {
    let best: T | null = null
    let room = -1
    const draws = Math.min(8, spots.length)
    for (let k = 0; k < draws + spots.length; k++) {
      const spot = spots[k < draws ? Math.floor(rand() * spots.length) : k - draws]
      if (near && apart(spot, near) > reach) continue
      const gap = apart(spot, hero)
      if (gap >= clear && !taken(spot)) return spot
      if (gap > room) {
        room = gap
        best = spot
      }
    }
    return best
  }

  const fly = (c: Creature, to: Spot, speed: number, lift: number) => {
    copy(c.from, c.x, c.y, c.z)
    copy(c.to, to.x, to.y, to.z)
    const far = Math.hypot(to.x - c.x, to.y - c.y, to.z - c.z)
    c.span = Math.max(0.6, far / speed)
    c.lift = lift + far * 0.15
    c.t = 0
    c.heading = Math.atan2(to.x - c.x, to.z - c.z)
    c.mode = 'flying'
  }

  const off = { x: 0, y: 0, z: 0 }
  const leave = (c: Creature) => {
    const a = rand() * Math.PI * 2
    copy(off, c.x + Math.sin(a) * 3, c.y + 2.5, c.z + Math.cos(a) * 3)
    fly(c, off, 3, 0.3)
    c.mode = 'leaving'
  }

  const landing = { x: 0, y: 0, z: 0 }
  const scatter = (to: Spot) => {
    copy(landing, to.x + (rand() - 0.5) * 0.6, to.y, to.z + (rand() - 0.5) * 0.6)
    return landing
  }

  // An animal on the ground bounds from where it is to `to`, rising and pitching with each bound.
  const run = (c: Creature, to: Spot, gait: Gait, speed: number) => {
    copy(c.from, c.x, c.y, c.z)
    copy(c.to, to.x, to.y, to.z)
    const far = apart(c, to)
    c.span = Math.max(0.3, far / (gait.pace * speed))
    c.strides = Math.max(1, Math.round(far * gait.bounds))
    c.t = 0
    c.heading = Math.atan2(to.x - c.x, to.z - c.z)
    c.mode = 'running'
  }

  // It goes off the way it faces, or straight away from the gardener when he is near, fading as it goes.
  const bolt = (c: Creature, gait: Gait, hero: Spot) => {
    const a = apart(c, hero) < FLEE.ground * 2 ? Math.atan2(c.x - hero.x, c.z - hero.z) : c.heading
    copy(off, c.x + Math.sin(a) * 3, c.y, c.z + Math.cos(a) * 3)
    run(c, off, gait, 1.6 * pace(c))
    c.mode = 'leaving'
  }

  const walkIn = (c: Creature, i: number, gait: Gait, hero: Spot) => {
    const spots = flowers(c)
    const share = spots.slice(Math.floor((i / MOST[c.kind]) * spots.length), Math.ceil(((i + 1) / MOST[c.kind]) * spots.length))
    const target = pick(share, hero, FLEE.ground * 1.4) ?? pick(spots, hero, 0)
    if (!target) return
    const a = rand() * Math.PI * 2
    copy(c, target.x + Math.sin(a) * 2.5, target.y, target.z + Math.cos(a) * 2.5)
    run(c, scatter(target), gait, pace(c))
  }

  // A mammal sits and nibbles, a frog or toad sits still; each moves on to a nearby spot now and then. When the gardener
  // comes close a mammal makes for cover and a frog or toad hops off.
  const critter = (c: Creature, gait: Gait, hero: Spot) => {
    if (c.mode === 'running' || c.mode === 'leaving') {
      const p = Math.min(1, c.t / c.span)
      const bound = p * c.strides
      c.x = c.from.x + (c.to.x - c.from.x) * p
      c.z = c.from.z + (c.to.z - c.from.z) * p
      c.y = c.from.y + (c.to.y - c.from.y) * p + gait.height * Math.abs(Math.sin(Math.PI * bound))
      c.tilt = -0.3 * Math.sin(2 * Math.PI * bound)
      if (p < 1) return
      c.tilt = 0
      if (c.mode === 'leaving') return void (c.mode = 'away')
      c.mode = 'ground'
      c.wait = REST.min / 2 + rand() * (REST.max - REST.min)
      return
    }
    c.tilt = c.kind === 'mammal' ? 0.3 * Math.max(0, Math.sin(c.clock * 1.1 + c.seed * 9)) ** 6 : 0
    if (apart(c, hero) < FLEE.ground) {
      const cover = c.kind === 'mammal' ? pick(home.shelter, hero, FLEE.ground * 2, c, 6) : null
      if (cover && apart(cover, hero) >= FLEE.ground * 2) return run(c, scatter(cover), gait, 1.8 * pace(c))
      bolt(c, gait, hero)
      c.wait = GAP.min + rand() * (GAP.max - GAP.min)
      return
    }
    if (c.wait > 0) return
    const next = pick(flowers(c), hero, FLEE.ground * 1.4, c, 4)
    if (next) run(c, scatter(next), gait, pace(c))
    else c.wait = 2
  }

  const groundFor = (sky: Sky) => (sky.wet >= 0.05 && home.shelter.length ? home.shelter : home.ground)

  // A butterfly or moth comes to lay on a host plant in the share of its weight the hosts give it, and always when
  // nothing else on the farm draws it.
  const layOn = (c: Creature, hero: Spot) => {
    const one = visitor(c)
    const hosts = hostSpots(one, home)
    if (!hosts.length || (spotsFor(one, home, month).length && rand() * weight(one, home, month) >= one.rarity * hosted(one, home))) return null
    return pick(hosts, hero, FLEE.butterfly) ?? hosts[0]
  }

  // A raised butterfly opens its wings on the plant it grew up on and flies off to the flowers.
  const hatch = (c: Creature, sky: Sky, hero: Spot) => {
    const born = c.kind === 'butterfly' ? hatching.findIndex(({ index }) => welcome(VISITORS[index], home, sky)) : -1
    if (born < 0) return false
    const [{ index, at }] = hatching.splice(born, 1)
    c.visitor = index
    c.stay = STAY.min + rand() * (STAY.max - STAY.min)
    c.host = null
    copy(c, at.x, at.y, at.z)
    fly(c, pick(flowers(c), hero, FLEE.butterfly) ?? { x: at.x + 1.5, y: at.y + 0.6, z: at.z + 1 }, 0.7 * pace(c), 0.5)
    return true
  }

  const arrive = (c: Creature, i: number, sky: Sky, hero: Spot) => {
    if (hatch(c, sky, hero)) return
    c.visitor = choose(c, sky)
    c.stay = STAY.min + rand() * (STAY.max - STAY.min)
    if (c.kind === 'mammal' || c.kind === 'amphibian') return walkIn(c, i, GAIT[c.kind], hero)
    c.host = c.kind === 'butterfly' || c.kind === 'moth' ? layOn(c, hero) : null
    if (c.host) {
      const a = rand() * Math.PI * 2
      copy(c, c.host.x + Math.sin(a) * 2.5, c.host.y + 1.8, c.host.z + Math.cos(a) * 2.5)
      fly(c, c.host, 0.9 * pace(c), 0.4)
      return
    }
    if (c.kind === 'moth') {
      const lamp = home.lamps[i % home.lamps.length]
      copy(c, lamp.x, lamp.y, lamp.z)
      c.mode = 'hover'
      return
    }
    const perching = posted(c)
    const spots = c.kind === 'bird' && !perching ? groundFor(sky) : flowers(c)
    const share = spots.slice(Math.floor((i / MOST[c.kind]) * spots.length), Math.ceil(((i + 1) / MOST[c.kind]) * spots.length))
    const target = pick(share, hero, c.kind === 'bird' ? FLEE.bird * 1.4 : FLEE.butterfly) ?? pick(spots, hero, 0)
    if (!target) return
    const perch = c.kind === 'bird' ? pick(home.perches, hero, 0) : null
    const a = rand() * Math.PI * 2
    if (perch) copy(c, perch.x, perch.y, perch.z)
    else copy(c, target.x + Math.sin(a) * 2.5, target.y + 1.8, target.z + Math.cos(a) * 2.5)
    if (c.kind === 'bird') fly(c, perching ? target : scatter(target), 3.5, 0.4)
    else fly(c, target, (c.kind === 'bee' ? 2.5 : 0.9) * pace(c), 0.4)
  }

  const flight = (c: Creature, sky: Sky) => {
    const p = Math.min(1, c.t / c.span)
    const e = c.kind === 'bird' ? p : smooth(p)
    const arc = Math.sin(Math.PI * p)
    const sway = c.kind === 'butterfly' ? 0.3 * (0.7 + 0.3 * sky.gust) : c.kind === 'bee' ? 0.08 : 0
    const meander = sway * Math.sin(p * Math.PI * 3 + c.seed * 6) * arc
    const dx = c.to.x - c.from.x
    const dz = c.to.z - c.from.z
    const length = Math.hypot(dx, dz) || 1
    c.x = c.from.x + dx * e + (dz / length) * meander
    c.z = c.from.z + dz * e - (dx / length) * meander
    c.y = c.from.y + (c.to.y - c.from.y) * e + c.lift * arc
    return p >= 1
  }

  const butterfly = (c: Creature, sky: Sky, hero: Spot) => {
    if (c.mode === 'flying' || c.mode === 'leaving') {
      c.flap = 0.2 + 1.1 * Math.abs(Math.sin(c.clock * 13))
      c.y += Math.sin(c.clock * 6) * 0.03
      if (!flight(c, sky)) return
      if (c.mode === 'leaving') c.mode = 'away'
      else {
        c.mode = 'settled'
        c.wait = 4 + rand() * 5
      }
      return
    }
    if (c.mode !== 'settled') return
    c.flap = 0.25 + 1.15 * (0.5 - 0.5 * Math.cos(c.clock * 1.7))
    if (apart(c, hero) < FLEE.butterfly) {
      const away = pick(flowers(c), hero, FLEE.butterfly * 1.5)
      if (away) fly(c, away, 2 * pace(c), 0.9)
    } else if (c.wait <= 0) {
      const next = pick(flowers(c), hero, FLEE.butterfly, c, 4) ?? pick(flowers(c), hero, FLEE.butterfly)
      if (next) fly(c, next, 0.9 * pace(c), 0.4)
    }
  }

  // Down on the host plant with its wings held up and still but for a slow quiver, its body bent to the leaf; it
  // goes when it has laid or when the gardener comes too close.
  const laying = (c: Creature, sky: Sky, hero: Spot, heard: Heard) => {
    if (c.mode === 'flying' || c.mode === 'leaving') {
      c.flap = 0.2 + 1.1 * Math.abs(Math.sin(c.clock * 13))
      c.tilt = 0
      if (!flight(c, sky)) return
      if (c.mode === 'leaving') {
        c.mode = 'away'
        c.host = null
        return
      }
      c.mode = 'laying'
      c.wait = LAY.min + rand() * (LAY.max - LAY.min)
      heard.laid = c
      return
    }
    c.flap = 1.2 + 0.08 * Math.sin(c.clock * 2.4 + c.seed * 6)
    c.tilt = 0.3
    if (c.wait <= 0 || apart(c, hero) < FLEE.butterfly) leave(c)
  }

  const bee = (c: Creature, sky: Sky, hero: Spot, heard: Heard) => {
    c.flap = 0.35 + 0.45 * Math.sin(c.clock * 70)
    if (c.mode === 'flying' || c.mode === 'leaving') {
      if (!flight(c, sky)) return
      if (c.mode === 'leaving') return void (c.mode = 'away')
      c.mode = 'hover'
      c.wait = 1.5 + rand() * 2.5
      return
    }
    const s = c.seed * 6
    const r = 0.14 * pace(c)
    c.x = c.to.x + r * Math.cos(c.clock * 2.3 + s)
    c.y = c.to.y + 0.14 + 0.05 * Math.sin(c.clock * 3.1 + s)
    c.z = c.to.z + r * Math.sin(c.clock * 1.9 + s)
    c.heading = c.clock * 2.3 + s + Math.PI
    if (apart(c, hero) < HUM) heard.hum = true
    if (c.wait > 0) return
    const next = pick(flowers(c), hero, 0, c, 3)
    if (next) fly(c, next, 2.5 * pace(c), 0.15)
  }

  const bird = (c: Creature, sky: Sky, hero: Spot, heard: Heard) => {
    if (c.mode === 'flying' || c.mode === 'leaving') {
      const p = c.t / c.span
      c.spread = 1
      c.flap = p < 0.3 || p > 0.8 ? 0.9 * Math.sin(c.clock * 16) : 0.2 + 0.35 * Math.sin(c.clock * 8)
      c.tilt = 0
      if (!flight(c, sky)) return
      if (c.mode === 'leaving') return void (c.mode = 'away')
      const perched = c.to.y > 0.3
      c.mode = perched ? 'perched' : 'ground'
      c.wait = perched ? REST.min + rand() * (REST.max - REST.min) : 0.6 + rand()
      c.hop = HOP
      return
    }
    c.spread = FOLDED
    c.flap = -0.25
    if (c.mode === 'perched') {
      c.tilt = 0
      if (flowers(c) === home.baths) bathe(c)
      if (c.wait > 0) return
      const ground = groundFor(sky)
      const back = pick(ground, hero, FLEE.bird * 1.4, c, 6) ?? pick(ground, hero, FLEE.bird * 1.4)
      if (back && apart(back, hero) >= FLEE.bird * 1.4) fly(c, scatter(back), 3.5, 0.4)
      else c.wait = 2
      return
    }
    if (apart(c, hero) < FLEE.bird) {
      const perch = pick(perches(c), hero, FLEE.bird * 1.5, c, 8) ?? pick(perches(c), hero, FLEE.bird * 1.5)
      if (perch) {
        fly(c, perch, 3.5, 0.5)
        heard.flutter = true
        return
      }
    }
    if (c.hop < HOP) {
      const p = Math.min(1, c.hop / HOP)
      c.x = c.from.x + (c.to.x - c.from.x) * p
      c.z = c.from.z + (c.to.z - c.from.z) * p
      c.y = c.to.y + 0.07 * Math.sin(Math.PI * p)
      c.tilt = 0
      return
    }
    c.tilt = 0.55 * Math.max(0, Math.sin(c.clock * 6 + c.seed * 9)) ** 4
    if (c.wait > 0) return
    const ground = groundFor(sky)
    if (sky.wet < 0.05 && rand() < PERCH_CHANCE) {
      const perch = pick(perches(c), hero, FLEE.bird * 1.4, c, 6)
      if (perch && apart(perch, c) <= 6 && !taken(perch)) return fly(c, perch, 3.5, 0.4)
    }
    if (ground === home.shelter && !home.shelter.some((spot) => apart(spot, c) < 1.2)) {
      const cover = pick(home.shelter, hero, FLEE.bird * 1.4)
      if (cover) return fly(c, scatter(cover), 3.5, 0.4)
    }
    const a = rand() * Math.PI * 2
    const step = 0.2 + rand() * 0.25
    copy(c.from, c.x, c.to.y, c.z)
    copy(c.to, c.x + Math.sin(a) * step, c.to.y, c.z + Math.cos(a) * step)
    c.heading = a
    c.hop = 0
    c.wait = 0.8 + rand() * 1.8
  }

  // A bird on the rim of the bath ducks in and shakes its wings now and then.
  const bathe = (c: Creature) => {
    const splash = Math.sin(c.clock * 1.4 + c.seed * 9) > 0.55
    c.tilt = splash ? 0.4 : 0
    c.spread = splash ? 0.75 : FOLDED
    c.flap = splash ? 0.7 * Math.sin(c.clock * 34) : -0.25
  }

  const moth = (c: Creature, i: number) => {
    const lamp = home.lamps[i % home.lamps.length]
    if (!lamp) return void (c.mode = 'away')
    const s = c.seed * 6
    const r = 0.32 + 0.08 * Math.sin(c.clock * 1.7 + s)
    const a = c.clock * (2.2 + c.seed) * (i % 2 ? 1 : -1) + s
    c.x = lamp.x + Math.cos(a) * r
    c.z = lamp.z + Math.sin(a) * r
    c.y = lamp.y - 0.05 + 0.12 * Math.sin(c.clock * 2.3 + s)
    c.heading = a + (i % 2 ? 0 : Math.PI)
    c.flap = 0.1 + 0.9 * Math.abs(Math.sin(c.clock * 22 + s))
  }

  return {
    all,
    inhabit(next: Habitat) {
      home = sorted(next)
    },
    know(keys: string[]) {
      seen = new Set([...(seen ?? []), ...keys])
    },
    emerge(key: string, at: Spot) {
      const index = VISITORS.findIndex((one) => one.key === key)
      if (index >= 0) hatching.push({ index, at })
    },
    meet,
    // The keys of the visitors out now that are not yet in the guide, each once.
    strangers() {
      const keys = new Set<string>()
      for (const c of all) if (c.mode !== 'away' && c.mode !== 'leaving' && seen && !seen.has(visitor(c).key)) keys.add(visitor(c).key)
      return [...keys]
    },
    step(dt: number, sky: Sky, hero: Spot, heard: Heard) {
      heard.flutter = false
      heard.hum = false
      heard.met = null
      heard.laid = null
      month = sky.month
      census(home, sky, wanted)
      for (const c of all) {
        const i = c.index
        const want = i < wanted[c.kind]
        c.clock += dt
        c.wait -= dt
        if (c.mode === 'away') {
          c.shown = 0
          if (want && c.wait <= 0) arrive(c, i, sky, hero)
          continue
        }
        c.stay -= dt
        if ((!want || c.stay <= 0 || !welcome(visitor(c), home, sky)) && c.mode !== 'leaving') {
          if (want) c.wait = GAP.min + rand() * (GAP.max - GAP.min)
          if (c.kind === 'moth' && !c.host) c.mode = 'leaving'
          else if (c.kind === 'mammal' || c.kind === 'amphibian') bolt(c, GAIT[c.kind], hero)
          else leave(c)
        }
        if (!heard.met && c.shown === 1 && c.mode !== 'leaving' && apart(c, hero) < MEET && meet(c)) heard.met = c
        c.t += dt
        c.hop += dt
        if (c.mode === 'leaving') c.shown = c.kind === 'moth' ? Math.max(0, c.shown - dt / FADE) : 1 - Math.min(1, c.t / c.span)
        else c.shown = Math.min(1, c.shown + dt / FADE)
        if (c.host) laying(c, sky, hero, heard)
        else if (c.kind === 'butterfly') butterfly(c, sky, hero)
        else if (c.kind === 'bee') bee(c, sky, hero, heard)
        else if (c.kind === 'bird') bird(c, sky, hero, heard)
        else if (c.kind === 'mammal' || c.kind === 'amphibian') critter(c, GAIT[c.kind], hero)
        else moth(c, i)
        if (c.kind === 'moth' && c.mode === 'leaving' && c.shown === 0) {
          c.mode = 'away'
          c.host = null
        }
      }
    },
  }
}

export type Flock = ReturnType<typeof createFlock>
