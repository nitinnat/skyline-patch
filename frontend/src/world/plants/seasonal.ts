import { SEASONS, type Season, type SeasonNow } from '../season'
import { hash, rng } from './kit'

export type Foliage = 'leaf' | 'blossom' | 'autumn' | 'bare' | 'chilled'

function seasonFor({ mix, season: dominant }: SeasonNow, roll: number): Season {
  let sum = 0
  for (const season of SEASONS) if (roll < (sum += mix[season])) return season
  return dominant
}

// In the blend weeks each plant takes one side of the boundary, seeded by its id so it keeps it after a reload, the way
// the meadow's trees turn one by one. The backend's `plant_season` picks the same side, so a quest speaks of the plant
// the farm draws.
export const plantSeason = (id: number, now: SeasonNow) => seasonFor(now, rng(hash(`plant:${id}`))())

// A plant's leaves this season. A deciduous plant blossoms through early and mid-spring, leafs out, colours in autumn
// and stands bare in winter; the rest only dull in winter.
export function foliageFor({ id, deciduous }: { id: number; deciduous: boolean }, now: SeasonNow): Foliage {
  const season = plantSeason(id, now)
  if (!deciduous) return season === 'winter' ? 'chilled' : 'leaf'
  if (season === 'spring') return now.season === 'summer' || (now.season === 'spring' && now.progress >= 2 / 3) ? 'leaf' : 'blossom'
  return season === 'summer' ? 'leaf' : season === 'autumn' ? 'autumn' : 'bare'
}
