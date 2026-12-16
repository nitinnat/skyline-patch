import { expect, test } from 'vitest'
import { census, spotsFor } from './flock'
import { hostsOf } from './hosts'
import { SEASONS, type Season } from './season'
import { type Body, drewIt, type Habitat, hint, nocturnal, type Sky, type Spot, VISITORS, visitorsOf, weight, welcome } from './visitors'

const spots = (n: number, y = 0): Spot[] => Array.from({ length: n }, (_, i) => ({ x: i, y, z: 0 }))

const bare: Habitat = {
  flowers: spots(12, 0.35),
  blooms: [],
  ground: spots(20),
  shelter: spots(2),
  perches: spots(6, 0.8),
  lamps: [],
  baths: [],
  ponds: [],
  arches: [],
  hosts: new Map(),
  banks: [],
}
const blooming: Habitat = { ...bare, blooms: spots(3, 0.6) }
const full: Habitat = { ...blooming, lamps: spots(1, 2.3), baths: spots(3, 0.78), ponds: spots(4, 0.35), arches: spots(3, 1.2), banks: spots(4, 0.03) }

const day = (season: Season, wet = 0): Sky => ({ dark: 0, wet, gust: 1, cold: season === 'winter', season })
const night = (season: Season): Sky => ({ ...day(season), dark: 1 })
const allowed = (body: Body, habitat: Habitat, sky: Sky) =>
  visitorsOf(body)
    .filter((visitor) => welcome(visitor, habitat, sky))
    .map(({ key }) => key)

test('the guide holds thirty-two visitors, each with its own key', () => {
  expect(VISITORS).toHaveLength(32)
  expect(new Set(VISITORS.map(({ key }) => key)).size).toBe(32)
  expect(VISITORS.every(({ key }) => /^[a-z_]+$/.test(key))).toBe(true)
})

test('a summer day with flowers in bloom brings the summer butterflies; the arch brings the ones it draws', () => {
  expect(allowed('butterfly', blooming, day('summer'))).toEqual(['monarch', 'cabbage_white', 'painted_lady', 'clouded_sulphur'])
  expect(allowed('butterfly', { ...blooming, arches: spots(3) }, day('summer'))).toEqual([
    'monarch',
    'eastern_tiger_swallowtail',
    'cabbage_white',
    'red_admiral',
    'painted_lady',
    'clouded_sulphur',
  ])
  expect(allowed('butterfly', bare, day('spring'))).toEqual(['cabbage_white', 'clouded_sulphur', 'spring_azure', 'mourning_cloak'])
})

test('a bird bath draws the birds that bathe, and raises bird visits', () => {
  expect(allowed('bird', bare, day('summer'))).toEqual(['american_robin', 'black_capped_chickadee', 'house_wren', 'song_sparrow'])
  expect(allowed('bird', { ...bare, baths: spots(3, 0.78) }, day('summer'))).toEqual([
    'american_robin',
    'black_capped_chickadee',
    'house_wren',
    'song_sparrow',
    'northern_cardinal',
    'eastern_bluebird',
    'blue_jay',
  ])
  expect(census({ ...bare, baths: spots(3, 0.78) }, day('summer')).bird).toBeGreaterThan(census(bare, day('summer')).bird)
  const cardinal = VISITORS.find(({ key }) => key === 'northern_cardinal')
  if (!cardinal) throw new Error('no cardinal')
  expect(weight(cardinal, { ...bare, baths: spots(6, 0.78) })).toBeGreaterThan(weight(cardinal, { ...bare, baths: spots(3, 0.78) }))
})

test('in the rain only the birds that stay out come', () => {
  expect(allowed('bird', full, day('summer', 0.6))).toEqual(['american_robin', 'song_sparrow'])
  expect(allowed('bird', full, day('winter', 0.6))).toEqual(['song_sparrow', 'dark_eyed_junco'])
  expect(census(full, day('summer', 0.6))).toEqual({ butterfly: 0, bee: 0, bird: 1, moth: 0, mammal: 0, amphibian: 2 })
})

test('summer nights bring moths to a light; without one no moth comes', () => {
  expect(allowed('moth', full, night('summer'))).toEqual(['luna_moth', 'rosy_maple_moth', 'miller_moth'])
  expect(allowed('moth', full, night('spring'))).toEqual(['miller_moth'])
  expect(census(full, night('summer')).moth).toBe(2)
  expect(census(blooming, night('summer')).moth).toBe(0)
})

test('winter allows no butterflies or bees, and only the winter moth flies on its cold nights', () => {
  for (const sky of [night('winter'), { ...night('winter'), cold: false }, day('winter'), { ...day('winter'), cold: false }]) {
    const { butterfly, bee } = census(full, sky)
    expect([butterfly, bee]).toEqual([0, 0])
  }
  expect(allowed('moth', full, night('winter'))).toEqual(['winter_moth'])
  expect(allowed('moth', full, { ...night('autumn'), cold: true })).toEqual(['winter_moth'])
  expect(census(full, day('winter')).moth).toBe(0)
  expect(allowed('bird', full, day('winter'))).toEqual([
    'black_capped_chickadee',
    'song_sparrow',
    'northern_cardinal',
    'dark_eyed_junco',
    'blue_jay',
  ])
})

test('a pond brings the dragonfly, and flowers in bloom the bumblebee and flower fly', () => {
  expect(allowed('bee', bare, day('summer'))).toEqual(['honeybee'])
  expect(allowed('bee', full, day('summer'))).toEqual(['honeybee', 'bumblebee', 'flower_fly', 'green_darner'])
  expect(census({ ...bare, flowers: [], ponds: spots(4) }, day('summer')).bee).toBe(2)
})

test('a fuller garden brings more visitors, never more than today at once', () => {
  const sparse = census(bare, day('summer'))
  const rich = census(full, day('summer'))
  expect(rich.butterfly + rich.bee + rich.bird).toBeGreaterThan(sparse.butterfly + sparse.bee + sparse.bird)
  expect(rich).toEqual({ butterfly: 4, bee: 3, bird: 3, moth: 0, mammal: 1, amphibian: 2 })
  const crowded = { ...full, blooms: spots(40), baths: spots(30), ponds: spots(40), arches: spots(30), lamps: spots(20), shelter: spots(40), banks: spots(40) }
  expect(census(crowded, day('summer'))).toEqual({ butterfly: 4, bee: 3, bird: 3, moth: 0, mammal: 2, amphibian: 2 })
  expect(census(crowded, night('summer')).moth).toBe(6)
})

const kinds = (habitat: Habitat, sky: Sky) =>
  VISITORS.filter((visitor) => welcome(visitor, habitat, sky) && census(habitat, sky)[visitor.body] > 0 && spotsFor(visitor, habitat).length)

test('two or three kinds of visitor can turn up on a starter farm in every season, by day and by night, warm or cold', () => {
  for (const season of SEASONS)
    for (const sky of [day(season), night(season), { ...day(season), cold: true }, { ...night(season), cold: true }])
      expect(kinds(bare, sky).length, `${season} ${sky.dark ? 'night' : 'day'}${sky.cold ? ', cold' : ''}`).toBeGreaterThanOrEqual(2)
  expect(kinds(bare, night('winter')).map(({ key }) => key)).toEqual(['eastern_screech_owl', 'great_horned_owl', 'eastern_cottontail'])
  expect(kinds({ ...bare, lamps: spots(1, 2.3) }, night('winter')).map(({ key }) => key)).toEqual([
    'eastern_screech_owl',
    'great_horned_owl',
    'winter_moth',
    'eastern_cottontail',
  ])
  expect(kinds(bare, day('winter')).map(({ key }) => key)).toEqual([
    'black_capped_chickadee',
    'song_sparrow',
    'dark_eyed_junco',
    'gray_squirrel',
  ])
})

test('owls come only after dark, and the day birds only by day', () => {
  expect(allowed('bird', full, night('summer'))).toEqual(['eastern_screech_owl', 'great_horned_owl'])
  expect(allowed('bird', full, day('summer')).some((key) => key.endsWith('owl'))).toBe(false)
  expect(hint(VISITORS.find(({ key }) => key === 'great_horned_owl') ?? VISITORS[0])).toBe('Any night of the year, on open grass')
})

test('every visitor can be met in a year, by its seasons and its weather alone, with no special dates', () => {
  const rules = ['key', 'name', 'body', 'seasons', 'lure', 'rarity', 'size', 'rain', 'night', 'dusk', 'hardy', 'speed', 'source']
  for (const visitor of VISITORS) {
    expect(Object.keys(visitor).every((field) => rules.includes(field))).toBe(true)
    const met = SEASONS.some((season) => {
      const sky = nocturnal(visitor) ? night(season) : day(season)
      return welcome(visitor, full, sky) && census(full, sky)[visitor.body] > 0
    })
    expect(met, visitor.key).toBe(true)
  }
})

test('an unseen visitor has a hint of when and where to look; a seen one, a line on what drew it', () => {
  const by = (key: string) => VISITORS.find((visitor) => visitor.key === key) ?? VISITORS[0]
  expect(hint(by('luna_moth'))).toBe('Summer nights, near a light')
  expect(hint(by('american_robin'))).toBe('Spring to autumn days, on open grass, rain or shine')
  expect(hint(by('black_capped_chickadee'))).toBe('Any day of the year, on open grass')
  expect(hint(by('green_darner'))).toBe('Spring to autumn days, over a pond')
  expect(hint(by('mourning_cloak'))).toBe('Spring and autumn days, over meadow flowers')
  expect(drewIt(by('northern_cardinal'))).toBe('Came to bathe in your bird bath.')
  expect(VISITORS.map(hint).join(' ')).not.toMatch(/miss|streak|late|lost/i)
})

const kale = (stage: 'growing' | 'dormant' = 'growing', pots = 1) =>
  hostsOf(Array.from({ length: pots }, (_, x) => ({ id: 1, name: 'Kale', scientific_name: 'Brassica oleracea var. sabellica', stage, at: { x, y: 0.6, z: 0 } })))
const milkweed = hostsOf([{ id: 1, name: 'Swamp milkweed', scientific_name: 'Asclepias incarnata L.', stage: 'growing', at: { x: 0, y: 0.7, z: 0 } }])
const visitor = (key: string) => {
  const found = VISITORS.find((one) => one.key === key)
  if (!found) throw new Error(key)
  return found
}

test('a plant its caterpillars eat draws a butterfly as a lure does, only in its seasons', () => {
  const monarch = visitor('monarch')
  expect(welcome(monarch, bare, day('summer'))).toBe(false)
  expect(welcome(monarch, { ...bare, hosts: milkweed }, day('summer'))).toBe(true)
  expect(welcome(monarch, { ...bare, hosts: milkweed }, day('spring'))).toBe(false)
  expect(welcome(monarch, { ...bare, hosts: kale() }, day('summer'))).toBe(false)
})

test('a dormant host does not count', () => {
  expect(welcome(visitor('monarch'), { ...bare, hosts: hostsOf([{ id: 1, name: 'Milkweed', scientific_name: 'Asclepias tuberosa', stage: 'dormant', at: { x: 0, y: 0, z: 0 } }]) }, day('summer'))).toBe(false)
  expect(weight(visitor('cabbage_white'), { ...bare, hosts: kale('dormant') })).toBe(weight(visitor('cabbage_white'), bare))
})

test('hosts raise a visitor’s weight, counting at most four pots like a lure', () => {
  const white = visitor('cabbage_white')
  expect(weight(white, bare)).toBe(white.rarity)
  expect(weight(white, { ...bare, hosts: kale() })).toBe(white.rarity * 2)
  expect(weight(white, { ...bare, hosts: kale('growing', 4) })).toBe(white.rarity * 5)
  expect(weight(white, { ...bare, hosts: kale('growing', 9) })).toBe(white.rarity * 5)
  const monarch = visitor('monarch')
  expect(weight(monarch, { ...blooming, hosts: milkweed })).toBe(weight(monarch, blooming) + monarch.rarity)
  expect(weight(visitor('honeybee'), { ...bare, hosts: kale() })).toBe(weight(visitor('honeybee'), bare))
})

const by = (key: string) => VISITORS.find((visitor) => visitor.key === key) ?? VISITORS[0]
const out = (body: Body, habitat: Habitat, sky: Sky) => (census(habitat, sky)[body] > 0 ? allowed(body, habitat, sky) : [])
const dusk = (season: Season): Sky => ({ ...day(season), dark: 0.3 })

test('the cottontail grazes the grass from dusk through the night all year, never at noon', () => {
  for (const season of SEASONS) {
    expect(out('mammal', bare, dusk(season))).toContain('eastern_cottontail')
    expect(out('mammal', bare, { ...night(season), cold: true })).toContain('eastern_cottontail')
    expect(out('mammal', bare, day(season))).not.toContain('eastern_cottontail')
  }
  expect(out('mammal', bare, night('summer'))).toEqual(['eastern_cottontail'])
})

test('the chipmunk and the squirrel come by day for the cover of trees; the chipmunk sleeps the winter underground', () => {
  expect(out('mammal', { ...bare, shelter: [] }, day('summer'))).toEqual([])
  expect(out('mammal', bare, day('summer'))).toEqual(['eastern_chipmunk', 'gray_squirrel'])
  expect(out('mammal', bare, day('winter'))).toEqual(['gray_squirrel'])
  expect(out('mammal', bare, day('summer', 0.6))).toEqual([])
  expect(census({ ...bare, shelter: spots(8) }, day('summer')).mammal).toBeGreaterThan(census(bare, day('summer')).mammal)
})

test('the toad hunts the garden on warm nights, rain or not; the green frog sits by water by day', () => {
  expect(out('amphibian', bare, night('summer'))).toEqual(['american_toad'])
  expect(out('amphibian', bare, { ...night('summer'), wet: 0.6 })).toEqual(['american_toad'])
  expect(out('amphibian', bare, day('summer'))).toEqual([])
  expect(out('amphibian', full, day('summer'))).toEqual(['green_frog'])
  expect(out('amphibian', full, day('spring', 0.6))).toEqual(['green_frog'])
  for (const sky of [day('winter'), night('winter'), { ...day('summer'), cold: true }, { ...night('autumn'), cold: true }])
    expect(out('amphibian', full, sky)).toEqual([])
  expect(census(full, day('summer')).amphibian).toBeGreaterThan(census({ ...full, banks: [] }, day('summer')).amphibian)
})

test('the ground and pond animals have hints and pages of their own, each from a cited source', () => {
  expect(hint(by('eastern_cottontail'))).toBe('Any evening of the year, on open grass')
  expect(hint(by('eastern_chipmunk'))).toBe('Spring to autumn days, on grass near trees')
  expect(hint(by('gray_squirrel'))).toBe('Any day of the year, on grass near trees')
  expect(hint(by('american_toad'))).toBe('Spring to autumn nights, in the garden, rain or shine')
  expect(hint(by('green_frog'))).toBe("Spring to autumn days, at the water's edge, rain or shine")
  expect(drewIt(by('american_toad'))).toBe('Hunts insects in your garden after dark.')
  expect(drewIt(by('green_frog'))).toBe('Sits at the edge of your water.')
  expect(drewIt(by('eastern_cottontail'))).toBe('Grazes on your open grass.')
  expect(drewIt(by('great_horned_owl'))).toBe('Hunts over your open grass after dark.')
  for (const visitor of [...visitorsOf('mammal'), ...visitorsOf('amphibian')])
    expect(visitor.source, visitor.key).toMatch(/^https:\/\/animaldiversity\.org\/accounts\/[A-Z][a-z]+_[a-z]+\/$/)
  expect([...visitorsOf('mammal'), ...visitorsOf('amphibian')]).toHaveLength(5)
})
