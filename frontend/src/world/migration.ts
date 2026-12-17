export const MIGRANTS = [
  'ruby_throated_hummingbird',
  'yellow_rumped_warbler',
  'white_throated_sparrow',
  'cedar_waxwing',
  'canada_goose',
] as const

export type Migrant = (typeof MIGRANTS)[number]

export const migrates = (key: string): key is Migrant => MIGRANTS.some((one) => one === key)
export type Band = 'south' | 'middle' | 'north'
export type Passage = 'spring' | 'autumn'

// When a migrant passes through a latitude band, as month-day bounds, with what the sources say about it.
export interface Wave {
  migrant: Migrant
  band: Band
  passage: Passage
  from: string
  to: string
  says: string
  sources: readonly string[]
}

// The southern edges of the bands, in degrees north: the Gulf states, the Ohio Valley's latitudes (Missouri), and the
// northern states (Massachusetts, Wisconsin) to the Canadian border.
const BANDS: readonly { band: Band; from: number; to: number }[] = [
  { band: 'south', from: 25, to: 36 },
  { band: 'middle', from: 36, to: 41 },
  { band: 'north', from: 41, to: 49.5 },
]

export const bandAt = (latitude: number) =>
  BANDS.find(({ from, to }) => latitude >= from && latitude < to)?.band ?? null

const MDC = 'https://mdc.mo.gov/discover-nature/field-guide'
const MASS_ATLAS = 'https://www.massaudubon.org/our-work/birds-wildlife/bird-conservation-research/breeding-bird-atlases/find-a-bird-bba1'

export const WAVES: readonly Wave[] = [
  {
    migrant: 'ruby_throated_hummingbird',
    band: 'south',
    passage: 'spring',
    from: '03-01',
    to: '04-30',
    says: 'Arrives in numbers along the Gulf Coast by early March, and in the northern states by late April or early May.',
    sources: ['https://www.audubon.org/news/when-expect-hummingbirds-your-yard-spring'],
  },
  {
    migrant: 'ruby_throated_hummingbird',
    band: 'middle',
    passage: 'spring',
    from: '04-01',
    to: '05-15',
    says: 'In Missouri it begins arriving in early April; nesting starts in mid-May.',
    sources: [`${MDC}/ruby-throated-hummingbird`],
  },
  {
    migrant: 'ruby_throated_hummingbird',
    band: 'middle',
    passage: 'autumn',
    from: '08-15',
    to: '10-10',
    says: 'Missouri hummingbirds begin migrating in mid-August, and most are gone by early October.',
    sources: [`${MDC}/ruby-throated-hummingbird`],
  },
  {
    migrant: 'ruby_throated_hummingbird',
    band: 'north',
    passage: 'spring',
    from: '05-01',
    to: '05-31',
    says: 'Moves north with the opening flowers, typically arriving in Massachusetts in May.',
    sources: [`${MASS_ATLAS}?id=84`],
  },
  {
    migrant: 'ruby_throated_hummingbird',
    band: 'north',
    passage: 'autumn',
    from: '08-20',
    to: '09-30',
    says: 'Leaves Massachusetts between late August and late September, ahead of the first frosts.',
    sources: [`${MASS_ATLAS}?id=84`],
  },
  {
    migrant: 'yellow_rumped_warbler',
    band: 'middle',
    passage: 'spring',
    from: '03-01',
    to: '05-15',
    says: 'In Missouri from mid-September to mid-May, peaking in March and April as they head north.',
    sources: [`${MDC}/yellow-rumped-warbler`],
  },
  {
    migrant: 'yellow_rumped_warbler',
    band: 'middle',
    passage: 'autumn',
    from: '09-15',
    to: '11-30',
    says: 'In Missouri from mid-September, peaking in October and November as they move south.',
    sources: [`${MDC}/yellow-rumped-warbler`],
  },
  {
    migrant: 'yellow_rumped_warbler',
    band: 'north',
    passage: 'spring',
    from: '04-08',
    to: '05-31',
    says: 'Spring migration runs from the second week of April to the end of May, biggest in late April and early May.',
    sources: [`${MASS_ATLAS}?id=148`, 'https://www.dnr.state.mn.us/nature_viewing/wildlife/seasons.html'],
  },
  {
    migrant: 'yellow_rumped_warbler',
    band: 'north',
    passage: 'autumn',
    from: '09-01',
    to: '11-30',
    says: 'Migrants appear in September, with large numbers passing through in October and well into November.',
    sources: [`${MASS_ATLAS}?id=148`],
  },
  {
    migrant: 'white_throated_sparrow',
    band: 'middle',
    passage: 'spring',
    from: '04-01',
    to: '05-31',
    says: 'Winters in Missouri; the wintering birds and the spring migrants are gone by the end of May.',
    sources: [`${MDC}/white-throated-sparrow`],
  },
  {
    migrant: 'white_throated_sparrow',
    band: 'middle',
    passage: 'autumn',
    from: '09-20',
    to: '11-30',
    says: 'Starts arriving in Missouri in late September and stays through the winter.',
    sources: [`${MDC}/white-throated-sparrow`],
  },
  {
    migrant: 'white_throated_sparrow',
    band: 'north',
    passage: 'spring',
    from: '04-15',
    to: '05-15',
    says: 'The spring migration peaks between mid-April and mid-May.',
    sources: [`${MASS_ATLAS}?id=177`],
  },
  {
    migrant: 'white_throated_sparrow',
    band: 'north',
    passage: 'autumn',
    from: '09-15',
    to: '11-10',
    says: 'Migrant groups pass from mid-September to early November, on their way to the southern states.',
    sources: [`${MASS_ATLAS}?id=177`],
  },
  {
    migrant: 'cedar_waxwing',
    band: 'north',
    passage: 'spring',
    from: '05-01',
    to: '06-15',
    says: 'Erratic, but waxwings seen before the breeders arrive in late May or June are northbound migrants.',
    sources: [`${MASS_ATLAS}?id=139`],
  },
  {
    migrant: 'cedar_waxwing',
    band: 'north',
    passage: 'autumn',
    from: '08-15',
    to: '10-31',
    says: 'Migratory flocks form from August and roam the countryside in late summer and early fall, joined by birds from the north.',
    sources: [`${MASS_ATLAS}?id=139`, 'https://www.audubon.org/field-guide/bird/cedar-waxwing'],
  },
  {
    migrant: 'canada_goose',
    band: 'middle',
    passage: 'spring',
    from: '02-01',
    to: '03-15',
    says: 'Spring migration may begin in February; the geese reach the Wisconsin marshes from late February or early March.',
    sources: [
      'https://www.ducks.org/hunting/waterfowl-id/canada-goose',
      'https://dnr.wisconsin.gov/topic/Lands/WildlifeAreas/horicon/wildlife.html',
    ],
  },
  {
    migrant: 'canada_goose',
    band: 'middle',
    passage: 'autumn',
    from: '10-01',
    to: '11-30',
    says: 'Northern geese usually arrive in their wintering areas in October or November.',
    sources: ['https://www.ducks.org/hunting/waterfowl-id/canada-goose'],
  },
  {
    migrant: 'canada_goose',
    band: 'north',
    passage: 'spring',
    from: '02-25',
    to: '04-21',
    says: 'On the Wisconsin marshes from late February or early March until mid-April, leaving on average around April 21.',
    sources: ['https://dnr.wisconsin.gov/topic/Lands/WildlifeAreas/horicon/wildlife.html'],
  },
  {
    migrant: 'canada_goose',
    band: 'north',
    passage: 'autumn',
    from: '09-12',
    to: '12-10',
    says: 'The first arrive between September 12 and 15, peak from late October to mid-November, and leave by early to mid-December.',
    sources: ['https://dnr.wisconsin.gov/topic/Lands/WildlifeAreas/horicon/wildlife.html'],
  },
]

// Big nights come on following winds, from the south in spring and from the north in autumn; northerly winds in spring
// all but stop it. BirdCast: https://birdcast.org/seasonal-recap-spring-2026/ and
// https://www.allaboutbirds.org/news/new-birdcast-dashboard-spotlights-the-hottest-states-and-counties-for-bird-migration
const FOLLOWING = 1.5
const HEADWIND = 0.5
const QUADRANT = 45

const FOLLOWING_FROM: Record<Passage, number> = { spring: 180, autumn: 0 }

const monthDay = (day: string) => day.slice(5)
const ordinal = (md: string) => Date.UTC(2001, Number(md.slice(0, 2)) - 1, Number(md.slice(3))) / 86_400_000

// Whether `md` falls in the window, which may run over the new year.
export const within = (md: string, from: string, to: string) => (from <= to ? md >= from && md <= to : md >= from || md <= to)

const span = (from: string, to: string) => (ordinal(to) - ordinal(from) + 365) % 365

function windFactor(passage: Passage, windFromDeg: number | null) {
  if (windFromDeg === null) return 1
  const off = Math.abs(((windFromDeg - FOLLOWING_FROM[passage] + 540) % 360) - 180)
  if (off <= QUADRANT) return FOLLOWING
  if (off >= 180 - QUADRANT) return HEADWIND
  return 1
}

// How strongly a migrant is passing over a garden at `latitude` on `day` (YYYY-MM-DD), after a night wind blowing from
// `windFromDeg` (null when unknown): 0 when it is not, highest in the middle of its window and on a following wind.
export function inWave(migrant: Migrant, latitude: number, day: string, windFromDeg: number | null) {
  const band = bandAt(latitude)
  const md = monthDay(day)
  const wave = WAVES.find((one) => one.migrant === migrant && one.band === band && within(md, one.from, one.to))
  if (!wave) return 0
  const progress = span(wave.from, md) / span(wave.from, wave.to)
  return (0.5 + 0.5 * Math.sin(Math.PI * progress)) * windFactor(wave.passage, windFromDeg)
}

// The wave a garden at `latitude` is in or will see next for a migrant, with the day it starts on or after `day`; a
// wave already past is never named, only next year's.
export function nextWave(migrant: Migrant, latitude: number, day: string) {
  const band = bandAt(latitude)
  const md = monthDay(day)
  const year = Number(day.slice(0, 4))
  return (
    WAVES.filter((wave) => wave.migrant === migrant && wave.band === band)
      .map((wave) => {
        const ahead = within(md, wave.from, wave.to) ? 0 : span(md, wave.from)
        const start = within(md, wave.from, wave.to) ? day : `${md < wave.from ? year : year + 1}-${wave.from}`
        return { wave, start, ahead }
      })
      .sort((a, b) => a.ahead - b.ahead)[0] ?? null
  )
}

// How strongly each migrant is passing over a garden at `latitude` on `day`, after a day's wind from `windFromDeg`.
export const wavesOn = (latitude: number, day: string, windFromDeg: number | null): Partial<Record<string, number>> =>
  Object.fromEntries(MIGRANTS.map((migrant) => [migrant, inWave(migrant, latitude, day, windFromDeg)]))
