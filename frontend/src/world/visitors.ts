import type { Season } from './season'

export type Body = 'butterfly' | 'bee' | 'bird' | 'moth'
export type Lure = 'blooms' | 'bath' | 'pond' | 'lamp' | 'arch'

// Each part of a body takes its colour from its visitor; a part a visitor lacks (a crest, an owl's round face and ear
// tufts, swallowtails, a dragonfly's long abdomen) is left out. The order is the column order of the shader's paint
// table.
export const PARTS = {
  bird: ['back', 'belly', 'crown', 'mask', 'cheek', 'wing', 'tail', 'beak', 'legs', 'crest', 'hood', 'disc', 'eyes', 'pupils', 'tufts'],
  butterfly: ['body', 'base', 'band', 'tip', 'hind', 'edge', 'tails'],
  bee: ['dark', 'light', 'head', 'wings', 'thorax', 'abdomen', 'blades'],
} as const
export const ZONES = 15

type Part<B extends keyof typeof PARTS> = (typeof PARTS)[B][number]
export type Paint<B extends keyof typeof PARTS = keyof typeof PARTS> = Partial<Record<Part<B>, number>>

interface Rules {
  key: string
  name: string
  seasons: Season[]
  lure: Lure | null
  // How often it comes when it may, before what draws it adds to that.
  rarity: number
  size: number
  // Birds that stay out in the rain.
  rain?: boolean
  // Birds that come after dark rather than by day.
  night?: boolean
  // Moths that fly on cold nights.
  hardy?: boolean
  speed?: number
}

export type Visitor = Rules &
  ({ body: 'bird'; paint: Paint<'bird'> } | { body: 'butterfly' | 'moth'; paint: Paint<'butterfly'> } | { body: 'bee'; paint: Paint<'bee'> })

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
    paint: { back: 0x6b6259, belly: 0xc8642e, crown: 0x3a3532, mask: 0x3a3532, cheek: 0x3f3a36, wing: 0x5f564e, tail: 0x3d3834, beak: 0xd9a531 },
  },
  {
    key: 'american_goldfinch',
    name: 'American goldfinch',
    body: 'bird',
    seasons: WARM,
    lure: 'blooms',
    rarity: 0.5,
    size: 0.78,
    paint: { back: 0xe8c22a, belly: 0xf1d23c, crown: 0x1e1b19, mask: 0xe8c22a, cheek: 0xeec832, wing: 0x23201d, tail: 0x2a2622, beak: 0xe7a77a },
  },
  {
    key: 'black_capped_chickadee',
    name: 'Black-capped chickadee',
    body: 'bird',
    seasons: ALL,
    lure: null,
    rarity: 0.8,
    size: 0.78,
    paint: { back: 0x8c8c86, belly: 0xe9e0cc, crown: 0x1c1b1a, mask: 0x1c1b1a, cheek: 0xf4f1ea, wing: 0x75777a, tail: 0x6c6e70, beak: 0x2a2826 },
  },
  {
    key: 'house_wren',
    name: 'House wren',
    body: 'bird',
    seasons: ['spring', 'summer'],
    lure: null,
    rarity: 0.6,
    size: 0.72,
    paint: { back: 0x7a5b40, belly: 0xb79a7a, crown: 0x75573d, mask: 0x8c6f53, cheek: 0x8a6c50, wing: 0x664a33, tail: 0x5e4430, beak: 0x4a3a2c },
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
    paint: { back: 0x7d6047, belly: 0xe2d6c1, crown: 0x6f4f38, mask: 0x9a8a78, cheek: 0xa69582, wing: 0x6f523b, tail: 0x634935, beak: 0x6b5a4a },
  },
  {
    key: 'northern_cardinal',
    name: 'Northern cardinal',
    body: 'bird',
    seasons: ALL,
    lure: 'bath',
    rarity: 0.5,
    size: 1.05,
    paint: { back: 0xa8282a, belly: 0xc23331, crown: 0xc03030, mask: 0x1c1716, cheek: 0xb92e2e, wing: 0x8e2426, tail: 0x87262a, beak: 0xe0702f, crest: 0xc03030 },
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
    paint: { back: 0x55595f, belly: 0xece9e2, crown: 0x4a4e54, mask: 0x4a4e54, cheek: 0x4f5359, wing: 0x4b4f55, tail: 0x45494f, beak: 0xe6b9b0 },
  },
  {
    key: 'eastern_bluebird',
    name: 'Eastern bluebird',
    body: 'bird',
    seasons: WARM,
    lure: 'bath',
    rarity: 0.4,
    size: 0.92,
    paint: { back: 0x3f6fb0, belly: 0xc3713f, crown: 0x4277bb, mask: 0x3a68a6, cheek: 0x4073b4, wing: 0x3b6bb0, tail: 0x34609f, beak: 0x2a2826 },
  },
  {
    key: 'blue_jay',
    name: 'Blue jay',
    body: 'bird',
    seasons: ALL,
    lure: 'bath',
    rarity: 0.35,
    size: 1.3,
    paint: { back: 0x5a86c0, belly: 0xe6e8ea, crown: 0x5f8dc8, mask: 0x23262b, cheek: 0xdde2e6, wing: 0x3f74c0, tail: 0x3a6db5, beak: 0x24272b, crest: 0x6390c9 },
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
    paint: {
      back: 0x7f7c76,
      belly: 0xc9c3b6,
      crown: 0x716e69,
      mask: 0xb9b2a4,
      cheek: 0xa8a194,
      wing: 0x6c6964,
      tail: 0x63615c,
      beak: 0x8a8460,
      hood: 0x77746e,
      disc: 0xb5ae9f,
      eyes: 0xe8c23a,
      pupils: 0x1a1816,
      tufts: 0x6f6c66,
    },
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
    paint: {
      back: 0x6e5641,
      belly: 0xc4a982,
      crown: 0x5f4a37,
      mask: 0xb98a57,
      cheek: 0xe2d7c2,
      wing: 0x5d4836,
      tail: 0x574333,
      beak: 0x2e2a26,
      hood: 0x684f3b,
      disc: 0xbf8a52,
      eyes: 0xf0b62a,
      pupils: 0x1a1816,
      tufts: 0x5a4433,
    },
  },
  {
    key: 'monarch',
    name: 'Monarch',
    body: 'butterfly',
    seasons: ['summer', 'autumn'],
    lure: 'blooms',
    rarity: 0.6,
    size: 1.15,
    paint: { body: 0x1f1b18, base: 0xd9721e, band: 0xe0801f, tip: 0x1d1a17, hind: 0xd8731f, edge: 0x1f1b18 },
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
    paint: { body: 0x23201c, base: 0xf0cf4a, band: 0xe9c43d, tip: 0x25211d, hind: 0xeac442, edge: 0x2b3448, tails: 0x23201c },
  },
  {
    key: 'cabbage_white',
    name: 'Cabbage white',
    body: 'butterfly',
    seasons: WARM,
    lure: null,
    rarity: 1,
    size: 0.85,
    paint: { body: 0x3a3632, base: 0xeceadf, band: 0xf3f1e8, tip: 0x45423e, hind: 0xeeead6, edge: 0xefead8 },
  },
  {
    key: 'red_admiral',
    name: 'Red admiral',
    body: 'butterfly',
    seasons: WARM,
    lure: 'arch',
    rarity: 0.6,
    size: 1,
    paint: { body: 0x1f1b19, base: 0x26211e, band: 0xd4532a, tip: 0x2a2522, hind: 0x29231f, edge: 0xcf4f28 },
  },
  {
    key: 'painted_lady',
    name: 'Painted lady',
    body: 'butterfly',
    seasons: ['summer', 'autumn'],
    lure: 'blooms',
    rarity: 0.7,
    size: 0.95,
    paint: { body: 0x3a2f26, base: 0xd88d4a, band: 0xe29a52, tip: 0x2c2520, hind: 0xd88a48, edge: 0x6b4a33 },
  },
  {
    key: 'clouded_sulphur',
    name: 'Clouded sulphur',
    body: 'butterfly',
    seasons: WARM,
    lure: null,
    rarity: 0.8,
    size: 0.82,
    paint: { body: 0x6b6a3a, base: 0xeee27a, band: 0xf2e683, tip: 0x5b5a3a, hind: 0xeadd73, edge: 0xe6d86e },
  },
  {
    key: 'spring_azure',
    name: 'Spring azure',
    body: 'butterfly',
    seasons: ['spring'],
    lure: null,
    rarity: 0.7,
    size: 0.6,
    paint: { body: 0x4b4f5c, base: 0x9db8e6, band: 0xa9c2ec, tip: 0x5d6475, hind: 0x9fb9e4, edge: 0xc8d6ee },
  },
  {
    key: 'mourning_cloak',
    name: 'Mourning cloak',
    body: 'butterfly',
    seasons: ['spring', 'autumn'],
    lure: null,
    rarity: 0.35,
    size: 1.15,
    paint: { body: 0x2b201c, base: 0x4c2c27, band: 0x55302a, tip: 0xe6d6a6, hind: 0x4f2d28, edge: 0xe2d09e },
  },
  {
    key: 'luna_moth',
    name: 'Luna moth',
    body: 'moth',
    seasons: ['summer'],
    lure: 'lamp',
    rarity: 0.3,
    size: 1.55,
    paint: { body: 0xe8ecd9, base: 0xb9dca2, band: 0xbfe0a8, tip: 0xa9cf92, hind: 0xb6daa0, edge: 0xc9a868, tails: 0xb3d79c },
  },
  {
    key: 'rosy_maple_moth',
    name: 'Rosy maple moth',
    body: 'moth',
    seasons: ['summer'],
    lure: 'lamp',
    rarity: 0.5,
    size: 0.8,
    paint: { body: 0xf0d462, base: 0xe58ba6, band: 0xf2dc78, tip: 0xe48aa5, hind: 0xf3dd7c, edge: 0xe590aa },
  },
  {
    key: 'miller_moth',
    name: 'Miller moth',
    body: 'moth',
    seasons: WARM,
    lure: 'lamp',
    rarity: 1,
    size: 0.78,
    paint: { body: 0x8c7d68, base: 0xa89880, band: 0xb6a68c, tip: 0x8d7f6a, hind: 0xc2b49a, edge: 0xa29379 },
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
    paint: { body: 0x8a7f6c, base: 0xa59a84, band: 0x968b75, tip: 0x8d826d, hind: 0xbdb4a2, edge: 0x9b907b },
  },
  {
    key: 'honeybee',
    name: 'Honeybee',
    body: 'bee',
    seasons: WARM,
    lure: null,
    rarity: 1,
    size: 0.9,
    paint: { dark: 0x3a2a1c, light: 0xc98a33, head: 0x2e241b, wings: 0xdfe8ee },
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
    paint: { dark: 0x1d1a17, light: 0xe8bd3a, head: 0x1d1a17, wings: 0xc9d0d4 },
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
    paint: { dark: 0x24201a, light: 0xe9c53a, head: 0x6b3a22, wings: 0xe6eef2 },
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
    paint: { head: 0x6aa84f, thorax: 0x5f9e47, abdomen: 0x4f7fb8, blades: 0xe6eef2 },
  },
]

// Where creatures go and what is on the farm to draw them. `blooms` are his own flowering pots and flower beds; the
// meadow's flowers count among `flowers` but draw no one in particular.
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

const LURED: Record<Lure, keyof Habitat> = { blooms: 'blooms', bath: 'baths', pond: 'ponds', lamp: 'lamps', arch: 'arches' }

// How many spots each thing that draws visitors offers them.
export const SPOTS: Record<Lure, number> = { blooms: 1, bath: 3, pond: 4, lamp: 1, arch: 3 }

// How many of what draws a visitor are on the farm, counting at most four.
export const lured = (habitat: Habitat, lure: Lure) => Math.min(4, habitat[LURED[lure]].length / SPOTS[lure])

// From this much dark on, the day birds have gone to roost and the night birds are out.
export const NIGHT = 0.5

export const nocturnal = ({ body, night }: Visitor) => body === 'moth' || !!night

// A visitor may come in its seasons, in weather it accepts and cold it can fly in, once what draws it is on the farm. A
// bird comes in its own half of the day; whether it is the hour for insects is the census's to say.
export const welcome = (visitor: Visitor, habitat: Habitat, sky: Sky) =>
  visitor.seasons.includes(sky.season) &&
  (sky.wet < 0.05 || !!visitor.rain) &&
  (!sky.cold || visitor.body === 'bird' || !!visitor.hardy) &&
  (visitor.body !== 'bird' || !!visitor.night === sky.dark >= NIGHT) &&
  (!visitor.lure || lured(habitat, visitor.lure) > 0)

export const weight = (visitor: Visitor, habitat: Habitat) => visitor.rarity * (1 + (visitor.lure ? lured(habitat, visitor.lure) : 0))

// The colour of each part of a visitor's body, in the order of PARTS, and undefined for a part it lacks.
export function coloursOf(visitor: Visitor) {
  const paint: Partial<Record<string, number>> = { legs: 0x9b7b5e, ...visitor.paint }
  return PARTS[visitor.body === 'moth' ? 'butterfly' : visitor.body].map((part) => paint[part])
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
}
const ANYWHERE: Record<Body, string> = { bird: 'on open grass', butterfly: 'over meadow flowers', bee: 'over meadow flowers', moth: 'near a light' }

// "Near a light": where a visitor is to be found.
export const whereOf = ({ lure, body }: Visitor) => (lure ? WHERE[lure] : ANYWHERE[body])

// "Summer nights, near a light": when and where to look for a visitor not yet in the guide.
export function hint(visitor: Visitor) {
  const { seasons, rain } = visitor
  const time = nocturnal(visitor) ? 'nights' : 'days'
  const when = seasons.length === 4 ? `Any ${time.slice(0, -1)} of the year` : `${RUN[seasons.join()] ?? capital(seasons[0])} ${time}`
  return `${when}, ${whereOf(visitor)}${rain ? ', rain or shine' : ''}`
}

const DREW: Record<Lure, string> = {
  blooms: 'Came for your flowers in bloom.',
  bath: 'Came to bathe in your bird bath.',
  pond: 'Hunts over your pond.',
  lamp: 'Drawn in by your lamp light.',
  arch: 'Came to your trellis arch.',
}
const WANDERED: Record<Body, string> = {
  bird: 'Forages on your open grass.',
  butterfly: 'Drifted in over the meadow flowers.',
  bee: 'Works the meadow flowers.',
  moth: 'Drawn in by your lamp light.',
}

// One line on what drew a visitor in, for its page in the guide.
export const drewIt = ({ lure, body, night }: Visitor) => (lure ? DREW[lure] : night ? 'Hunts over your open grass after dark.' : WANDERED[body])
