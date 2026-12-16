import type { Rand } from '../world/plants/kit'
import type { Spot } from '../world/visitors'
import type { PlannedDecoration } from './farmPlan'
import { yawOf } from './turns'

// Hens roost at nightfall: "Roosting and finding a suitable roost in the evening is a natural behavior" (University of
// Maine Cooperative Extension poultry specialist, Bangor Daily News, 2021-11-07), and perches keep them off the floor
// "particularly as they roost at night" (Utah State University Extension, "Housing Backyard Chickens"). The farm sends
// them up the ramp once the real sun is this far below the horizon, in civil dusk, and lets them out when it climbs back.
export const ROOST_SUN = -3
// Housing keeps hens out of the rain (Utah State University Extension, "Housing Backyard Chickens"): while it really
// rains the flock keeps to the dry ground under the house, and a flock already in stays in.
export const WET = 0.05
export const PER_COOP = 4
// Hens are drawn for this many henhouses at most, so a row of them keeps the farm inside its draw budget.
export const MOST_COOPS = 2
const WALK = 0.32
const CLIMB = 0.2

// The henhouse's measures in its own frame, from `assets/decor/henhouse.py`: the open run the hens wander, the lane
// along the front of the ramp, the ramp's foot and top, the floor inside the pop-hole and the dry spots under the house.
const RUN = { x0: 0.3, x1: 1.28, z0: -0.78, z1: 0.38 }
const LANE = [{ x: 0.3, y: 0, z: 0.2 }, { x: -0.3, y: 0, z: 0.2 }]
const RAMP = [{ x: 0.32, y: 0, z: -0.2 }, { x: 0.1, y: 0.03, z: -0.2 }, { x: -0.42, y: 0.47, z: -0.2 }]
const INSIDE = { x: -0.62, y: 0.47, z: -0.2 }
const DRY = [-0.64, -0.82, -1, -1.17].map((x) => ({ x, y: 0, z: 0.47 }))
// Settled in a row along the front of the house, under its floor, the hens face out.
const OUT = 0

export type HenMode = 'walk' | 'peck' | 'stand' | 'settle' | 'in'
type Goal = 'free' | 'shelter' | 'roost'

export interface Hen {
  x: number
  y: number
  z: number
  heading: number
  mode: HenMode
  goal: Goal
  route: Spot[]
  wait: number
  time: number
  stride: number
  speed: number
  seed: number
}

export interface HenSky {
  night: boolean
  wet: boolean
}

export const henSky = (sun: { elevation: number } | undefined, precip: number): HenSky => ({
  night: (sun?.elevation ?? 90) < ROOST_SUN,
  wet: precip >= WET,
})

const ahead = (a: Spot, b: Spot) => Math.hypot(b.x - a.x, b.z - a.z)

// A flock of hens in one henhouse's frame, pure and stepped by the caller. Each wanders the run, pecking and looking
// about, until the sky changes what it wants: at dusk it walks up the ramp and goes in, in rain it settles in the dry
// under the house, and when the day is dry again it comes out. They go up or out one at a time.
export function createFlock(rand: Rand) {
  const inRun = (): Spot => ({ x: RUN.x0 + rand() * (RUN.x1 - RUN.x0), y: 0, z: RUN.z0 + rand() * (RUN.z1 - RUN.z0) })
  const hens: Hen[] = Array.from({ length: PER_COOP }, () => {
    const at = inRun()
    return { ...at, heading: rand() * Math.PI * 2, mode: 'stand', goal: 'free', route: [], wait: 0, time: rand() * 2, stride: 0, speed: 0, seed: rand() }
  })

  const routeTo = (hen: Hen, goal: Goal, order: number) => {
    const inside = hen.mode === 'in'
    const onRamp = !inside && hen.y > 0.01
    const sheltered = !inside && !onRamp && hen.x < LANE[1].x
    const out = inside ? [RAMP[2], RAMP[1], RAMP[0]] : onRamp ? [RAMP[1], RAMP[0]] : sheltered ? [LANE[1], LANE[0]] : []
    hen.goal = goal
    hen.wait = order * (goal === 'roost' ? 1.6 : 2.4) + rand() * 0.6
    if (goal === 'roost') hen.route = onRamp ? [RAMP[2], INSIDE] : [...(sheltered ? [LANE[1], LANE[0]] : []), ...RAMP, INSIDE]
    else if (goal === 'shelter') hen.route = [...out, ...(sheltered ? [] : LANE), DRY[hens.indexOf(hen)]]
    else hen.route = [...out, inRun()]
    if (hen.mode === 'walk') hen.mode = 'stand'
  }

  const next = (hen: Hen) => {
    const pick = rand()
    if (pick < 0.55) {
      hen.mode = 'peck'
      hen.time = 2 + rand() * 4
    } else if (pick < 0.8) hen.route = [inRun()]
    else {
      hen.mode = 'stand'
      hen.time = 1 + rand() * 3
    }
  }

  const arrive = (hen: Hen) => {
    if (hen.goal === 'roost') hen.mode = 'in'
    else if (hen.goal === 'shelter') {
      hen.mode = 'settle'
      hen.heading = OUT
    } else {
      hen.mode = 'stand'
      hen.time = 0.5 + rand()
    }
  }

  const walk = (hen: Hen, dt: number) => {
    const to = hen.route[0]
    const climbing = Math.abs(to.y - hen.y) > 0.01
    const speed = climbing ? CLIMB : WALK
    const left = ahead(hen, to)
    const step = Math.min(left, speed * dt)
    hen.mode = 'walk'
    hen.speed = speed
    hen.stride += step
    if (left > 1e-4) {
      hen.heading = Math.atan2(to.x - hen.x, to.z - hen.z)
      hen.x += ((to.x - hen.x) * step) / left
      hen.z += ((to.z - hen.z) * step) / left
      hen.y += ((to.y - hen.y) * step) / left
    }
    if (left - step < 1e-4) {
      Object.assign(hen, { x: to.x, y: to.y, z: to.z })
      hen.route.shift()
      if (!hen.route.length) arrive(hen)
    }
  }

  return {
    hens,
    step(dt: number, sky: HenSky) {
      const want: Goal = sky.night ? 'roost' : sky.wet ? 'shelter' : 'free'
      let order = 0
      for (const hen of hens) {
        if (hen.goal !== want && !(hen.mode === 'in' && want === 'shelter')) routeTo(hen, want, order++)
        if (hen.mode === 'in' && !hen.route.length) continue
        if (hen.wait > 0) {
          hen.wait -= dt
          continue
        }
        if (hen.route.length) walk(hen, dt)
        else if (hen.mode === 'peck' || hen.mode === 'stand') {
          hen.time -= dt
          if (hen.time <= 0) next(hen)
        }
      }
    },
  }
}

export type Flock = ReturnType<typeof createFlock>

export interface Coop {
  x: number
  z: number
  yaw: number
}

export const coops = (decorations: Pick<PlannedDecoration, 'key' | 'x' | 'z' | 'turns'>[]): Coop[] =>
  decorations
    .filter(({ key }) => key === 'henhouse')
    .slice(0, MOST_COOPS)
    .map(({ x, z, turns }) => ({ x, z, yaw: yawOf(turns) }))

// A point in a henhouse's frame where it stands on the farm, turned as the henhouse is.
export const onFarm = ({ x, z, yaw }: Coop, p: Spot): Spot => ({
  x: x + p.x * Math.cos(yaw) + p.z * Math.sin(yaw),
  y: p.y,
  z: z - p.x * Math.sin(yaw) + p.z * Math.cos(yaw),
})
