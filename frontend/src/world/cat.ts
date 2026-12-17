import { type Act, createHabit, type Meeting, type Meetings } from './behaviour'
import { type Creature, FLEE, type Spot } from './flock'
import type { Rand } from './plants/kit'

// Where the cat lives: sunny spots to lie in by day, the porch where it sleeps at night and sits out the rain, a nook
// it naps in by day once the cottage has a porch, and a way round the farm between two places (the waypoints end at
// the place itself).
export interface CatHome {
  sunny: Spot[]
  porch: Spot
  nook?: Spot
  route: (from: { x: number; z: number }, to: Spot) => Spot[] | null
}

export interface CatSky {
  dark: number
  wet: number
}

export type CatMode = 'walk' | 'sit' | 'nap' | 'stretch' | 'loaf' | 'groom' | 'roll' | 'stalk' | 'crouch' | 'pounce' | 'swat'
type Plan = 'day' | 'night' | 'shelter'

// The birds and butterflies about the farm, and the meetings it has with them.
export interface Wild {
  creatures: Creature[]
  meetings: Meetings
}

export interface Cat {
  mode: CatMode
  plan: Plan
  then: CatMode
  x: number
  z: number
  heading: number
  face: number
  speed: number
  stride: number
  time: number
  wait: number
  look: number
  glance: number
  blink: number
  slowBlink: number
  greeted: boolean
  heard: boolean
  path: Spot[]
  step: number
  meeting: Meeting | null
  prey: Creature | null
  // Seconds left of the belly rub it is being given.
  rub: number
}

export interface Post {
  at: Spot
  face: number
}

export const PACE = { walk: 0.42, trot: 0.8 }
export const SIT = { min: 7, max: 16 }
export const NAP = { min: 25, max: 60 }
export const STRETCH = 1.8
export const STALK = 0.2
// How close it creeps before it springs at a bird or swats at a butterfly, how long it crouches with its back end
// wiggling, how long the spring and the swat take, and when in the swat its paw is up.
export const SPRING = 0.85
const SWAT_REACH = 0.5
export const CROUCH = 1.2
export const POUNCE = { seconds: 0.45, speed: 1.9 }
export const SWAT = { seconds: 2.4, up: 0.45 }
// How far it goes after something, and how close the gardener must be to rub its belly, in tiles.
const HUNT = 5
export const RUB_REACH = 1.4
export const RUB = 2.6

type CatAct = 'sit' | 'wander' | 'nap' | 'groom' | 'roll' | 'chase' | 'swat'
// What it does by day once it has sat, groomed or rolled a while. It chases a bird feeding on the ground, or swats at
// a butterfly that settles near it, only when one is there.
export const CAT_ACTS: readonly Act<CatAct>[] = [
  { name: 'sit', weight: 1.5, cooldown: 0, seconds: [SIT.min, SIT.max] },
  { name: 'wander', weight: 3, cooldown: 0, seconds: [0, 0] },
  { name: 'nap', weight: 1.5, cooldown: 90, seconds: [NAP.min, NAP.max] },
  { name: 'groom', weight: 1.5, cooldown: 40, seconds: [5, 9] },
  { name: 'roll', weight: 1, cooldown: 80, seconds: [7, 12] },
  { name: 'chase', weight: 3, cooldown: 50, seconds: [30, 30] },
  { name: 'swat', weight: 2, cooldown: 40, seconds: [12, 12] },
]
const NOTICE = 2.6
const GREET = 1.4
const BESIDE = 0.7
const TURN = 3.2
const REACH = 9
const NOOK = 0.3
export const BLINK = 0.15
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

// The farm cat, pure and stepped by the caller. By day it wanders between sunny spots, sitting a while, curling up for
// a nap, grooming or rolling on its back, and it stretches when it gets up; it stalks a bird feeding on the ground and
// springs at it, or swats at a butterfly, and the other always gets away. At night it sleeps on the porch, and rain
// sends it there at a trot to sit tucked up until the rain stops. It turns its head to the gardener when he comes near
// and greets him once as he arrives. Out of view it only sits, naps and wanders. Nothing is allocated per step.
export function createCat(home: CatHome, rand: Rand, wild: Wild | null = null) {
  const habit = createHabit(CAT_ACTS, rand)
  // Where it sits out the morning, proud, after a night it caught the shed's mouse.
  let post: Post | null = null
  const start = home.sunny[Math.floor(rand() * home.sunny.length)] ?? home.porch
  const cat: Cat = {
    mode: 'sit',
    plan: 'day',
    then: 'sit',
    x: start.x,
    z: start.z,
    heading: 0,
    face: 0,
    speed: 0,
    stride: 0,
    time: 0,
    wait: SIT.min,
    look: 0,
    glance: 0,
    blink: 2,
    slowBlink: 0,
    greeted: false,
    heard: false,
    path: [],
    step: 0,
    meeting: null,
    prey: null,
    rub: 0,
  }

  const settle = (mode: CatMode, wait?: number) => {
    cat.mode = mode
    cat.time = 0
    cat.wait = wait ?? (mode === 'nap' ? NAP.min + rand() * (NAP.max - NAP.min) : mode === 'sit' ? SIT.min + rand() * (SIT.max - SIT.min) : STRETCH)
  }

  const quarry = (act: 'chase' | 'swat', hero: Spot) => {
    for (const c of wild?.creatures ?? []) {
      if (c.shown < 1 || wild?.meetings.of(c)) continue
      const far = Math.hypot(c.x - cat.x, c.z - cat.z)
      if (act === 'chase' && c.kind === 'bird' && c.mode === 'ground' && far > 1.5 && far < HUNT && Math.hypot(c.x - hero.x, c.z - hero.z) > FLEE.bird * 1.6) return c
      if (act === 'swat' && c.kind === 'butterfly' && c.mode === 'settled' && !c.host && far < HUNT * 0.6 && c.y < 0.9) return c
    }
    return null
  }

  const letGo = (phase: 'over' | 'gone' = 'gone') => {
    if (cat.meeting) wild?.meetings.end(cat.meeting, phase)
    cat.meeting = null
    cat.prey = null
  }

  const stalk = (prey: Creature) => {
    const path = home.route(cat, prey)
    if (!path) {
      letGo()
      return settle('sit')
    }
    cat.path = path
    cat.step = 0
    cat.mode = 'stalk'
  }

  const hunt = (act: 'chase' | 'swat', hero: Spot) => {
    const prey = quarry(act, hero)
    cat.meeting = prey && (wild?.meetings.start(act, cat, prey) ?? null)
    if (!prey || !cat.meeting) return settle('sit')
    cat.prey = prey
    cat.wait = habit.left
    cat.time = 0
    stalk(prey)
  }

  const goTo = (to: Spot, then: CatMode, face = (rand() - 0.5) * 1.6) => {
    const path = home.route(cat, to)
    if (!path) return settle(then)
    cat.path = path
    cat.step = 0
    cat.then = then
    cat.face = face
    cat.mode = 'walk'
    cat.time = 0
  }

  const wander = () => {
    if (home.nook && rand() < NOOK) return goTo(home.nook, 'nap')
    let best: Spot | null = null
    for (let k = 0; k < 12 && home.sunny.length; k++) {
      const spot = home.sunny[Math.floor(rand() * home.sunny.length)]
      const far = Math.hypot(spot.x - cat.x, spot.z - cat.z)
      if (far > 1.5 && far < REACH) {
        best = spot
        break
      }
      if (!best || far > 1.5) best = spot
    }
    if (best) goTo(best, 'sit')
    else settle('sit')
  }

  // Back to its post, or on about its day.
  const rove = () => {
    if (!post) return wander()
    if (Math.hypot(post.at.x - cat.x, post.at.z - cat.z) > 0.1) return goTo(post.at, 'sit', post.face)
    settle('sit')
  }

  const next = (hero: Spot, seen: boolean) => {
    if (post) return rove()
    const act = habit.pick((name) =>
      name === 'chase' || name === 'swat' ? seen && quarry(name, hero) !== null : seen || name === 'wander' || name === 'nap',
    )
    if (act === 'wander') return wander()
    if (act === 'chase' || act === 'swat') return hunt(act, hero)
    settle(act, habit.left)
  }

  const replan = (plan: Plan) => {
    letGo()
    cat.plan = plan
    if (plan === 'day') return cat.mode === 'walk' ? rove() : settle('stretch')
    goTo(home.porch, plan === 'night' ? 'nap' : 'loaf')
  }

  const face = (dt: number, toward: number) => {
    const turn = wrap(toward - cat.heading)
    cat.heading += Math.sign(turn) * Math.min(Math.abs(turn), TURN * 0.6 * dt)
    cat.stride += dt * Math.abs(turn) * 0.9
    return Math.abs(turn) < 0.05
  }

  // Along its path at `pace`; true once it is at the end.
  const walk = (dt: number, pace: number) => {
    const to = cat.path[cat.step]
    const dx = to.x - cat.x
    const dz = to.z - cat.z
    const far = Math.hypot(dx, dz)
    const last = cat.step === cat.path.length - 1
    if (far < (last ? 0.05 : 0.18)) {
      if (!last) cat.step++
      else cat.speed = 0
      return last
    }
    const turn = wrap(Math.atan2(dx, dz) - cat.heading)
    cat.heading += Math.sign(turn) * Math.min(Math.abs(turn), TURN * dt)
    const want = pace * Math.max(0.15, Math.cos(turn)) * (last ? Math.min(1, far / 0.35 + 0.25) : 1)
    cat.speed += (want - cat.speed) * Math.min(1, dt * 4)
    const move = Math.min(far, cat.speed * dt)
    cat.x += Math.sin(cat.heading) * move
    cat.z += Math.cos(cat.heading) * move
    cat.stride += move
    return false
  }

  // Creeping up on its quarry, crouched with its back end wiggling, springing, or swatting; it gives up when the
  // other leaves first or it has been at it too long.
  const hunting = (dt: number) => {
    const prey = cat.prey
    const meeting = cat.meeting
    if (!prey || !meeting) return settle('sit')
    const toward = Math.atan2(prey.x - cat.x, prey.z - cat.z)
    const far = Math.hypot(prey.x - cat.x, prey.z - cat.z)
    if (cat.mode === 'pounce') {
      const p = Math.min(1, cat.time / POUNCE.seconds)
      cat.speed = POUNCE.speed * Math.sin(Math.PI * p)
      const move = cat.speed * dt
      cat.x += Math.sin(cat.heading) * move
      cat.z += Math.cos(cat.heading) * move
      cat.stride += move
      if (p < 1) return
      letGo('over')
      cat.speed = 0
      return settle('sit', SIT.min)
    }
    if (cat.mode === 'swat') {
      cat.look = wrap(toward - cat.heading)
      if (cat.time >= SWAT.up && meeting.phase === 'stalk') meeting.phase = 'spring'
      if (cat.time < SWAT.seconds) return
      letGo('over')
      return settle('sit', SIT.min)
    }
    if (meeting.phase === 'gone' || cat.wait <= 0) {
      letGo()
      cat.speed = 0
      return settle('sit', SIT.min)
    }
    if (cat.mode === 'crouch') {
      face(dt, toward)
      if (cat.time < CROUCH) return
      meeting.phase = 'spring'
      cat.heading = toward
      cat.mode = 'pounce'
      cat.time = 0
      return
    }
    if (far < (meeting.kind === 'swat' ? SWAT_REACH : SPRING)) {
      cat.speed = 0
      cat.mode = meeting.kind === 'swat' ? 'swat' : 'crouch'
      cat.time = 0
      return
    }
    if (walk(dt, STALK)) stalk(prey)
  }

  return {
    cat,
    // `seen` is whether the cat is in view; out of it, it keeps to sitting, napping and wandering.
    step(dt: number, sky: CatSky, hero: Spot, seen = true) {
      cat.heard = false
      cat.time += dt
      cat.wait -= dt
      cat.blink -= dt
      cat.glance -= dt
      cat.rub = Math.max(0, cat.rub - dt)
      habit.step(dt)
      const plan: Plan = sky.wet >= 0.05 ? 'shelter' : sky.dark >= 0.5 ? 'night' : 'day'
      if (plan !== cat.plan) replan(plan)
      const near = Math.hypot(hero.x - cat.x, hero.z - cat.z)
      if (cat.mode === 'walk') {
        if (walk(dt, plan === 'shelter' ? PACE.trot : PACE.walk) && face(dt, cat.face)) settle(cat.then)
      } else if (cat.mode === 'stalk' || cat.mode === 'crouch' || cat.mode === 'pounce' || cat.mode === 'swat') hunting(dt)
      else if (cat.mode === 'stretch') {
        if (cat.wait <= 0) plan === 'day' ? rove() : goTo(home.porch, plan === 'night' ? 'nap' : 'loaf')
      } else if (cat.wait <= 0 && plan === 'day') {
        if (cat.mode === 'nap') settle('stretch')
        else next(hero, seen)
      }
      const awake = cat.mode === 'sit' || cat.mode === 'loaf'
      if (near > NOTICE + 1) cat.greeted = false
      if (awake && near < NOTICE) {
        cat.look = wrap(Math.atan2(hero.x - cat.x, hero.z - cat.z) - cat.heading)
        if (near < GREET && !cat.greeted) {
          cat.greeted = true
          cat.heard = cat.mode === 'sit'
          cat.slowBlink = 1.4
        }
      } else if (awake && cat.glance <= 0) {
        cat.look = (rand() - 0.5) * 1.8
        cat.glance = 3 + rand() * 5
      } else if (!awake) cat.look = 0
      cat.slowBlink = Math.max(0, cat.slowBlink - dt)
      if (cat.blink < -BLINK) cat.blink = 2.5 + rand() * 4
    },
    // He calls it: awake by day and within `reach`, it leaves whatever it was at and walks over to sit beside him,
    // facing him, and greets him with a mew and a slow blink as it arrives. Asleep, on its back or sheltering, it
    // stays put.
    call(hero: Spot, reach: number) {
      const far = Math.hypot(hero.x - cat.x, hero.z - cat.z)
      if (cat.plan !== 'day' || cat.mode === 'nap' || cat.mode === 'roll' || far > reach) return false
      letGo()
      cat.greeted = false
      if (far < GREET) {
        settle('sit')
        return true
      }
      const by = { x: hero.x + ((cat.x - hero.x) / far) * BESIDE, y: 0, z: hero.z + ((cat.z - hero.z) / far) * BESIDE }
      goTo(by, 'sit', Math.atan2(hero.x - by.x, hero.z - by.z))
      return true
    },
    // It keeps to `at` by day, sitting up facing `face`, until it is given null; called away, it comes back when it
    // has sat with him a while. `already` finds it there, as when the farm opens on the hour it keeps to it.
    keep(at: Post | null, already = false) {
      const moved = at !== null && (post === null || Math.hypot(at.at.x - post.at.x, at.at.z - post.at.z) > 0.1)
      post = at
      if (at && already) {
        letGo()
        cat.x = at.at.x
        cat.z = at.at.z
        cat.heading = at.face
        settle('sit')
      } else if (moved && cat.plan === 'day' && cat.mode !== 'roll' && cat.mode !== 'nap') {
        letGo()
        rove()
      }
    },
    // The gardener rubs its belly if it is rolled over on its back and he is beside it.
    rub(hero: Spot) {
      if (cat.mode !== 'roll' || Math.hypot(hero.x - cat.x, hero.z - cat.z) > RUB_REACH) return false
      cat.rub = RUB
      cat.wait = Math.max(cat.wait, RUB + 2)
      return true
    },
  }
}

export type FarmCat = ReturnType<typeof createCat>
