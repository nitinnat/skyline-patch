import { SEASONS, type Season, type SeasonNow } from '../season'
import { hash, rng } from './kit'

export type Foliage = 'leaf' | 'blossom' | 'autumn' | 'bare' | 'chilled'

// Catalogue species that drop their leaves for winter. Everything else (evergreens, citrus, tropicals and the
// annuals) keeps its leaves and only dulls a little in the cold.
const DECIDUOUS = new Set([
  'apple',
  'apricot',
  'blackberry',
  'blueberry',
  'boston-ivy',
  'butterfly-bush',
  'clematis',
  'confederate-rose',
  'crepe-myrtle',
  'dwarf-pomegranate',
  'goji-berry',
  'gooseberry',
  'grapes',
  'green-grapes',
  'hardy-hibiscus',
  'hydrangea',
  'japanese-maple',
  'jujube',
  'lilac',
  'low-chill-apple',
  'peach',
  'pear',
  'persimmon',
  'plum',
  'pomegranate',
  'raspberry',
  'rose-of-sharon',
  'sweet-cherry',
  'trumpet-vine',
  'winter-jasmine',
  'wisteria',
])

export const deciduous = (key: string | null) => key !== null && DECIDUOUS.has(key)

function seasonFor({ mix, season: dominant }: SeasonNow, roll: number): Season {
  let sum = 0
  for (const season of SEASONS) if (roll < (sum += mix[season])) return season
  return dominant
}

// A plant's leaves this season. In the blend weeks each plant takes one side of the boundary, seeded by its id so it
// keeps it after a reload, the way the meadow's trees turn one by one. A deciduous plant blossoms through early and
// mid-spring, leafs out, colours in autumn and stands bare in winter; the rest only dull in winter.
export function foliageFor({ id, catalogue_key }: { id: number; catalogue_key: string | null }, now: SeasonNow): Foliage {
  const season = seasonFor(now, rng(hash(`plant:${id}`))())
  if (!deciduous(catalogue_key)) return season === 'winter' ? 'chilled' : 'leaf'
  if (season === 'spring') return now.season === 'summer' || (now.season === 'spring' && now.progress >= 2 / 3) ? 'leaf' : 'blossom'
  return season === 'summer' ? 'leaf' : season === 'autumn' ? 'autumn' : 'bare'
}
