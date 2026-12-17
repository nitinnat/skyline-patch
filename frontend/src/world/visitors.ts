import { BAT, type BatKey } from './bats'
import { FIREFLY } from './fireflies'
import { DIETS, FOODS, type HostSpot } from './hosts'
import { migrates } from './migration'
import type { Season } from './season'

export type Body = 'butterfly' | 'bee' | 'bird' | 'moth' | 'mammal' | 'amphibian' | 'bat' | 'beetle'
export type Lure =
  | 'blooms'
  | 'bath'
  | 'pond'
  | 'lamp'
  | 'arch'
  | 'cover'
  | 'water'
  | 'nest_box'
  | 'bee_hotel'
  | 'log_pile'
  | 'feeder'

// A habitat piece a visitor seeks out in the months it uses it, numbered from 1 for January.
export interface Haunt {
  lure: Lure
  months: number[]
}

export interface Visitor {
  key: string
  name: string
  body: Body
  seasons: Season[]
  lure: Lure | null
  // How often it comes when it may, before what draws it adds to that.
  rarity: number
  size: number
  // Birds that stay out in the rain.
  rain?: boolean
  // Birds, mammals and amphibians that come after dark rather than by day.
  night?: boolean
  // Animals out from dusk on and through the night.
  dusk?: boolean
  // Moths that fly on cold nights.
  hardy?: boolean
  speed?: number
  // The only months it is out, within its seasons.
  months?: number[]
  haunts?: Haunt[]
  // Birds that feed hovering at flowers.
  hovers?: boolean
  // Birds that keep up off the ground, on posts and in fruiting shrubs.
  aloft?: boolean
  // Birds that only ever fly over, high up.
  overhead?: boolean
  // Where its habits here come from.
  source?: string
}

const ALL: Season[] = ['spring', 'summer', 'autumn', 'winter']
const WARM: Season[] = ['spring', 'summer', 'autumn']

// The months from `from` to `to`, running on through the new year.
const months = (from: number, to: number) => Array.from({ length: ((to - from + 12) % 12) + 1 }, (_, i) => ((from - 1 + i) % 12) + 1)

// The cavity nesters' months in a nest box: the black-capped chickadee April to July (Wild Birds Unlimited nesting
// chart, https://www.wbu.com/wp-content/uploads/2016/07/wbu-nesting-behavior-chart.pdf), the eastern bluebird from
// late February to late summer (USA National Phenology Network, https://mynpn.usanpn.org/npnapps/species/Sialia/sialis)
// and the house wren from June to the end of August (Ohio State, https://bygl.osu.edu/node/465). Their young leave the
// box about a month after laying: two weeks sitting and two to three in the nest (All About Birds,
// https://www.allaboutbirds.org/guide/Eastern_Bluebird/lifehistory).
const NESTS = { chickadee: months(4, 7), bluebird: months(3, 8), wren: months(6, 8) }
// Feeders are the birds' winter food, November to April, the season of Project FeederWatch (https://feederwatch.org).
const FEEDS: Haunt = { lure: 'feeder', months: months(11, 4) }
// Juncos and sparrows take cover in brush and log piles the year round (University of Wisconsin Urban Wildlife,
// https://urbanwildlifeproject.wisc.edu/wp-content/uploads/sites/108/2017/11/UrbanWildlife-BrushPiles-8-1-2016.pdf).
const SHELTERS: Haunt = { lure: 'log_pile', months: months(1, 12) }

// The bats hunt only as `batsOut` says, never one by one with the flock; their seasons and months here give the guide its hint.
export const BAT_VISITORS: Record<BatKey, Visitor> = {
  big_brown_bat: {
    key: 'big_brown_bat',
    name: 'Big brown bat',
    body: 'bat',
    seasons: WARM,
    lure: null,
    rarity: 1,
    size: 1,
    dusk: true,
    source: BAT.big_brown_bat.from.source,
  },
  eastern_red_bat: {
    key: 'eastern_red_bat',
    name: 'Eastern red bat',
    body: 'bat',
    seasons: WARM,
    months: months(4, 10),
    lure: null,
    rarity: 1,
    size: 1,
    dusk: true,
    source: BAT.eastern_red_bat.season.source,
  },
}

// Out only as the evening swarm over the grass that `fireflies` gives, never one by one.
export const FIREFLY_VISITOR: Visitor = {
  key: 'common_eastern_firefly',
  name: 'Common eastern firefly',
  body: 'beetle',
  seasons: ['summer'],
  months: FIREFLY.months.value,
  lure: null,
  rarity: 1,
  size: 1,
  dusk: true,
  source: FIREFLY.months.source,
}

export const VISITORS: Visitor[] = [
  {
    key: 'american_robin',
    name: 'American robin',
    body: 'bird',
    seasons: WARM,
    lure: null,
    rarity: 1,
    size: 1.15,
    rain: true,
  },
  {
    key: 'american_goldfinch',
    name: 'American goldfinch',
    body: 'bird',
    seasons: WARM,
    lure: 'blooms',
    rarity: 0.5,
    size: 0.78,
    haunts: [FEEDS],
  },
  {
    key: 'black_capped_chickadee',
    name: 'Black-capped chickadee',
    body: 'bird',
    seasons: ALL,
    lure: null,
    rarity: 0.8,
    size: 0.78,
    haunts: [{ lure: 'nest_box', months: NESTS.chickadee }, FEEDS],
  },
  {
    key: 'house_wren',
    name: 'House wren',
    body: 'bird',
    seasons: ['spring', 'summer'],
    lure: null,
    rarity: 0.6,
    size: 0.72,
    haunts: [{ lure: 'nest_box', months: NESTS.wren }],
  },
  {
    key: 'song_sparrow',
    name: 'Song sparrow',
    body: 'bird',
    seasons: ALL,
    lure: null,
    rarity: 1,
    size: 0.9,
    rain: true,
    haunts: [SHELTERS],
  },
  {
    key: 'northern_cardinal',
    name: 'Northern cardinal',
    body: 'bird',
    seasons: ALL,
    lure: 'bath',
    rarity: 0.5,
    size: 1.05,
    haunts: [FEEDS],
  },
  {
    key: 'dark_eyed_junco',
    name: 'Dark-eyed junco',
    body: 'bird',
    seasons: ['autumn', 'winter'],
    lure: null,
    rarity: 1,
    size: 0.86,
    rain: true,
    haunts: [FEEDS, SHELTERS],
  },
  {
    key: 'eastern_bluebird',
    name: 'Eastern bluebird',
    body: 'bird',
    seasons: WARM,
    lure: 'bath',
    rarity: 0.4,
    size: 1,
    haunts: [{ lure: 'nest_box', months: NESTS.bluebird }],
  },
  {
    key: 'blue_jay',
    name: 'Blue jay',
    body: 'bird',
    seasons: ALL,
    lure: 'bath',
    rarity: 0.35,
    size: 1.3,
    haunts: [FEEDS],
  },
  {
    key: 'eastern_screech_owl',
    name: 'Eastern screech-owl',
    body: 'bird',
    seasons: ALL,
    lure: null,
    rarity: 1,
    size: 1.25,
    night: true,
  },
  {
    key: 'great_horned_owl',
    name: 'Great horned owl',
    body: 'bird',
    seasons: ALL,
    lure: null,
    rarity: 0.6,
    size: 1.6,
    night: true,
  },
  {
    key: 'black_capped_chickadee_fledgling',
    name: 'Black-capped chickadee fledgling',
    body: 'bird',
    seasons: ['spring', 'summer'],
    months: months(5, 7),
    lure: 'nest_box',
    rarity: 0.8,
    size: 0.68,
  },
  {
    key: 'eastern_bluebird_fledgling',
    name: 'Eastern bluebird fledgling',
    body: 'bird',
    seasons: ['spring', 'summer'],
    months: months(5, 8),
    lure: 'nest_box',
    rarity: 0.8,
    size: 0.8,
  },
  {
    key: 'house_wren_fledgling',
    name: 'House wren fledgling',
    body: 'bird',
    seasons: ['summer'],
    months: months(7, 8),
    lure: 'nest_box',
    rarity: 0.8,
    size: 0.62,
  },
  {
    key: 'monarch',
    name: 'Monarch',
    body: 'butterfly',
    seasons: ['summer', 'autumn'],
    lure: 'blooms',
    rarity: 0.6,
    size: 1.15,
  },
  {
    key: 'eastern_tiger_swallowtail',
    name: 'Eastern tiger swallowtail',
    body: 'butterfly',
    seasons: ['spring', 'summer'],
    lure: 'arch',
    rarity: 0.5,
    size: 1.3,
    speed: 1.2,
  },
  {
    key: 'cabbage_white',
    name: 'Cabbage white',
    body: 'butterfly',
    seasons: WARM,
    lure: null,
    rarity: 1,
    size: 0.85,
  },
  {
    key: 'red_admiral',
    name: 'Red admiral',
    body: 'butterfly',
    seasons: WARM,
    lure: 'arch',
    rarity: 0.6,
    size: 1,
  },
  {
    key: 'painted_lady',
    name: 'Painted lady',
    body: 'butterfly',
    seasons: ['summer', 'autumn'],
    lure: 'blooms',
    rarity: 0.7,
    size: 0.95,
  },
  {
    key: 'clouded_sulphur',
    name: 'Clouded sulphur',
    body: 'butterfly',
    seasons: WARM,
    lure: null,
    rarity: 0.8,
    size: 0.82,
  },
  {
    key: 'spring_azure',
    name: 'Spring azure',
    body: 'butterfly',
    seasons: ['spring'],
    lure: null,
    rarity: 0.7,
    size: 0.6,
  },
  // Mourning cloaks sleep out the winter as adults in woodpiles and hollow trees, about them before and after (Mass
  // Audubon, https://www.massaudubon.org/nature-wildlife/insects-arachnids/butterfly-atlas/find-a-butterfly?id=131).
  {
    key: 'mourning_cloak',
    name: 'Mourning cloak',
    body: 'butterfly',
    seasons: ['spring', 'autumn'],
    lure: null,
    rarity: 0.35,
    size: 1.15,
    haunts: [{ lure: 'log_pile', months: [3, 4, 10] }],
  },
  {
    key: 'luna_moth',
    name: 'Luna moth',
    body: 'moth',
    seasons: ['summer'],
    lure: 'lamp',
    rarity: 0.3,
    size: 1.55,
  },
  {
    key: 'rosy_maple_moth',
    name: 'Rosy maple moth',
    body: 'moth',
    seasons: ['summer'],
    lure: 'lamp',
    rarity: 0.5,
    size: 0.8,
  },
  {
    key: 'miller_moth',
    name: 'Miller moth',
    body: 'moth',
    seasons: WARM,
    lure: 'lamp',
    rarity: 1,
    size: 0.78,
  },
  {
    key: 'winter_moth',
    name: 'Winter moth',
    body: 'moth',
    seasons: ['autumn', 'winter'],
    lure: 'lamp',
    rarity: 1,
    size: 0.7,
    hardy: true,
  },
  // The moth sheet's catch: the io moth, one brood in the north from May to June and two or three in the south from
  // February to September (Butterflies and Moths of North America, https://www.butterfliesandmoths.org/species/Automeris-io).
  {
    key: 'io_moth',
    name: 'Io moth',
    body: 'moth',
    seasons: WARM,
    lure: 'lamp',
    rarity: 0.4,
    size: 1.1,
    months: months(5, 9),
    source: 'https://www.butterfliesandmoths.org/species/Automeris-io',
  },
  // The polyphemus, one brood in the north from May to July and two from the Ohio Valley south, April to May and July
  // to August (https://www.butterfliesandmoths.org/species/Antheraea-polyphemus).
  {
    key: 'polyphemus_moth',
    name: 'Polyphemus moth',
    body: 'moth',
    seasons: ['spring', 'summer'],
    lure: 'lamp',
    rarity: 0.3,
    size: 1.6,
    months: months(4, 8),
    source: 'https://www.butterfliesandmoths.org/species/Antheraea-polyphemus',
  },
  // The five-spotted hawk moth, the tomato hornworm's adult: at least two broods from May to October over most of its
  // range (https://www.butterfliesandmoths.org/species/Manduca-quinquemaculata), flying after dusk and seen at porch
  // lights (Colorado State University Extension, https://extension.colostate.edu/?p=4047).
  {
    key: 'five_spotted_hawk_moth',
    name: 'Five-spotted hawk moth',
    body: 'moth',
    seasons: WARM,
    lure: 'lamp',
    rarity: 0.5,
    size: 1.35,
    months: months(5, 10),
    source: 'https://www.butterfliesandmoths.org/species/Manduca-quinquemaculata',
  },
  // The Isabella tiger moth, the woolly bear's adult, flying from early April through September (Missouri Department
  // of Conservation, https://mdc.mo.gov/discover-nature/field-guide/isabella-tiger-moth-woolly-bear-woolly-worm).
  {
    key: 'isabella_tiger_moth',
    name: 'Isabella tiger moth',
    body: 'moth',
    seasons: WARM,
    lure: 'lamp',
    rarity: 0.7,
    size: 0.85,
    months: months(4, 9),
    source: 'https://mdc.mo.gov/discover-nature/field-guide/isabella-tiger-moth-woolly-bear-woolly-worm',
  },
  {
    key: 'honeybee',
    name: 'Honeybee',
    body: 'bee',
    seasons: WARM,
    lure: null,
    rarity: 1,
    size: 0.9,
  },
  {
    key: 'bumblebee',
    name: 'Bumblebee',
    body: 'bee',
    seasons: WARM,
    lure: 'blooms',
    rarity: 0.8,
    size: 1.35,
    speed: 0.8,
  },
  {
    key: 'flower_fly',
    name: 'Flower fly',
    body: 'bee',
    seasons: ['summer', 'autumn'],
    lure: 'blooms',
    rarity: 0.6,
    size: 0.8,
    speed: 1.4,
  },
  // Blue orchard mason bees fly and nest from March to May or mid-June (Oregon State University Extension,
  // https://extension.oregonstate.edu/catalog/em-9130-nurturing-mason-bees-your-backyard-western-oregon).
  {
    key: 'mason_bee',
    name: 'Blue orchard mason bee',
    body: 'bee',
    seasons: ['spring', 'summer'],
    months: months(3, 6),
    lure: 'bee_hotel',
    rarity: 1,
    size: 0.85,
  },
  {
    key: 'green_darner',
    name: 'Green darner',
    body: 'bee',
    seasons: WARM,
    lure: 'pond',
    rarity: 0.7,
    size: 1.7,
    speed: 2,
  },
  {
    key: 'eastern_cottontail',
    name: 'Eastern cottontail',
    body: 'mammal',
    seasons: ALL,
    lure: null,
    rarity: 1,
    size: 1.7,
    dusk: true,
    source: 'https://animaldiversity.org/accounts/Sylvilagus_floridanus/',
  },
  {
    key: 'eastern_chipmunk',
    name: 'Eastern chipmunk',
    body: 'mammal',
    seasons: WARM,
    lure: 'cover',
    rarity: 0.8,
    size: 0.95,
    speed: 1.4,
    source: 'https://animaldiversity.org/accounts/Tamias_striatus/',
  },
  {
    key: 'gray_squirrel',
    name: 'Gray squirrel',
    body: 'mammal',
    seasons: ALL,
    lure: 'cover',
    rarity: 0.7,
    size: 1.5,
    speed: 1.2,
    source: 'https://animaldiversity.org/accounts/Sciurus_carolinensis/',
  },
  {
    key: 'american_toad',
    name: 'American toad',
    body: 'amphibian',
    seasons: WARM,
    lure: null,
    rarity: 0.8,
    size: 1.1,
    rain: true,
    night: true,
    speed: 0.7,
    source: 'https://animaldiversity.org/accounts/Anaxyrus_americanus/',
  },
  {
    key: 'green_frog',
    name: 'Green frog',
    body: 'amphibian',
    seasons: WARM,
    lure: 'water',
    rarity: 1,
    size: 1.2,
    rain: true,
    source: 'https://animaldiversity.org/accounts/Lithobates_clamitans/',
  },
  ...Object.values(BAT_VISITORS),
  FIREFLY_VISITOR,
  // The migrants, here only while their wave passes over his latitude; `migration.ts` has their windows and sources.
  {
    key: 'ruby_throated_hummingbird',
    name: 'Ruby-throated hummingbird',
    body: 'bird',
    seasons: WARM,
    lure: 'blooms',
    rarity: 0.8,
    size: 0.55,
    hovers: true,
    source: 'https://www.audubon.org/field-guide/bird/ruby-throated-hummingbird',
  },
  {
    key: 'yellow_rumped_warbler',
    name: 'Yellow-rumped warbler',
    body: 'bird',
    seasons: ['spring', 'autumn'],
    lure: null,
    rarity: 1,
    size: 0.8,
    aloft: true,
    source: 'https://www.audubon.org/field-guide/bird/yellow-rumped-warbler',
  },
  {
    key: 'white_throated_sparrow',
    name: 'White-throated sparrow',
    body: 'bird',
    seasons: ['spring', 'autumn'],
    lure: 'cover',
    rarity: 1,
    size: 0.92,
    source: 'https://www.audubon.org/field-guide/bird/white-throated-sparrow',
  },
  {
    key: 'cedar_waxwing',
    name: 'Cedar waxwing',
    body: 'bird',
    seasons: WARM,
    lure: null,
    rarity: 0.8,
    size: 0.95,
    aloft: true,
    source: 'https://www.audubon.org/field-guide/bird/cedar-waxwing',
  },
  {
    key: 'canada_goose',
    name: 'Canada goose',
    body: 'bird',
    seasons: ['winter', 'spring', 'autumn'],
    lure: null,
    rarity: 1,
    size: 1,
    overhead: true,
    source: 'https://www.audubon.org/field-guide/bird/canada-goose',
  },
]

// Where creatures go and what is on the farm to draw them. `blooms` are his own flowering pots and flower beds; the
// meadow's flowers count among `flowers`. `hosts` are his pots and the natives on his meadows and woodland edges in leaf, by genus.
export interface Habitat {
  flowers: Spot[]
  blooms: Spot[]
  ground: Spot[]
  shelter: Spot[]
  perches: Spot[]
  lamps: Spot[]
  baths: Spot[]
  ponds: Spot[]
  arches: Spot[]
  hosts: Map<string, HostSpot[]>
  nests: Spot[]
  hotels: Spot[]
  logs: Spot[]
  feeders: Spot[]
  // The water's edge, round ponds and along the brook on his own land.
  banks: Spot[]
}

export interface Spot {
  x: number
  y: number
  z: number
}

export interface Sky {
  dark: number
  wet: number
  gust: number
  cold: boolean
  season: Season
  month: number
  // How strongly each migrant is passing over the farm today, by key; one not named is not.
  waves?: Partial<Record<string, number>>
}

const LURED: Record<Lure, Exclude<keyof Habitat, 'hosts'>> = {
  blooms: 'blooms',
  bath: 'baths',
  pond: 'ponds',
  lamp: 'lamps',
  arch: 'arches',
  cover: 'shelter',
  water: 'banks',
  nest_box: 'nests',
  bee_hotel: 'hotels',
  log_pile: 'logs',
  feeder: 'feeders',
}

// How many spots each thing that draws visitors offers them.
export const SPOTS: Record<Lure, number> = { blooms: 1, bath: 3, pond: 4, lamp: 1, arch: 3, cover: 4, water: 4, nest_box: 2, bee_hotel: 2, log_pile: 3, feeder: 3 }

export const spotsAt = (habitat: Habitat, lure: Lure) => habitat[LURED[lure]]

// How many of what draws a visitor are on the farm, counting at most four.
export const lured = (habitat: Habitat, lure: Lure) => Math.min(4, spotsAt(habitat, lure).length / SPOTS[lure])

// The habitat piece on the farm a visitor seeks out this month, if there is one.
export const haunting = ({ haunts }: Visitor, habitat: Habitat, month: number) =>
  haunts?.find(({ lure, months }) => months.includes(month) && lured(habitat, lure) > 0)

// How many pots hold plants a visitor's caterpillars eat, counting at most four like `lured`.
export function hosted({ key }: Visitor, habitat: Habitat) {
  let count = 0
  for (const { genus } of DIETS[key]?.hosts ?? []) count += habitat.hosts.get(genus)?.length ?? 0
  return Math.min(4, count)
}

export const hostSpots = ({ key }: Visitor, habitat: Habitat) =>
  (DIETS[key]?.hosts ?? []).flatMap(({ genus }) => habitat.hosts.get(genus) ?? [])

// The pots holding a fruit a migrant feeds on, kept for each habitat so a bird choosing its next pot allocates nothing.
const feeding = new WeakMap<Habitat, Map<string, HostSpot[]>>()
export function foodSpots({ key }: Visitor, habitat: Habitat) {
  let kept = feeding.get(habitat)
  if (!kept) feeding.set(habitat, (kept = new Map()))
  let spots = kept.get(key)
  if (!spots) kept.set(key, (spots = (FOODS[key]?.hosts ?? []).flatMap(({ genus }) => habitat.hosts.get(genus) ?? [])))
  return spots
}

// How strongly a visitor is about today: a migrant by its wave over the farm, any other fully.
export const passing = ({ key }: Visitor, sky: Sky) => (migrates(key) ? (sky.waves?.[key] ?? 0) : 1)

// From this much dark on, the day birds have gone to roost and the night birds are out; from DUSK on, the animals of
// the evening.
export const NIGHT = 0.5
const DUSK = 0.2

export const nocturnal = ({ body, night, dusk }: Visitor) => body === 'moth' || !!night || !!dusk

export const insect = (body: Body) => body === 'butterfly' || body === 'bee' || body === 'moth'

const awake = ({ night, dusk }: Visitor, dark: number) => (dusk ? dark >= DUSK : !!night === dark >= NIGHT)

// A visitor may come in its seasons and months, or a migrant while its wave passes over, in weather it accepts and cold
// it can be out in, once what draws it, or a piece it seeks out this month, is on the farm. Birds and animals come in their own hours; whether it is the hour for insects is the census's to say. A plant
// its caterpillars eat draws it as a lure does.
export const welcome = (visitor: Visitor, habitat: Habitat, sky: Sky) =>
  (migrates(visitor.key)
    ? passing(visitor, sky) > 0
    : visitor.seasons.includes(sky.season) && (!visitor.months || visitor.months.includes(sky.month))) &&
  (sky.wet < 0.05 || !!visitor.rain) &&
  (!sky.cold || visitor.body === 'bird' || visitor.body === 'mammal' || !!visitor.hardy) &&
  (insect(visitor.body) || awake(visitor, sky.dark)) &&
  (!visitor.lure || lured(habitat, visitor.lure) > 0 || hosted(visitor, habitat) > 0 || !!haunting(visitor, habitat, sky.month))

export function weight(visitor: Visitor, habitat: Habitat, month: number) {
  const haunt = haunting(visitor, habitat, month)
  return visitor.rarity * (1 + (visitor.lure ? lured(habitat, visitor.lure) : 0) + hosted(visitor, habitat) + (haunt ? lured(habitat, haunt.lure) : 0))
}

export const visitorsOf = (body: Body) => VISITORS.filter((visitor) => visitor.body === body)

const RUN: Record<string, string> = {
  'spring,summer,autumn': 'Spring to autumn',
  'summer,autumn': 'Summer and autumn',
  'spring,summer': 'Spring and summer',
  'spring,autumn': 'Spring and autumn',
  'autumn,winter': 'Autumn and winter',
}
const capital = (word: string) => word[0].toUpperCase() + word.slice(1)

const WHERE: Record<Lure, string> = {
  blooms: 'among flowers in bloom',
  bath: 'at a bird bath',
  pond: 'over a pond',
  lamp: 'near a light',
  arch: 'on a trellis arch',
  nest_box: 'by a nest box',
  bee_hotel: 'at a bee hotel',
  log_pile: 'on a log pile',
  feeder: 'at a feeder',
  cover: 'on grass near trees',
  water: "at the water's edge",
}
const ANYWHERE: Record<Body, string> = {
  bird: 'on open grass',
  butterfly: 'over meadow flowers',
  bee: 'over meadow flowers',
  moth: 'near a light',
  mammal: 'on open grass',
  amphibian: 'in the garden',
  bat: 'over water and open grass',
  beetle: 'over long grass',
}

// "Near a light": where a visitor is to be found.
export const whereOf = ({ lure, body, aloft, overhead }: Visitor) =>
  overhead ? 'flying high overhead' : lure ? WHERE[lure] : aloft ? 'up on posts and fruiting shrubs' : ANYWHERE[body]

// "Summer nights, near a light": when and where to look for a visitor not yet in the guide.
export function hint(visitor: Visitor) {
  const { seasons, rain } = visitor
  const time = visitor.dusk ? 'evenings' : nocturnal(visitor) ? 'nights' : 'days'
  const when = migrates(visitor.key)
    ? 'Passing through in spring and autumn'
    : seasons.length === 4
      ? `Any ${time.slice(0, -1)} of the year`
      : `${RUN[seasons.join()] ?? capital(seasons[0])} ${time}`
  return `${when}, ${whereOf(visitor)}${rain ? ', rain or shine' : ''}`
}

const DREW: Record<Lure, string> = {
  blooms: 'Came for your flowers in bloom.',
  bath: 'Came to bathe in your bird bath.',
  pond: 'Hunts over your pond.',
  lamp: 'Drawn in by your lamp light.',
  arch: 'Came to your trellis arch.',
  nest_box: 'Fledged from your nest box.',
  bee_hotel: 'Nests in your bee hotel.',
  log_pile: 'Shelters in your log pile.',
  feeder: 'Feeds at your feeder.',
  cover: 'Came for the cover of your trees.',
  water: 'Sits at the edge of your water.',
}
const WANDERED: Record<Body, string> = {
  bird: 'Forages on your open grass.',
  butterfly: 'Drifted in over the meadow flowers.',
  bee: 'Works the meadow flowers.',
  moth: 'Drawn in by your lamp light.',
  mammal: 'Grazes on your open grass.',
  amphibian: 'Hunts insects in your garden after dark.',
  bat: 'Hunts insects over your water and grass after sunset.',
  beetle: 'Flashes over your long grass and meadow after sunset.',
}

const HAUNTED: Record<Lure, string> = {
  blooms: 'Comes to your flowers',
  bath: 'Bathes in your bird bath',
  pond: 'Hunts over your pond',
  lamp: 'Comes to your lamp light',
  arch: 'Comes to your trellis arch',
  cover: 'Keeps to the cover of your trees',
  water: 'Sits at the edge of your water',
  nest_box: 'Nests in your nest box',
  bee_hotel: 'Nests in your bee hotel',
  log_pile: 'Shelters by your log pile',
  feeder: 'Feeds at your feeder',
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
// "November to April", "March to April and October": the months as runs of the calendar.
function through(months: number[]) {
  if (months.length === 12) return 'all year'
  const runs: number[][] = []
  months.forEach((month, i) => (i && month === (months[i - 1] % 12) + 1 ? runs[runs.length - 1].push(month) : runs.push([month])))
  return runs.map((run) => [run[0], ...(run.length > 1 ? [run[run.length - 1]] : [])].map((month) => MONTHS[month - 1]).join(' to ')).join(' and ')
}

// What drew a visitor in, for its page in the guide, and the pieces it seeks out and when: "Forages on your open grass.
// Nests in your nest box, April to July."
export function drewIt({ key, lure, body, night, aloft, overhead, haunts = [] }: Visitor) {
  const drew = overhead
    ? 'Flew over in a high V.'
    : lure
      ? DREW[lure]
      : aloft
        ? 'Perched up off your ground.'
        : night && body === 'bird'
          ? 'Hunts over your open grass after dark.'
          : WANDERED[body]
  const food = FOODS[key]
  return [drew, ...(food ? [`Feeds on ${food.eats}.`] : []), ...haunts.map(({ lure, months }) => `${HAUNTED[lure]}, ${through(months)}.`)].join(' ')
}
