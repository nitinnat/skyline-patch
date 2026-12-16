import { DIETS, type HostSpot } from './hosts'
import type { Season } from './season'

export type Body = 'butterfly' | 'bee' | 'bird' | 'moth' | 'mammal' | 'amphibian'
export type Lure = 'blooms' | 'bath' | 'pond' | 'lamp' | 'arch' | 'cover' | 'water'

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
  // Where its habits here come from.
  source?: string
}

const ALL: Season[] = ['spring', 'summer', 'autumn', 'winter']
const WARM: Season[] = ['spring', 'summer', 'autumn']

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
  },
  {
    key: 'black_capped_chickadee',
    name: 'Black-capped chickadee',
    body: 'bird',
    seasons: ALL,
    lure: null,
    rarity: 0.8,
    size: 0.78,
  },
  {
    key: 'house_wren',
    name: 'House wren',
    body: 'bird',
    seasons: ['spring', 'summer'],
    lure: null,
    rarity: 0.6,
    size: 0.72,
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
  },
  {
    key: 'northern_cardinal',
    name: 'Northern cardinal',
    body: 'bird',
    seasons: ALL,
    lure: 'bath',
    rarity: 0.5,
    size: 1.05,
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
  },
  {
    key: 'eastern_bluebird',
    name: 'Eastern bluebird',
    body: 'bird',
    seasons: WARM,
    lure: 'bath',
    rarity: 0.4,
    size: 0.92,
  },
  {
    key: 'blue_jay',
    name: 'Blue jay',
    body: 'bird',
    seasons: ALL,
    lure: 'bath',
    rarity: 0.35,
    size: 1.3,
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
  {
    key: 'mourning_cloak',
    name: 'Mourning cloak',
    body: 'butterfly',
    seasons: ['spring', 'autumn'],
    lure: null,
    rarity: 0.35,
    size: 1.15,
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
]

// Where creatures go and what is on the farm to draw them. `blooms` are his own flowering pots and flower beds; the
// meadow's flowers count among `flowers` but draw no one in particular. `hosts` are his pots in leaf, by genus.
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
}

const LURED: Record<Lure, Exclude<keyof Habitat, 'hosts'>> = {
  blooms: 'blooms',
  bath: 'baths',
  pond: 'ponds',
  lamp: 'lamps',
  arch: 'arches',
  cover: 'shelter',
  water: 'banks',
}

// How many spots each thing that draws visitors offers them.
export const SPOTS: Record<Lure, number> = { blooms: 1, bath: 3, pond: 4, lamp: 1, arch: 3, cover: 4, water: 4 }

// How many of what draws a visitor are on the farm, counting at most four.
export const lured = (habitat: Habitat, lure: Lure) => Math.min(4, habitat[LURED[lure]].length / SPOTS[lure])

// How many pots hold plants a visitor's caterpillars eat, counting at most four like `lured`.
export function hosted({ key }: Visitor, habitat: Habitat) {
  let count = 0
  for (const { genus } of DIETS[key]?.hosts ?? []) count += habitat.hosts.get(genus)?.length ?? 0
  return Math.min(4, count)
}

export const hostSpots = ({ key }: Visitor, habitat: Habitat) =>
  (DIETS[key]?.hosts ?? []).flatMap(({ genus }) => habitat.hosts.get(genus) ?? [])

// From this much dark on, the day birds have gone to roost and the night birds are out; from DUSK on, the animals of
// the evening.
export const NIGHT = 0.5
const DUSK = 0.2

export const nocturnal = ({ body, night, dusk }: Visitor) => body === 'moth' || !!night || !!dusk

export const insect = (body: Body) => body === 'butterfly' || body === 'bee' || body === 'moth'

const awake = ({ night, dusk }: Visitor, dark: number) => (dusk ? dark >= DUSK : !!night === dark >= NIGHT)

// A visitor may come in its seasons, in weather it accepts and cold it can be out in, once what draws it is on the
// farm. Birds and animals come in their own hours; whether it is the hour for insects is the census's to say. A plant
// its caterpillars eat draws it as a lure does.
export const welcome = (visitor: Visitor, habitat: Habitat, sky: Sky) =>
  visitor.seasons.includes(sky.season) &&
  (sky.wet < 0.05 || !!visitor.rain) &&
  (!sky.cold || visitor.body === 'bird' || visitor.body === 'mammal' || !!visitor.hardy) &&
  (insect(visitor.body) || awake(visitor, sky.dark)) &&
  (!visitor.lure || lured(habitat, visitor.lure) > 0 || hosted(visitor, habitat) > 0)

export const weight = (visitor: Visitor, habitat: Habitat) =>
  visitor.rarity * (1 + (visitor.lure ? lured(habitat, visitor.lure) : 0) + hosted(visitor, habitat))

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
}

// "Near a light": where a visitor is to be found.
export const whereOf = ({ lure, body }: Visitor) => (lure ? WHERE[lure] : ANYWHERE[body])

// "Summer nights, near a light": when and where to look for a visitor not yet in the guide.
export function hint(visitor: Visitor) {
  const { seasons, rain } = visitor
  const time = visitor.dusk ? 'evenings' : nocturnal(visitor) ? 'nights' : 'days'
  const when = seasons.length === 4 ? `Any ${time.slice(0, -1)} of the year` : `${RUN[seasons.join()] ?? capital(seasons[0])} ${time}`
  return `${when}, ${whereOf(visitor)}${rain ? ', rain or shine' : ''}`
}

const DREW: Record<Lure, string> = {
  blooms: 'Came for your flowers in bloom.',
  bath: 'Came to bathe in your bird bath.',
  pond: 'Hunts over your pond.',
  lamp: 'Drawn in by your lamp light.',
  arch: 'Came to your trellis arch.',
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
}

// One line on what drew a visitor in, for its page in the guide.
export const drewIt = ({ lure, body, night }: Visitor) =>
  lure ? DREW[lure] : night && body === 'bird' ? 'Hunts over your open grass after dark.' : WANDERED[body]
