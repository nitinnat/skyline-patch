import type { FarmBed, Grown, PlanItem, Plans } from '../api/types'
import type { Block } from './squares'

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

// The latest crop of the same family his beds grew on any of these squares in the sourced years before the season.
export function sameFamily({ years, grown }: Plans['rotation'], season: PlanSeason, decorationId: number, block: Block, family: string | null) {
  const since = `${Number(season.starts.slice(0, 4)) - years}${season.starts.slice(4)}`
  return grown.find(
    (one) =>
      one.family === family &&
      one.decoration_id === decorationId &&
      one.started >= since &&
      one.started < season.starts &&
      one.x < block.x + block.w &&
      block.x < one.x + one.w &&
      one.y < block.y + block.h &&
      block.y < one.y + one.h,
  )
}

export function rotationLine(grown: Grown, season: PlanSeason) {
  const [year, name] = grown.season.split('-')
  const when = name === season.key.slice(5) && Number(year) + 1 === Number(season.key.slice(0, 4)) ? `last ${name}` : `in ${name} ${year}`
  return `${grown.name} grew here ${when}; the same family, ${grown.family}.`
}
