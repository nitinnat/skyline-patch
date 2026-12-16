import type { FarmOut } from '../api/types'
import { SEASONS, type Season } from '../world/season'

export const SEASON_NAMES: Record<Season, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' }

// The winter in the north and the summer in the south start in December and run into the next year.
export const seasonTitle = ({ season, start }: { season: Season; start: string }) => {
  const year = Number(start.slice(0, 4))
  return `${SEASON_NAMES[season]} ${start.endsWith('-12-01') ? `${year} to ${year + 1}` : year}`
}

export const SEASON_TINTS: Record<Season, string> = {
  spring: 'bg-[#fbeef1] ring-[#e7b3c2]/70',
  summer: 'bg-sun-soft ring-sun/35',
  autumn: 'bg-[#f9e7d6] ring-[#d58a4c]/45',
  winter: 'bg-water-soft ring-water/25',
}

export function collection({ catalogue, decorations }: Pick<FarmOut, 'catalogue' | 'decorations'>) {
  const owned = new Set(decorations.map(({ item_key }) => item_key))
  return SEASONS.map((season) => {
    const slots = catalogue.filter((item) => item.season === season).map((item) => ({ item, owned: owned.has(item.key) }))
    return { season, slots, complete: slots.every((slot) => slot.owned) }
  })
}

const KEY = 'garden.collection-chimed'

const isSeason = (value: unknown): value is Season => SEASONS.some((season) => season === value)

function chimed(): Season[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter(isSeason) : []
  } catch {
    return []
  }
}

// Each completed season is celebrated once on this device, the first time its row is seen complete.
export const uncelebrated = (complete: Season[]) => complete.filter((season) => !chimed().includes(season))

export function celebrate(seasons: Season[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify([...chimed(), ...seasons]))
  } catch {
    // Blocked storage celebrates again on the next visit, which does no harm.
  }
}
