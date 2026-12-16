import type { FarmBed, PlanItem, Plans } from '../api/types'

export type PlanSeason = Plans['seasons'][number]

const NAMES: Record<string, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' }

export const seasonName = ({ key }: PlanSeason) => NAMES[key.slice(5)]

// A season that starts in December runs into the next year, and is named for both.
export function seasonTitle(season: PlanSeason) {
  const year = Number(season.starts.slice(0, 4))
  const span = season.starts.slice(5, 7) === '12' ? `${year}–${String((year + 1) % 100).padStart(2, '0')}` : `${year}`
  return `${seasonName(season)} ${span}`
}

// The bed as the season's plan has it: each planned crop stands in for a planting, so the squares draw and pick it as
// they do a real one. Items a resize has left outside the bed are not drawn.
export const plannedBed = (bed: FarmBed, items: PlanItem[]): FarmBed => ({
  ...bed,
  plantings: items
    .filter((item) => item.decoration_id === bed.decoration_id && item.x + item.w <= bed.w && item.y + item.h <= bed.h)
    .map(({ id, x, y, w, h, count }) => ({ plant_id: id, x, y, w, h, count, sown_on: null, planted_out_on: null })),
})
