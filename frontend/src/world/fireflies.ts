import { hash, rng } from './plants/kit'
import type { Spot } from './visitors'

// The common eastern firefly, Photinus pyralis, as the farm shows it. Each rule carries where it comes from; anything
// no source gave (a temperature for flight, a distance from a light) is not a rule here.
export const FIREFLY = {
  // June and July are the prime months for firefly watching (UGA Extension).
  months: { value: [6, 7], source: 'https://site.extension.uga.edu/forsyth/?p=1801' },
  // In open fields males begin flashing as late as 11 minutes after sunset and go on for about 90 minutes (LSU AgCenter).
  window: { value: { from: 11, to: 101 }, source: 'https://www.lsuagcenter.com/profiles/bneely/articles/page1587050468972' },
  // A single yellow J-shaped flash lasting 0.6 to 0.8 seconds, repeated every five to seven seconds (USA-NPN).
  flash: { value: { length: 0.7, every: [5, 7] }, source: 'https://mynpn.usanpn.org/npnapps/species/Photinus/pyralis' },
  // Throughout the United States east of the Rocky Mountains (Animal Diversity Web), which takes in these regions of
  // the restoration map and none west of them.
  range: {
    value: ['northeast', 'southeast', 'midwest', 'great_plains'],
    source: 'https://animaldiversity.org/accounts/Photinus_pyralis/',
  },
  // Larvae live in moist soil and leaf litter and mowing harms them (Xerces Society); the adults keep to damp soil and
  // long grasses in meadows and fields (https://en.wikipedia.org/wiki/Photinus_pyralis).
  habitat: { value: { grass: 1, edge: 2, meadow: 3 }, source: 'https://www.xerces.org/blog/conserving-jewels-of-night' },
  // Dusk- and night-active fireflies need darkness to signal to each other, and outdoor lighting disrupts their
  // courtship (Xerces Society; LSU AgCenter). No source gives a distance, so it is the pool of light a lamp casts here.
  dark: { value: { lit: 2 }, source: 'https://www.xerces.org/endangered-species/fireflies/how-you-can-help' },
}

// Where fireflies can rise on the farm: his open grass, the mown trails' edges, his sown meadows, and his lamps.
export interface FireflyHabitat {
  grass: Spot[]
  edges: Spot[]
  meadow: Spot[]
  lamps: Spot[]
}

// The most the farm shows, and one firefly for every few tiles of open grass, more over edges and meadow.
export const MOST = 160
const PER_GRASS = 0.3
const MINUTE = 60000

const away = (spot: Spot, lamps: Spot[]) => lamps.every((lamp) => Math.hypot(spot.x - lamp.x, spot.z - lamp.z) > FIREFLY.dark.value.lit)

// The fireflies out over the farm now: none outside their months, their hours after sunset, their range or in rain,
// which keeps every small flier on the farm in. Otherwise each spot clear of a lit lamp draws them by its habitat, and
// the evening's draw of spots is the same however often it is asked.
export function fireflies(now: Date, sunset: Date | null, rainNow: boolean, region: string | null, habitat: FireflyHabitat): Spot[] {
  if (!sunset || rainNow || !region || !FIREFLY.range.value.includes(region)) return []
  if (!FIREFLY.months.value.includes(now.getMonth() + 1)) return []
  const after = (now.getTime() - sunset.getTime()) / MINUTE
  if (after < FIREFLY.window.value.from || after > FIREFLY.window.value.to) return []
  const { grass, edge, meadow } = FIREFLY.habitat.value
  const spots = [
    ...habitat.grass.map((spot) => ({ spot, weight: grass })),
    ...habitat.edges.map((spot) => ({ spot, weight: edge })),
    ...habitat.meadow.map((spot) => ({ spot, weight: meadow })),
  ].filter(({ spot }) => away(spot, habitat.lamps))
  let total = 0
  for (const { weight } of spots) total += weight
  const count = Math.min(MOST, Math.round(total * PER_GRASS))
  const random = rng(hash(`fireflies:${sunset.toDateString()}`))
  return Array.from({ length: count }, () => {
    let left = random() * total
    for (const { spot, weight } of spots) if ((left -= weight) < 0) return spot
    return spots[spots.length - 1].spot
  })
}

// A firefly's flash at `time` seconds from 0, on its own `phase` in [0, 1), which sets its period and where in it it starts: how bright it is, from 0 to 1, and how far it has
// climbed through the flash's J, dipping a little then rising, in the flash's own height.
export function flash(time: number, phase: number) {
  const { length, every } = FIREFLY.flash.value
  const period = every[0] + (every[1] - every[0]) * phase
  const into = (time + phase * 1000) % period
  if (into >= length) return { bright: 0, climb: 0 }
  const u = into / length
  return { bright: Math.sin(Math.PI * u), climb: (u * u - 0.3 * u) / 0.7 }
}
