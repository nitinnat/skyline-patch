import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import { server } from '../test/handlers'
import { heroFiles } from '../test/hero'
import { serveModels } from '../test/models'
import { buildHero } from '../world'
import { gait } from '../world/heroAnim'
import { HERO_SCALE, legStep, STEP_S } from './heroWalker'

beforeEach(() => serveModels('models/hero/'))

const leg = (steps: number) => Array.from({ length: steps }, (_, x) => ({ x, y: 0 }))

test.each([
  [10, 0.2],
  [20, 0.12],
  [30, 0.1],
  [60, 0.08],
  [200, 0.08],
])('a round leg of %i steps is walked at %f s a step', (steps, seconds) => {
  expect(legStep(leg(steps))).toBeCloseTo(seconds)
})

// The toe he pushes off from, in his foot's own frame.
const TOE = new THREE.Vector3(0, -0.065, 0.15)

test.each(Object.entries(STEP_S))('at a %s a planted foot stays where it was put, and each footfall is the ground he covered since the last', async (_pace, stepS) => {
  server.use(heroFiles())
  const hero = await buildHero({ outfit: 'everyday', beard: true })
  hero.object.scale.setScalar(HERO_SCALE)
  const feet = ['foot-1', 'foot1'].map((name) => hero.object.getObjectByName(name) ?? new THREE.Object3D())
  const speed = 1 / stepS
  const dt = 1 / 960
  hero.play('walk')
  for (let k = 0; k < 480; k++) hero.update(dt, speed)

  const planted: (number[] | null)[] = [null, null]
  const lifted = [false, false]
  const footfalls: { at: number; ground: number }[] = []
  const slips: number[] = []
  for (let k = 0; k < 960 * 3; k++) {
    hero.object.position.z += speed * dt
    hero.update(dt, speed)
    hero.object.updateMatrixWorld(true)
    feet.forEach((foot, side) => {
      const toe = foot.localToWorld(TOE.clone())
      const down = planted[side]
      if (toe.y >= 1e-3) lifted[side] = true
      if (!lifted[side]) return
      if (toe.y < 1e-3) {
        if (down) down.push(toe.z)
        else {
          planted[side] = [toe.z]
          footfalls.push({ at: toe.z, ground: hero.object.position.z })
        }
      } else if (down) {
        slips.push(Math.max(...down) - Math.min(...down))
        planted[side] = null
      }
    })
  }

  const step = gait(speed / HERO_SCALE).step * HERO_SCALE
  expect(slips.length).toBeGreaterThan(5)
  expect(Math.max(...slips), 'a planted toe moves less than a hundredth of a step').toBeLessThan(step / 100)
  for (let k = 1; k < footfalls.length; k++) {
    const travelled = footfalls[k].ground - footfalls[k - 1].ground
    expect(footfalls[k].at - footfalls[k - 1].at, 'foot travel a step is the ground covered').toBeCloseTo(travelled, 1)
    expect(Math.abs(travelled - step)).toBeLessThan(step / 40)
  }
})

// The lookout bench's seat top, as `assets/landscaping/lookout_bench.py` builds it.
const SEAT_TOP = 0.575

test('sitting, his feet rest flat on the ground and his hips sit just over a lookout bench seat', async () => {
  server.use(heroFiles())
  const hero = await buildHero({ outfit: 'everyday', beard: true })
  hero.object.scale.setScalar(HERO_SCALE)
  hero.play('sit')
  for (let k = 0; k < 60; k++) hero.update(1 / 60)
  hero.object.updateMatrixWorld(true)
  const world = (name: string, local = new THREE.Vector3()) => (hero.object.getObjectByName(name) ?? new THREE.Object3D()).localToWorld(local)

  for (const foot of ['foot-1', 'foot1']) expect(Math.abs(world(foot, TOE.clone()).y), foot).toBeLessThan(0.04)
  for (const thigh of ['thigh-1', 'thigh1']) expect(world(thigh).y - SEAT_TOP, thigh).toBeGreaterThan(0.03)
  for (const thigh of ['thigh-1', 'thigh1']) expect(world(thigh).y - SEAT_TOP, thigh).toBeLessThan(0.16)
})
