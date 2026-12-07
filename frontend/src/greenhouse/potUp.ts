import type { Crop, FarmBed, Light, PotSize, Sowing, Sun, TodayArea, TodayPot } from '../api/types'
import { freeSquares, hasRoom } from '../beds/squares'

const SIZES: PotSize[] = ['S', 'M', 'L']
// How much sun a spot gets by the way it faces, as the look-in quests judge a window: south and west strong, north dim.
const SPOTS = ['Shady', 'Part sun', 'Sunny'] as const
const exposure = (sun: Sun) => (['S', 'SW', 'W'].includes(sun) ? 2 : ['N', 'NE', 'NW'].includes(sun) ? 0 : 1)
const LIKES: Record<Light, [number, number]> = { full_sun: [2, 2], part_sun: [1, 2], shade: [0, 1] }

// The pot a seedling grows into, by how far it spreads grown: lettuce a small one, basil a medium, a tomato a large.
export const wantedSize = (spreadIn: number | null): PotSize => (spreadIn === null ? 'M' : spreadIn < 12 ? 'S' : spreadIn < 20 ? 'M' : 'L')

export interface PotChoice {
  pot: TodayPot
  area: TodayArea
  suits: boolean
  notes: { text: string; good: boolean }[]
}

// The garden's pots a seedling can move up into, never a tray or a vegetable bed, best first: empty, with the room it
// will want and the light it likes, each saying why.
export function potChoices(seedling: Pick<Sowing, 'name' | 'light' | 'spread_in'>, areas: TodayArea[], beds: number[]): PotChoice[] {
  const wanted = SIZES.indexOf(wantedSize(seedling.spread_in))
  return areas
    .filter(({ id, kind }) => kind !== 'nursery' && !beds.includes(id))
    .flatMap((area) =>
      area.pots.map((pot) => {
        const roomy = SIZES.indexOf(pot.size) >= wanted
        const spot = exposure(area.sun)
        const [least, most] = seedling.light ? LIKES[seedling.light] : [0, 2]
        const lit = spot >= least && spot <= most
        const light = seedling.light
          ? [{ text: lit ? SPOTS[spot] : `${SPOTS[spot]}, too ${spot < least ? 'dark' : 'bright'} for it`, good: lit }]
          : []
        return {
          pot,
          area,
          suits: !pot.plants.length && roomy && lit,
          notes: [...light, { text: roomy ? 'Room to grow' : 'Too small for it', good: roomy }],
        }
      }),
    )
    .sort((a, b) => score(b) - score(a))
}

export interface BedChoice {
  bed: FarmBed
  room: boolean
  free: number
}

// The vegetable beds seedlings can plant out in, those with a free block for one of them first.
export const bedChoices = ({ span }: Pick<Crop, 'span'>, beds: FarmBed[]): BedChoice[] =>
  beds.map((bed) => ({ bed, room: hasRoom(bed, span), free: freeSquares(bed) })).sort((a, b) => Number(b.room) - Number(a.room))

const score =({ pot, notes }: PotChoice) => Number(!pot.plants.length) + notes.filter(({ good }) => good).length
