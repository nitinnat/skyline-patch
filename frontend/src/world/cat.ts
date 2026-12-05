import type { Spot } from './flock'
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

export type CatMode = 'walk' | 'sit' | 'nap' | 'stretch' | 'loaf'
type Plan = 'day' | 'night' | 'shelter'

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
}

export const PACE = { walk: 0.42, trot: 0.8 }
export const SIT = { min: 7, max: 16 }
export const NAP = { min: 25, max: 60 }
export const STRETCH = 1.8
const NOTICE = 2.6
const GREET = 1.4
const TURN = 3.2
const REACH = 9
const NOOK = 0.3
export const BLINK = 0.15
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

// The farm cat, pure and stepped by the caller. By day it wanders between sunny spots, sitting a while and sometimes
// curling up for a nap, and it stretches when it gets up. At night it sleeps on the porch, and rain sends it there at a
// trot to sit tucked up until the rain stops. It turns its head to the gardener when he comes near and greets him once
// as he arrives. Nothing is allocated per step.
export function createCat(home: CatHome, rand: Rand) {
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
  }

  const settle = (mode: CatMode) => {
    cat.mode = mode
    cat.time = 0
    cat.wait = mode === 'nap' ? NAP.min + rand() * (NAP.max - NAP.min) : mode === 'sit' ? SIT.min + rand() * (SIT.max - SIT.min) : STRETCH
  }

  const goTo = (to: Spot, then: CatMode) => {
    const path = home.route(cat, to)
    if (!path) return settle(then)
    cat.path = path
    cat.step = 0
    cat.then = then
    cat.face = (rand() - 0.5) * 1.6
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

  const replan = (plan: Plan) => {
    cat.plan = plan
    if (plan === 'day') return cat.mode === 'walk' ? wander() : settle('stretch')
    goTo(home.porch, plan === 'night' ? 'nap' : 'loaf')
  }

  const walk = (dt: number, plan: Plan) => {
    const to = cat.path[cat.step]
    const dx = to.x - cat.x
    const dz = to.z - cat.z
    const far = Math.hypot(dx, dz)
    const last = cat.step === cat.path.length - 1
    if (far < (last ? 0.05 : 0.18)) {
      if (!last) return void cat.step++
      cat.speed = 0
      const turn = wrap(cat.face - cat.heading)
      cat.heading += Math.sign(turn) * Math.min(Math.abs(turn), TURN * 0.6 * dt)
      cat.stride += dt * Math.abs(turn) * 0.9
      if (Math.abs(turn) < 0.05) settle(cat.then)
      return
    }
    const turn = wrap(Math.atan2(dx, dz) - cat.heading)
    cat.heading += Math.sign(turn) * Math.min(Math.abs(turn), TURN * dt)
    const pace = plan === 'shelter' ? PACE.trot : PACE.walk
    const want = pace * Math.max(0.15, Math.cos(turn)) * (last ? Math.min(1, far / 0.35 + 0.25) : 1)
    cat.speed += (want - cat.speed) * Math.min(1, dt * 4)
    const move = Math.min(far, cat.speed * dt)
    cat.x += Math.sin(cat.heading) * move
    cat.z += Math.cos(cat.heading) * move
    cat.stride += move
  }

  return {
    cat,
    step(dt: number, sky: CatSky, hero: Spot) {
      cat.heard = false
      cat.time += dt
      cat.wait -= dt
      cat.blink -= dt
      cat.glance -= dt
      const plan: Plan = sky.wet >= 0.05 ? 'shelter' : sky.dark >= 0.5 ? 'night' : 'day'
      if (plan !== cat.plan) replan(plan)
      const near = Math.hypot(hero.x - cat.x, hero.z - cat.z)
      if (cat.mode === 'walk') walk(dt, plan)
      else if (cat.mode === 'stretch') {
        if (cat.wait <= 0) plan === 'day' ? wander() : goTo(home.porch, plan === 'night' ? 'nap' : 'loaf')
      } else if (cat.wait <= 0 && plan === 'day') {
        if (cat.mode === 'sit' && rand() < 0.5) settle('nap')
        else if (cat.mode === 'sit') wander()
        else settle('stretch')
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
  }
}

export type FarmCat = ReturnType<typeof createCat>
