import type * as THREE from 'three'
import type { FarmOut } from '../api/types'
import { type FireflyHabitat, fireflies } from '../world/fireflies'
import { createFireflySwarm } from '../world/fireflySwarm'
import { sunsetBefore } from '../world/sun'
import { FIREFLY_VISITOR, type Spot } from '../world/visitors'
import { type Point, within } from './grid'
import { type Meadows, meadowPhase } from './meadowPlot'

// How often the swarm asks again who is out, in seconds of play.
const ASK_EVERY = 20
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]
const middle = (x: number, y: number): Spot => ({ x: x + 0.5, y: 0, z: y + 0.5 })

// Where on his own land fireflies rise: his open `grass`, the long grass along each mown trail and every tile of a sown
// meadow that has come up; and where his lamps are lit.
export function fireflyHabitat(farm: FarmOut, { plots, today }: Meadows, grass: Point[], lamps: Spot[]): FireflyHabitat {
  const owned = farm.land.filter(({ owned }) => owned)
  const edges = owned.flatMap(({ rect, trail }) => {
    const mown = new Set(trail.map(([x, y]) => `${x},${y}`))
    const beside = new Map<string, Spot>()
    for (const [x, y] of trail)
      for (const [dx, dy] of SIDES) {
        const at = { x: x + dx, y: y + dy }
        if (!mown.has(`${at.x},${at.y}`) && within(rect, at)) beside.set(`${at.x},${at.y}`, middle(at.x, at.y))
      }
    return [...beside.values()]
  })
  const sown = plots.flatMap(({ plot_key, future, sown_on }) => {
    const rect = owned.find(({ key }) => key === plot_key)?.rect
    return rect && future === 'meadow' && sown_on && meadowPhase(sown_on, today) !== 'sown' ? [rect] : []
  })
  const meadow = sown.flatMap((rect) => Array.from({ length: rect.w * rect.h }, (_, i) => middle(rect.x + (i % rect.w), rect.y + Math.floor(i / rect.w))))
  const lawn = grass.filter((at) => !sown.some((rect) => within(rect, at))).map(({ x, y }) => middle(x, y))
  return { grass: lawn, edges, meadow, lamps }
}

// The farm's evening fireflies: who is out is asked of `fireflies` now and then from the real clock, the garden's own
// sunset and the rain, and the swarm flashes every frame. Walking up to it meets the firefly once, if not yet in the guide.
export function createFireflyField(scene: THREE.Object3D, where: { latitude: number; longitude: number } | null, scale: number) {
  const swarm = createFireflySwarm(scale)
  scene.add(swarm.points)
  let habitat: FireflyHabitat = { grass: [], edges: [], meadow: [], lamps: [] }
  let region: string | null = null
  let known: Set<string> | null = null
  let asked = -Infinity
  let raining = false

  const ask = (time: number) => {
    asked = time
    const now = new Date()
    swarm.settle(where ? fireflies(now, sunsetBefore(where.latitude, where.longitude, now), raining, region, habitat) : [])
  }

  return {
    inhabit(next: FireflyHabitat, nextRegion: string | null) {
      habitat = next
      region = nextRegion
      asked = -Infinity
    },
    know(keys: string[]) {
      known = new Set(keys)
    },
    // Steps the swarm; true the moment he first meets it.
    tick(time: number, { dark, wet, hero }: { dark: number; wet: number; hero: Spot }) {
      if (wet >= 0.05 !== raining) {
        raining = wet >= 0.05
        asked = -Infinity
      }
      if (time - asked > ASK_EVERY) ask(time)
      if (!swarm.count()) return false
      const near = swarm.step(time, dark, hero)
      if (!near || !known || known.has(FIREFLY_VISITOR.key)) return false
      known.add(FIREFLY_VISITOR.key)
      return true
    },
    brightest: swarm.brightest,
    dispose: swarm.dispose,
  }
}
