import { canAct, type Moment, type Outside } from './actConditions'
import { type Act, createHabit, type Habit, type Meetings, type Place } from './behaviour'
import { type Rand, rng } from './plants/kit'
import type { HostSpot } from './hosts'
import {
  type Body,
  foodSpots,
  type Habitat,
  haunting,
  hosted,
  hostSpots,
  type Lure,
  NIGHT,
  passing,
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

// The kinds the census sends out one by one; bats hunt on their own rules, and fireflies come as their own swarm.
export type Kind = Exclude<Body, 'bat' | 'beetle'>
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
  // Turned from its heading, how far it is raised off its spot (in its own size), and how full its throat is.
  twist: number
  perk: number
  throat: number
  habit: Habit<WildAct>
}

export type WildAct =
  | 'still'
  | 'preen'
  | 'dust'
  | 'stretch'
  | 'bathe'
  | 'sing'
  | 'cache'
  | 'bask'
  | 'flick'
  | 'dip'
  | 'rest'
  | 'dart'
  | 'drift'
  | 'sitUp'
  | 'groom'
  | 'dig'
  | 'binky'
  | 'croak'
  | 'snap'
  | 'turn'

// What each kind does at random while it stays in one place; the first is what it does the rest of the time: a bird
// pecks about, a butterfly sips, a bee works its flower, a moth circles its lamp, an animal nibbles and a frog or toad
// sits still. Which of the rest it may do depends on where it is and what it is.
export const ACTS: Record<Kind, readonly Act<WildAct>[]> = {
  bird: [
    { name: 'still', weight: 3, cooldown: 0, seconds: [2, 5] },
    { name: 'preen', weight: 1.5, cooldown: 12, seconds: [2.5, 4.5] },
    { name: 'dust', weight: 1, cooldown: 40, seconds: [3, 5] },
    { name: 'stretch', weight: 1, cooldown: 15, seconds: [0.9, 1.3] },
    { name: 'bathe', weight: 3, cooldown: 6, seconds: [3, 5] },
    { name: 'sing', weight: 3, cooldown: 4, seconds: [2.5, 4] },
    { name: 'cache', weight: 2, cooldown: 10, seconds: [2, 3.5] },
  ],
  butterfly: [
    { name: 'still', weight: 2, cooldown: 0, seconds: [2, 4] },
    { name: 'bask', weight: 2, cooldown: 8, seconds: [3, 6] },
    { name: 'flick', weight: 1.5, cooldown: 5, seconds: [1.2, 2.4] },
  ],
  bee: [
    { name: 'still', weight: 2, cooldown: 0, seconds: [1, 2] },
    { name: 'dip', weight: 2, cooldown: 3, seconds: [0.8, 1.6] },
    { name: 'rest', weight: 1, cooldown: 12, seconds: [1.5, 3] },
  ],
  moth: [
    { name: 'still', weight: 3, cooldown: 0, seconds: [2, 4] },
    { name: 'dart', weight: 1.5, cooldown: 4, seconds: [0.8, 1.4] },
    { name: 'drift', weight: 1, cooldown: 8, seconds: [3, 5] },
  ],
  mammal: [
    { name: 'still', weight: 3, cooldown: 0, seconds: [2, 5] },
    { name: 'sitUp', weight: 2, cooldown: 8, seconds: [2.5, 4.5] },
    { name: 'groom', weight: 1, cooldown: 15, seconds: [2, 3.5] },
    { name: 'dig', weight: 1.5, cooldown: 15, seconds: [2.5, 4.5] },
    { name: 'binky', weight: 1, cooldown: 25, seconds: [0.7, 0.7] },
  ],
  amphibian: [
    { name: 'still', weight: 3, cooldown: 0, seconds: [3, 6] },
    { name: 'croak', weight: 2, cooldown: 10, seconds: [2, 3.2] },
    { name: 'snap', weight: 1, cooldown: 12, seconds: [0.4, 0.4] },
    { name: 'turn', weight: 1, cooldown: 6, seconds: [0.8, 1.2] },
  ],
}

// The animals that bury and dig up food, and the one that leaps and twists for joy.
const DIGGERS = new Set(['gray_squirrel', 'eastern_chipmunk'])
const BINKY = 'eastern_cottontail'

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
// How long a hummingbird sips at one flower, how far back from it it hovers at most, and how far above its top.
const SIP = { min: 2, max: 5, reach: 0.1, above: 0.12 }

// How an animal on the ground gets about: its pace in tiles a second, its bounds to the tile, and how high it bounds.
const GAIT = { mammal: { pace: 2.4, bounds: 2.2, height: 0.1 }, amphibian: { pace: 1.1, bounds: 1.6, height: 0.08 } }
type Gait = (typeof GAIT)['mammal']

// Too cold for butterflies, bees and moths to fly, in °F.
export const CHILLY = 50
export const chilly = (temperatureF: number | null) => temperatureF !== null && temperatureF < CHILLY

// The pieces a bird comes to perch on, rather than to forage the ground about them.
const PERCHED = new Set<Lure>(['bath', 'nest_box', 'log_pile', 'feeder'])

// Where a visitor goes: the piece it seeks out this month, or else what drew it if anything did, otherwise its kind's
// usual places. Mammals forage the open grass whatever drew them, and keep the trees to run to. A migrant that eats
// fruit goes to the pots that grow it, and failing them keeps to the posts; one that keeps to cover forages under the
// trees.
export function spotsFor(visitor: Visitor, home: Habitat, month: number) {
  const lure = haunting(visitor, home, month)?.lure ?? visitor.lure
  if (visitor.body === 'moth') return home.lamps
  if (visitor.body === 'bird' && visitor.aloft) {
    const food = foodSpots(visitor, home)
    return food.length ? food : home.perches
  }
  if (visitor.body === 'bird' && !visitor.hovers) return lure && (PERCHED.has(lure) || lure === 'cover') ? spotsAt(home, lure) : home.ground
  if (visitor.body === 'mammal') return home.ground
  if (visitor.body === 'amphibian') return lure === 'water' ? home.banks : home.ground
  return lure ? spotsAt(home, lure) : home.flowers
}

// Somewhere for a visitor to go: what drew it, its kind's usual places, or a plant its caterpillars eat. Birds that
// only fly over have nowhere here.
const somewhere = (visitor: Visitor, home: Habitat, month: number) =>
  !visitor.overhead && (spotsFor(visitor, home, month).length > 0 || hosted(visitor, home) > 0)

const open = (body: Kind, home: Habitat, sky: Sky) => {
  for (const visitor of VISITORS) if (visitor.body === body && welcome(visitor, home, sky) && somewhere(visitor, home, sky.month)) return true
  return false
}
const some = (body: Kind, home: Habitat, sky: Sky, many: number) => (open(body, home, sky) ? Math.min(MOST[body], Math.floor(many)) : 0)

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

export const creature = (kind: Kind, index: number, seed: number): Creature => ({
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
  twist: 0,
  perk: 0,
  throat: 0,
  habit: createHabit(ACTS[kind], rng(Math.floor(seed * 2 ** 31))),
})
const bump = (p: number) => (p > 0 && p < 1 ? Math.sin(Math.PI * p) : 0)
// Eased in at the start of a habit and out at its end.
const held = ({ time, left }: Habit<WildAct>) => smooth(Math.min(1, time / 0.35)) * smooth(Math.min(1, Math.max(0, left) / 0.35))
const through = ({ time, left }: Habit<WildAct>) => time / (time + Math.max(0, left))
// How far up an animal sitting up on its haunches lifts, in its own size, for how far back it leans.
const HAUNCH = 0.4

const westToEast = (spots: Spot[]) => [...spots].sort((a, b) => a.x - b.x)
const sorted = (habitat: Habitat): Habitat => ({
  ...habitat,
  flowers: westToEast(habitat.flowers),
  blooms: westToEast(habitat.blooms),
  ground: westToEast(habitat.ground),
})
const apart = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.z - b.z)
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
export function createFlock(habitat: Habitat, rand: Rand, meetings: Meetings | null = null) {
  let home = sorted(habitat)
  const all = KINDS.flatMap((kind) => Array.from({ length: MOST[kind] }, (_, index) => creature(kind, index, rand())))
  const wanted: Record<Kind, number> = { butterfly: 0, bee: 0, bird: 0, moth: 0, mammal: 0, amphibian: 0 }
  // The visitors already in the guide; until the caller says which, nobody is new.
  let seen: Set<string> | null = null
  // Butterflies raised on his plants that have just come out, each to arrive from its plant as the next one does.
  const hatching: { index: number; at: Spot }[] = []
  // The real hour and weather, which some acts wait for.
  const moment: Moment = { month: 1, sinceRise: Infinity, sinceSet: Infinity }
  const outside: Outside = { temperatureF: null, wet: false, dryDays: null }

  const visitor = (c: Creature) => VISITORS[c.visitor]
  const flowers = (c: Creature) => spotsFor(visitor(c), home, moment.month)
  // A bird come to perch on a piece rather than to forage the ground.
  const posted = (c: Creature) => c.kind === 'bird' && flowers(c) !== home.ground
  const perches = (c: Creature) => (posted(c) ? flowers(c) : home.perches)
  const pace = (c: Creature) => visitor(c).speed ?? 1
  // A visitor not yet in the guide, now met: true once for each kind.
  const greet = (key: string) => {
    if (!seen || seen.has(key)) return false
    seen.add(key)
    return true
  }
  const meet = (c: Creature) => greet(visitor(c).key)

  const out = (index: number) => {
    for (const c of all) if (c.visitor === index && c.mode !== 'away') return true
    return false
  }
  const odds = (index: number, c: Creature, sky: Sky) => {
    const one = VISITORS[index]
    if (one.body !== c.kind || !welcome(one, home, sky) || !somewhere(one, home, sky.month)) return 0
    return weight(one, home, sky.month) * passing(one, sky) * (out(index) ? ALREADY_OUT : 1)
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
  const pick = <T extends Spot>(spots: T[], hero: Place, clear: number, near?: Spot, reach = Infinity) => {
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

  // Whatever it was doing with another creature ends as it moves off: over if the other sprang at it, gone otherwise.
  const part = (c: Creature) => {
    const meeting = meetings?.of(c)
    if (meeting) meetings?.end(meeting, meeting.phase === 'spring' || meeting.kind === 'bath' ? 'over' : 'gone')
    c.habit.start('still')
    c.twist = 0
    c.perk = 0
  }

  // Once one habit is done it takes up the next from those `allowed` where it is and that the hour and weather allow,
  // and only its plainest out of view.
  let inView = true
  const habits = (c: Creature, dt: number, allowed: (name: WildAct) => boolean) => {
    if (c.habit.step(dt)) c.habit.pick((name) => inView && allowed(name) && canAct(visitor(c).key, name, moment, outside))
    return c.habit.act
  }

  const fly = (c: Creature, to: Spot, speed: number, lift: number) => {
    part(c)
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
    part(c)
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
  // An animal nibbles, sits up on its haunches to look about, washes its face, and a squirrel or chipmunk digs to bury
  // or find food while a rabbit now and then leaps and twists in the air.
  const mammalHabit = (c: Creature, dt: number) => {
    const { key } = visitor(c)
    const act = habits(c, dt, (name) => name === 'sitUp' || name === 'groom' || (name === 'dig' && DIGGERS.has(key)) || (name === 'binky' && key === BINKY))
    const t = c.habit.time
    const k = held(c.habit)
    const p = through(c.habit)
    c.tilt =
      act === 'sitUp'
        ? -0.6 * k
        : act === 'groom'
          ? (-0.45 + 0.07 * Math.sin(t * 13)) * k
          : act === 'dig'
            ? (0.45 + 0.08 * Math.sin(t * 15)) * k
            : act === 'binky'
              ? -0.25 * Math.sin(2 * Math.PI * p)
              : 0.3 * Math.max(0, Math.sin(c.clock * 1.1 + c.seed * 9)) ** 6
    c.twist = act === 'sitUp' ? 0.5 * k * Math.sin(t * 1.1) : act === 'binky' ? 0.9 * Math.sin(2 * Math.PI * p) : 0
    c.perk = (act === 'binky' ? 0.7 * bump(p) : 0) + HAUNCH * Math.sin(Math.max(0, -c.tilt))
    return act
  }

  // A frog or toad sits with its throat pumping, calls with its throat swelling, snaps at something going by, or
  // shuffles round to face another way.
  const amphibianHabit = (c: Creature, dt: number) => {
    const act = habits(c, dt, () => true)
    const t = c.habit.time
    const p = through(c.habit)
    const call = (t % 1.1) / 0.8
    c.throat = act === 'croak' ? smooth(Math.min(1, call * 3)) * smooth(Math.min(1, Math.max(0, 1 - call) * 4)) : 0.12 + 0.08 * Math.sin(c.clock * 9)
    c.tilt = act === 'croak' ? -0.12 * held(c.habit) : act === 'snap' ? 0.3 * bump(p) : 0
    c.perk = act === 'snap' ? 0.06 * bump(p) : 0
    if (act === 'turn') c.heading += (c.seed > 0.5 ? 1 : -1) * 0.9 * dt
    return act
  }

  const critter = (c: Creature, dt: number, gait: Gait, hero: Spot) => {
    if (c.mode === 'running' || c.mode === 'leaving') {
      const p = Math.min(1, c.t / c.span)
      const bound = p * c.strides
      c.x = c.from.x + (c.to.x - c.from.x) * p
      c.z = c.from.z + (c.to.z - c.from.z) * p
      c.y = c.from.y + (c.to.y - c.from.y) * p + gait.height * Math.abs(Math.sin(Math.PI * bound))
      c.tilt = -0.3 * Math.sin(2 * Math.PI * bound)
      c.throat = 0
      if (p < 1) return
      c.tilt = 0
      if (c.mode === 'leaving') return void (c.mode = 'away')
      c.mode = 'ground'
      c.wait = REST.min / 2 + rand() * (REST.max - REST.min)
      return
    }
    if (apart(c, hero) < FLEE.ground) {
      c.tilt = 0
      const cover = c.kind === 'mammal' ? pick(home.shelter, hero, FLEE.ground * 2, c, 6) : null
      if (cover && apart(cover, hero) >= FLEE.ground * 2) return run(c, scatter(cover), gait, 1.8 * pace(c))
      bolt(c, gait, hero)
      c.wait = GAP.min + rand() * (GAP.max - GAP.min)
      return
    }
    if ((c.kind === 'mammal' ? mammalHabit(c, dt) : amphibianHabit(c, dt)) !== 'still' || c.wait > 0) return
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
    if (!hosts.length || (spotsFor(one, home, moment.month).length && rand() * weight(one, home, moment.month) >= one.rarity * hosted(one, home))) return null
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

  const butterfly = (c: Creature, dt: number, sky: Sky, hero: Spot) => {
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
    const act = habits(c, dt, (name) => name === 'flick' || (name === 'bask' && sky.dark < 0.3))
    const t = c.habit.time
    c.flap = act === 'bask' ? 0.06 + 0.04 * Math.sin(c.clock * 1.1) : act === 'flick' ? 0.75 + 0.65 * Math.cos(t * 6) : 1.25 + 0.1 * Math.sin(c.clock * 1.3)
    const meeting = meetings?.of(c)
    if (meeting?.phase === 'spring' || apart(c, hero) < FLEE.butterfly) {
      const from = meeting?.phase === 'spring' ? meeting.a : hero
      const away = pick(flowers(c), from, FLEE.butterfly * 1.5)
      if (away) fly(c, away, 2 * pace(c), 0.9)
    } else if (c.wait <= 0 && !meeting) {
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

  // A bee works round its flower, dips into it, or lands on it a moment with its wings still.
  const bee = (c: Creature, dt: number, sky: Sky, hero: Spot, heard: Heard) => {
    c.flap = 0.35 + 0.45 * Math.sin(c.clock * 70)
    if (c.mode === 'flying' || c.mode === 'leaving') {
      if (!flight(c, sky)) return
      if (c.mode === 'leaving') return void (c.mode = 'away')
      c.mode = 'hover'
      c.wait = 1.5 + rand() * 2.5
      return
    }
    const act = habits(c, dt, () => true)
    const s = c.seed * 6
    const r = (act === 'still' ? 0.14 : act === 'dip' ? 0.03 : 0) * pace(c)
    c.x = c.to.x + r * Math.cos(c.clock * 2.3 + s)
    c.y = c.to.y + (act === 'rest' ? 0.07 : act === 'dip' ? 0.05 + 0.02 * Math.sin(c.clock * 9) : 0.14 + 0.05 * Math.sin(c.clock * 3.1 + s))
    c.z = c.to.z + r * Math.sin(c.clock * 1.9 + s)
    if (act === 'rest') c.flap = 0.05
    else c.heading = c.clock * 2.3 + s + Math.PI
    if (apart(c, hero) < HUM) heard.hum = true
    if (c.wait > 0 || act !== 'still') return
    const next = pick(flowers(c), hero, 0, c, 3)
    if (next) fly(c, next, 2.5 * pace(c), 0.15)
  }

  // A bird pecks about, preens, stretches its wings, or dust-bathes where the ground is dry; at the bath, the birds
  // take turns to splash.
  const birdHabit = (c: Creature, dt: number, allowed: (name: WildAct) => boolean) => {
    const act = habits(c, dt, allowed)
    const t = c.habit.time
    const k = held(c.habit)
    c.twist = act === 'preen' ? 0.6 * Math.sin(t * 1.6) * k : act === 'dust' ? 0.25 * Math.sin(t * 3) * k : act === 'cache' ? 0.35 * k : 0
    c.perk = act === 'dust' ? -0.12 * k : 0
    if (act === 'preen') {
      c.tilt = 0.1 + 0.25 * Math.max(0, Math.sin(t * 2.2))
      c.spread = FOLDED + 0.25 * k
      c.flap = -0.15 + 0.1 * Math.sin(t * 11)
    } else if (act === 'dust') {
      c.tilt = 0.3 * k + 0.08 * Math.sin(t * 14) * k
      c.spread = FOLDED + (0.85 - FOLDED) * k
      c.flap = -0.25 + 0.5 * k * Math.abs(Math.sin(t * 28))
    } else if (act === 'stretch') {
      const up = bump(through(c.habit))
      c.tilt = -0.15 * up
      c.spread = FOLDED + (1 - FOLDED) * up
      c.flap = -0.25 + 0.75 * up
    } else if (act === 'sing') {
      c.tilt = (-0.35 + 0.03 * Math.sin(t * 31)) * k
      c.flap = -0.25 + 0.08 * k * Math.sin(t * 9)
    } else if (act === 'cache') {
      c.tilt = (0.45 + 0.12 * Math.max(0, Math.sin(t * 14))) * k
      c.flap = -0.25
    } else if (act === 'bathe') bathe(c)
    return act
  }

  const bathOf = (c: Creature) => {
    for (const bath of home.baths) if (apart(bath, c) < 1.2) return bath
    return null
  }

  const bird = (c: Creature, dt: number, sky: Sky, hero: Spot, heard: Heard) => {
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
    const meeting = meetings?.of(c) ?? null
    if (c.mode === 'perched') {
      c.tilt = 0
      const bath = flowers(c) === home.baths ? bathOf(c) : null
      const { aloft } = visitor(c)
      const act = birdHabit(c, dt, (name) => name === 'preen' || name === 'stretch' || name === 'sing' || name === 'cache' || (name === 'bathe' && !!bath && !meetings?.of(bath)))
      if (act === 'bathe' && bath && !meeting) meetings?.start('bath', c, bath)
      if (act !== 'bathe' && meeting?.kind === 'bath') meetings?.end(meeting)
      if (c.wait > 0 || act === 'bathe') return
      const ground = aloft ? flowers(c) : groundFor(sky)
      const back = pick(ground, hero, FLEE.bird * 1.4, c, 6) ?? pick(ground, hero, FLEE.bird * 1.4)
      if (back && apart(back, hero) >= FLEE.bird * 1.4) fly(c, aloft ? back : scatter(back), 3.5, 0.4)
      else c.wait = 2
      return
    }
    if (meeting?.phase === 'spring' || apart(c, hero) < FLEE.bird) {
      const from = meeting?.phase === 'spring' ? meeting.a : hero
      const perch = pick(perches(c), from, FLEE.bird * 1.5, c, 8) ?? pick(perches(c), from, FLEE.bird * 1.5)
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
    const ground = groundFor(sky)
    const act = birdHabit(c, dt, (name) => name === 'preen' || name === 'stretch' || (name === 'dust' && sky.wet < 0.05 && ground !== home.shelter))
    if (act !== 'still' || meeting) return
    c.tilt = 0.55 * Math.max(0, Math.sin(c.clock * 6 + c.seed * 9)) ** 4
    if (c.wait > 0) return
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

  // A hummingbird hovers at a flower with its bill in it, backs off a little and goes in again, then darts to the next
  // bloom; its wings hum.
  const hover = (c: Creature, sky: Sky, hero: Spot, heard: Heard) => {
    c.spread = 1
    c.flap = 0.35 + 0.45 * Math.sin(c.clock * 70)
    if (c.mode === 'flying' || c.mode === 'leaving') {
      c.tilt = 0
      if (!flight(c, sky)) return
      if (c.mode === 'leaving') return void (c.mode = 'away')
      c.mode = 'hover'
      c.wait = SIP.min + rand() * (SIP.max - SIP.min)
    }
    const s = c.seed * 6
    const back = SIP.reach * (0.5 + 0.5 * Math.sin(c.clock * 1.7 + s))
    c.x = c.to.x - Math.sin(c.heading) * back
    c.z = c.to.z - Math.cos(c.heading) * back
    c.y = c.to.y + SIP.above + 0.025 * Math.sin(c.clock * 4.3 + s)
    c.tilt = -0.5
    if (apart(c, hero) < HUM) heard.hum = true
    if (c.wait > 0) return
    const next = pick(flowers(c), hero, 0, c, 4)
    if (next) fly(c, next, 3 * pace(c), 0.3)
    else c.wait = SIP.min
  }

  // A bird on the rim of the bath ducks in and shakes its wings now and then.
  const bathe = (c: Creature) => {
    const splash = Math.sin(c.clock * 1.4 + c.seed * 9) > 0.55
    c.tilt = splash ? 0.4 : 0
    c.spread = splash ? 0.75 : FOLDED
    c.flap = splash ? 0.7 * Math.sin(c.clock * 34) : -0.25
  }

  // A moth circles its lamp, darts in at the light, or drifts out in a wider, slower loop.
  const moth = (c: Creature, dt: number, i: number) => {
    const lamp = home.lamps[i % home.lamps.length]
    if (!lamp) return void (c.mode = 'away')
    const act = habits(c, dt, () => true)
    const k = held(c.habit)
    const s = c.seed * 6
    const r = 0.32 + 0.08 * Math.sin(c.clock * 1.7 + s) + (act === 'dart' ? -0.18 : act === 'drift' ? 0.12 : 0) * k
    const a = c.clock * (2.2 + c.seed) * (i % 2 ? 1 : -1) + s
    c.x = lamp.x + Math.cos(a) * r
    c.z = lamp.z + Math.sin(a) * r
    c.y = lamp.y - 0.05 + 0.12 * Math.sin(c.clock * 2.3 + s) - 0.06 * (act === 'drift' ? k : 0)
    c.heading = a + (i % 2 ? 0 : Math.PI)
    c.flap = 0.1 + 0.9 * Math.abs(Math.sin(c.clock * 22 + s))
  }

  return {
    all,
    moment,
    outside,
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
    greet,
    // The keys of the visitors out now that are not yet in the guide, each once.
    strangers() {
      const keys = new Set<string>()
      for (const c of all) if (c.mode !== 'away' && c.mode !== 'leaving' && seen && !seen.has(visitor(c).key)) keys.add(visitor(c).key)
      return [...keys]
    },
    // `sees` says whether a creature is in view; out of view it keeps to its plainest habit.
    step(dt: number, sky: Sky, hero: Spot, heard: Heard, sees: (c: Creature) => boolean = () => true) {
      heard.flutter = false
      heard.hum = false
      heard.met = null
      heard.laid = null
      moment.month = sky.month
      outside.wet = sky.wet >= 0.05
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
        inView = sees(c)
        if (c.host) laying(c, sky, hero, heard)
        else if (c.kind === 'butterfly') butterfly(c, dt, sky, hero)
        else if (c.kind === 'bee') bee(c, dt, sky, hero, heard)
        else if (c.kind === 'bird' && visitor(c).hovers) hover(c, sky, hero, heard)
        else if (c.kind === 'bird') bird(c, dt, sky, hero, heard)
        else if (c.kind === 'mammal' || c.kind === 'amphibian') critter(c, dt, GAIT[c.kind], hero)
        else moth(c, dt, i)
        if (c.kind === 'moth' && c.mode === 'leaving' && c.shown === 0) {
          c.mode = 'away'
          c.host = null
        }
      }
    },
  }
}

export type Flock = ReturnType<typeof createFlock>
