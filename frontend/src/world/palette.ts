import * as THREE from 'three'
import { hash, rng } from './plants/kit'
import { only, SEASONS, type SeasonMix } from './season'

// The world's colours in one place. Summer is the base look; every other season restates what it changes, and a
// blend of seasons mixes them, so the boundary weeks shift the whole world together.

export interface SkyTone {
  sky: number
  ground: number
  sun: number
  fog: number
  hemi: number
  power: number
  env: number
}

type Trio = [number, number, number]
type Pair = [number, number]

interface Look {
  grass: Trio
  worn: number
  wild: Trio
  shrub: number
  hedge: Pair
  border: number[]
  bloomShrub: number[]
  bareShrub: boolean
  ornamental: Trio | null
  path: Pair
  deck: Pair
  soil: Pair
  seam: number
  earth: number
  bedrock: number
  bark: number
  crowns: Trio[]
  pine: Trio
  shade: number
  bare: number
  bloom: number
  day: SkyTone
  dusk: SkyTone
  night: SkyTone
  noon: number
  dusky: number
}

const GREEN: Trio = [0x3f8f4f, 0x4fa35a, 0x66b86a]
const BLOSSOM: Trio[] = [
  [0xd4517f, 0xe46d97, 0xf08fb0],
  [0xe285a8, 0xee9fbb, 0xf7bcd0],
]
const AUTUMN: Trio[] = [
  [0xc8661c, 0xdc8126, 0xeb9e3a],
  [0xa63a1c, 0xbc4c24, 0xcf6232],
  [0xcf9416, 0xe0ac26, 0xeec443],
  [0x8a8a2a, 0xa49e36, 0xbcb248],
]

const SUMMER: Look = {
  grass: [0x5f9e45, 0x72ad50, 0x8bbd5a],
  worn: 0xb7b77a,
  wild: [0x86a548, 0xa8bf5a, 0xcfcf74],
  shrub: 0x5f9a4a,
  hedge: [0x3d7a3e, 0x4f8c45],
  border: [0xb48ad8, 0xf2d04a, 0xe8738a, 0xf6f1e4],
  // The flowering shrub is a bigleaf hydrangea: blue and white domes in summer only, gold leaves in autumn and bare in
  // winter (https://plants.ces.ncsu.edu/plants/hydrangea-macrophylla/).
  bloomShrub: [0xa9c4ef, 0xf4f1fb, 0x8fb0e6],
  bareShrub: false,
  ornamental: [0x4f8a3c, 0x62a046, 0x7bb455],
  path: [0xdcbc86, 0xe2c38f],
  deck: [0xc29462, 0xd8ab78],
  soil: [0x6b4a32, 0x725037],
  seam: 0x6a4a32,
  earth: 0x9a7650,
  bedrock: 0x7b6a5c,
  bark: 0x7a5a3a,
  crowns: [GREEN],
  pine: [0x2f7d55, 0x38906a, 0x45a57a],
  shade: 0x2f6a3a,
  bare: 0,
  bloom: 1,
  day: { sky: 0xe4f1ff, ground: 0xa08f6c, sun: 0xfff0d8, fog: 0xd7efff, hemi: 1, power: 2.5, env: 0.3 },
  dusk: { sky: 0x7f7dd0, ground: 0x4a3640, sun: 0xff8f4f, fog: 0x5a4780, hemi: 0.75, power: 1.7, env: 0.12 },
  night: { sky: 0x5650a0, ground: 0x3a2a26, sun: 0xb4c4ff, fog: 0x231b38, hemi: 0.6, power: 0.85, env: 0.07 },
  noon: 50,
  dusky: 0.7,
}

const LOOKS: Record<(typeof SEASONS)[number], Look> = {
  spring: {
    ...SUMMER,
    grass: [0x67aa47, 0x7fbd52, 0x9ccd62],
    worn: 0xc4c27e,
    wild: [0x6f9f45, 0x8cb752, 0xb3cf6a],
    shrub: 0x6aa84f,
    hedge: [0x4f9145, 0x66a84f],
    border: [0xf08fb0, 0xf6d24a, 0xf7f3ea, 0xa996dc],
    bloomShrub: [],
    ornamental: BLOSSOM[1],
    crowns: [
      [0x55a445, 0x6fbb50, 0x93d26a],
      [0x55a445, 0x6fbb50, 0x93d26a],
      [0x55a445, 0x6fbb50, 0x93d26a],
      ...BLOSSOM,
    ],
    pine: [0x327f55, 0x3e966a, 0x5ab27c],
    shade: 0x3b7a3c,
    day: { ...SUMMER.day, sky: 0xe6f5ff, sun: 0xfff6e6, fog: 0xdcf3ff },
  },
  summer: SUMMER,
  autumn: {
    ...SUMMER,
    grass: [0x84953f, 0x9ba248, 0xb5ae56],
    worn: 0xc9b47a,
    wild: [0xa98a42, 0xc6a352, 0xdcc174],
    shrub: 0xd0a23a,
    hedge: [0x4d7a3a, 0x6b8a3e],
    border: [0xc2552c, 0xe0a428, 0x8e2f3c, 0xd8833a],
    bloomShrub: [],
    ornamental: AUTUMN[1],
    crowns: [...AUTUMN, AUTUMN[0]],
    pine: [0x2a6e4e, 0x337d5c, 0x3e8e6a],
    shade: 0x6e3c1c,
    bloom: 0.3,
    day: { ...SUMMER.day, sky: 0xf0ede6, ground: 0xa8865c, sun: 0xffe2b8, fog: 0xece6da },
    dusk: { ...SUMMER.dusk, sun: 0xff8a40, fog: 0x6a4a78 },
  },
  winter: {
    ...SUMMER,
    grass: [0x5e8452, 0x7a8e5a, 0x92a064],
    worn: 0xb8a272,
    wild: [0x8c7648, 0xa68e56, 0xc0a66e],
    shrub: 0x5e8068,
    hedge: [0x2f5a40, 0x3c6a4a],
    border: [],
    bloomShrub: [],
    bareShrub: true,
    ornamental: null,
    path: [0xd2c4a6, 0xd9cbae],
    soil: [0x5c4433, 0x634a38],
    bark: 0x6a5444,
    crowns: [[0x44705a, 0x527e66, 0x678f78]],
    pine: [0x2c6050, 0x386e5e, 0x47806e],
    shade: 0x2c4a3c,
    bare: 0.7,
    bloom: 0.05,
    day: { sky: 0xbcd2f0, ground: 0x968c7c, sun: 0xffc285, fog: 0xdce6f0, hemi: 0.9, power: 2.7, env: 0.3 },
    night: { ...SUMMER.night, sky: 0x6a64b4, hemi: 0.72, power: 1 },
    noon: 26,
    dusky: 1,
  },
}

const tint = new THREE.Color()
const shadeTint = new THREE.Color()

function blendColor(mix: SeasonMix, pick: (look: Look) => number, target = new THREE.Color()) {
  target.setRGB(0, 0, 0)
  for (const season of SEASONS) if (mix[season]) target.add(tint.setHex(pick(LOOKS[season])).multiplyScalar(mix[season]))
  return target
}

const blendValue = (mix: SeasonMix, pick: (look: Look) => number) =>
  SEASONS.reduce((sum, season) => sum + pick(LOOKS[season]) * mix[season], 0)

function blendTone(mix: SeasonMix, pick: (look: Look) => SkyTone): SkyTone {
  const color = (key: 'sky' | 'ground' | 'sun' | 'fog') => blendColor(mix, (look) => pick(look)[key]).getHex()
  const value = (key: 'hemi' | 'power' | 'env') => blendValue(mix, (look) => pick(look)[key])
  return {
    sky: color('sky'),
    ground: color('ground'),
    sun: color('sun'),
    fog: color('fog'),
    hemi: value('hemi'),
    power: value('power'),
    env: value('env'),
  }
}

export interface LightTone {
  day: SkyTone
  dusk: SkyTone
  night: SkyTone
  noon: number
  dusky: number
}

export const lightTone = (mix: SeasonMix): LightTone => ({
  day: blendTone(mix, (look) => look.day),
  dusk: blendTone(mix, (look) => look.dusk),
  night: blendTone(mix, (look) => look.night),
  noon: blendValue(mix, (look) => look.noon),
  dusky: blendValue(mix, (look) => look.dusky),
})

export const SUMMER_LIGHT = lightTone(only('summer'))

export function worldLook(mix: SeasonMix) {
  const color = (pick: (look: Look) => number) => blendColor(mix, pick)
  const main = LOOKS[SEASONS.reduce((best, season) => (mix[season] > mix[best] ? season : best))]
  const pair = (pick: (look: Look) => Pair): [THREE.Color, THREE.Color] => [
    color((look) => pick(look)[0]),
    color((look) => pick(look)[1]),
  ]
  return {
    mix,
    grass: [0, 1, 2].map((i) => color((look) => look.grass[i])),
    worn: color((look) => look.worn),
    wild: [0, 1, 2].map((i) => color((look) => look.wild[i])),
    shrub: color((look) => look.shrub),
    hedge: pair((look) => look.hedge),
    pine: [0, 1, 2].map((i) => color((look) => look.pine[i])),
    // Flowers and a tree in leaf or bare are one season's or another's, never a blend.
    border: main.border,
    bloomShrub: main.bloomShrub,
    bareShrub: main.bareShrub,
    ornamental: main.ornamental,
    ground: { path: pair((look) => look.path), soil: pair((look) => look.soil) },
    deck: pair((look) => look.deck),
    seam: color((look) => look.seam).getHex(),
    earth: color((look) => look.earth).getHex(),
    bedrock: color((look) => look.bedrock).getHex(),
    bark: color((look) => look.bark).getHex(),
    bloom: blendValue(mix, (look) => look.bloom),
  }
}

export type WorldLook = ReturnType<typeof worldLook>

export interface TreeSpot {
  x: number
  z: number
  pine: boolean
}

// One tree's look this season, seeded by where it stands so it is the same after a reload: which crown colours it
// takes from its season's choices, how much it leans to the season's shade, whether it is bare and whether it is in
// blossom.
export function treeLook(mix: SeasonMix, { x, z, pine }: TreeSpot, shading: number) {
  const random = rng(hash(`tree:${x.toFixed(3)},${z.toFixed(3)}`))
  const pick = random()
  const bare = !pine && random() < blendValue(mix, (look) => look.bare)
  const trio = (look: Look) => (pine ? look.pine : look.crowns[Math.floor(pick * look.crowns.length)])
  return {
    bare,
    blossom: !pine && !bare && mix.spring > 0 && BLOSSOM.includes(trio(LOOKS.spring)),
    crown(layer: number, target: THREE.Color) {
      target.setRGB(0, 0, 0)
      for (const season of SEASONS) {
        const look = LOOKS[season]
        if (!mix[season]) continue
        target.add(tint.setHex(trio(look)[layer]).lerp(shadeTint.setHex(look.shade), shading).multiplyScalar(mix[season]))
      }
      return target
    },
  }
}

// Landscaping's own stones, bricks and bark, the same all year; the season lies on top of them.
export const LANDSCAPE = {
  gravel: [0xc9bfae, 0xb3a893, 0xd8cfbf, 0x9e9483, 0xbfae95],
  gravelFill: 0x8f8471,
  pathGravel: [0xe2d2b0, 0xd2bf98, 0xeadfc6, 0xc4ae88],
  pathFill: 0xa8916c,
  flagstone: [0xb9b1a2, 0xa89f8e, 0xc7bfae, 0x9d9a8c, 0xbfae93],
  cobble: [0xa9a397, 0x958f84, 0xbab3a5, 0x8a877d],
  grout: 0x7d7364,
  brick: [0xb5603f, 0xa4513a, 0xc2714d, 0x9a4a35, 0xb86a4a],
  mortar: 0xcdbfa8,
  mulch: [0x5a3825, 0x6e4630, 0x825638, 0x4a2e1e],
  soil: [0x4a3222, 0x6a4a32],
  kerb: 0x8a7a64,
} as const

export const LITTER = [AUTUMN[0][1], AUTUMN[1][1], AUTUMN[2][2], AUTUMN[3][1], 0x9a6434, 0xc77f3a]
export const PETALS = [BLOSSOM[0][1], BLOSSOM[0][2], BLOSSOM[1][1], BLOSSOM[1][2]]

// What the seasons do to a potted plant's leaves: fresh green as a deciduous plant leafs out under its blossom, the
// autumn trios, and the cold dull green an evergreen leans towards in winter.
export const FOLIAGE = {
  fresh: '#8fcd5e',
  blush: '#e46d97',
  autumn: AUTUMN.slice(0, 3).flatMap((trio) => trio.slice(0, 2).map((hex) => `#${hex.toString(16).padStart(6, '0')}`)),
  chill: '#4b6455',
}

export const MEADOW = {
  blade: 0xd8e6c2,
  stem: 0x5d8f42,
  clover: 0xe4f0cc,
  pebbles: [0xb3ac9e, 0x9c968a, 0xc2b8a3],
  daisy: [0xf6f2e4, 0xe9b43a],
  buttercup: [0xf3c94a, 0xd9902a],
  bluebell: [0xa996dc, 0xf2e4a6],
  seed: 0xf4ead0,
  leafy: [0xe6eedc, 0xd4dec8],
  straw: 0xc9b26e,
  russet: 0xa8643c,
} as const
