import type { SoundName, SoundOptions } from '../audio'
import type { Season } from '../world/season'

// University of Delaware MAAREC, "Seasonal Cycles of Activities in Colonies": through winter the colony draws into a
// tight cluster, which begins to form once the air falls to 57°F, and lives on its stores rather than foraging.
// Oregon State University Extension PNW 565, "Why did my chickens stop laying?", and Texas A&M Veterinary Medicine,
// "Hen Molting: What To Egg-spect": the shortening days of autumn bring the yearly moult, when hens drop and regrow
// their feathers and lay little or nothing.
export const MOULT_SEASON: Season = 'autumn'

export type HiveSeason = 'foraging' | 'clustered'
export type HenSeason = 'feathered' | 'moulting'

export const hiveSeason = (season: Season): HiveSeason => (season === 'winter' ? 'clustered' : 'foraging')
export const henSeason = (season: Season): HenSeason => (season === MOULT_SEASON ? 'moulting' : 'feathered')

// What the hive sounds like close by: the busy buzz of foragers, or in winter the low, steady hum of the cluster.
export const HIVE_SOUND: Record<HiveSeason, SoundName> = { foraging: 'hive', clustered: 'cluster' }
const HEARING = 9

type At = { x: number; z: number }

// The nearest hive is heard every few seconds, fading out over HEARING tiles and panned to its side of the hero. While
// a hive is stirred (`swell` up to 1) it is heard more often and at least that loud.
export function hiveSounds(state: HiveSeason, random: () => number) {
  let wait = random() * 2
  return (dt: number, hero: At, hives: At[], swell = 0): [SoundName, SoundOptions] | null => {
    wait -= dt * (1 + 3 * swell)
    if (wait > 0 || !hives.length) return null
    wait = (state === 'clustered' ? 6 : 3) + random() * 3
    const near = hives.reduce((best, at) => (Math.hypot(at.x - hero.x, at.z - hero.z) < Math.hypot(best.x - hero.x, best.z - hero.z) ? at : best))
    const gain = Math.max(swell, Math.max(0, 1 - Math.hypot(near.x - hero.x, near.z - hero.z) / HEARING) ** 2)
    return gain > 0.01 ? [HIVE_SOUND[state], { gain, pan: Math.min(0.8, Math.max(-0.8, (near.x - hero.x) / 6)) }] : null
  }
}
