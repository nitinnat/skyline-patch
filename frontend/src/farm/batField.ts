import type * as THREE from 'three'
import { batsOut } from '../world/bats'
import { createBatFlight } from '../world/batFlight'
import { sunsetBefore } from '../world/sun'
import type { Spot } from '../world/visitors'

// How often the farm asks again which bats are out, in seconds of play, and how far back a night's sunset can be.
const ASK_EVERY = 20
const LONGEST_NIGHT = 16 * 60

// The farm's bats: which are out is asked of `batsOut` now and then from the real clock, the garden's own sunset, the
// hour's temperature and the rain. The big brown bat hunts over his pond, or the lawn before the cottage if he has none,
// and the red bat over that lawn. Walking near one not yet in the guide meets it.
export function createBatField(scene: THREE.Object3D, where: { latitude: number; longitude: number } | null, scale: number) {
  const flight = createBatFlight(scale)
  scene.add(flight.group)
  let homes: Record<'low' | 'high', Spot[]> = { low: [], high: [] }
  let region: string | null = null
  let temperature: number | null = null
  let known: Set<string> | null = null
  let asked = -Infinity
  let raining = false

  const ask = (time: number) => {
    asked = time
    const now = new Date()
    const sunset = where && sunsetBefore(where.latitude, where.longitude, now, LONGEST_NIGHT)
    flight.settle(batsOut(now, sunset, temperature, raining, region), homes)
  }

  return {
    inhabit(ponds: Spot[], lawn: Spot, nextRegion: string | null) {
      homes = { low: ponds.length ? ponds : [lawn], high: [lawn] }
      region = nextRegion
      asked = -Infinity
    },
    feel(temperatureF: number | null) {
      temperature = temperatureF
      asked = -Infinity
    },
    know(keys: string[]) {
      known = new Set(keys)
    },
    // Moves the bats; the key of one he has just met.
    tick(time: number, dt: number, { wet, hero }: { wet: number; hero: Spot }) {
      if (wet >= 0.05 !== raining) {
        raining = wet >= 0.05
        asked = -Infinity
      }
      if (time - asked > ASK_EVERY) ask(time)
      const met = flight.step(time, dt, hero, known)
      if (met) known?.add(met)
      return met
    },
    at: flight.at,
    dispose: flight.dispose,
  }
}
