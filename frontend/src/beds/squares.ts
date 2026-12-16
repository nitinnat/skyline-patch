import type { ColdCrop, Crop, FarmBed } from '../api/types'
import { dayName } from '../farm/DaysAhead'
import { plantedSquares } from './layout'

export type Square = { x: number; y: number }
export type Block = Square & { w: number; h: number }

// Planning a bed: nothing chosen, a drag across squares under way (`again` when it changes a block already chosen,
// so the planting form stays), a block of free squares chosen to plant (`keyed` when it is one square picked from the
// keyboard, which grows to fit the crop), or a planting looked at.
export type Plan =
  | { kind: 'idle' }
  | { kind: 'dragging'; from: Square; to: Square; again: boolean }
  | { kind: 'chosen'; block: Block; keyed?: true }
  | { kind: 'viewing'; plantId: number }

export type PlanEvent =
  | { type: 'press'; square: Square }
  | { type: 'pick'; square: Square }
  | { type: 'move'; square: Square }
  | { type: 'release' }
  | { type: 'clear' }

export const IDLE: Plan = { kind: 'idle' }

export const composing = (plan: Plan) => plan.kind === 'chosen' || (plan.kind === 'dragging' && plan.again)

export const blockOf = (from: Square, to: Square): Block => ({
  x: Math.min(from.x, to.x),
  y: Math.min(from.y, to.y),
  w: Math.abs(from.x - to.x) + 1,
  h: Math.abs(from.y - to.y) + 1,
})

const squaresOf = ({ x, y, w, h }: Block) => Array.from({ length: w * h }, (_, i) => `${x + (i % w)},${y + Math.floor(i / w)}`)

export const covers = (block: Block, { x, y }: Square) => x >= block.x && x < block.x + block.w && y >= block.y && y < block.y + block.h

export const plantingAt = (bed: FarmBed, square: Square) => bed.plantings.find((planting) => covers(planting, square))

export const isFree = (bed: FarmBed, block: Block) => {
  const planted = plantedSquares(bed)
  return squaresOf(block).every((square) => !planted.has(square))
}

export const freeSquares = (bed: FarmBed) => bed.w * bed.h - plantedSquares(bed).size

const holds = (bed: FarmBed, block: Block) =>
  block.x >= 0 && block.y >= 0 && block.x + block.w <= bed.w && block.y + block.h <= bed.h && isFree(bed, block)

// Whether a free block `span` squares a side, the room one plant of a crop takes, is left anywhere in the bed.
export const hasRoom = (bed: FarmBed, span: number) =>
  Array.from({ length: bed.w * bed.h }, (_, i): Block => ({ x: i % bed.w, y: Math.floor(i / bed.w), w: span, h: span })).some((block) =>
    holds(bed, block),
  )

// The squares a plan holds for a crop that takes `span` squares a side. A keyed square grows to the first free block
// of that size it is part of, down and right of it before up and left.
export function blockIn(bed: FarmBed, plan: Plan, span: number): Block | null {
  if (plan.kind === 'dragging') return blockOf(plan.from, plan.to)
  if (plan.kind !== 'chosen') return null
  const { x, y } = plan.block
  const grown = plan.keyed
    ? Array.from({ length: span * span }, (_, i): Block => ({ x: x - (i % span), y: y - Math.floor(i / span), w: span, h: span }))
    : []
  return grown.find((block) => holds(bed, block)) ?? plan.block
}

export function planStep(bed: FarmBed, plan: Plan, event: PlanEvent): Plan {
  switch (event.type) {
    case 'press':
    case 'pick': {
      const planting = plantingAt(bed, event.square)
      if (planting) return plan.kind === 'chosen' ? plan : { kind: 'viewing', plantId: planting.plant_id }
      if (event.type === 'pick')
        return plan.kind === 'chosen' && covers(plan.block, event.square) ? plan : { kind: 'chosen', block: blockOf(event.square, event.square), keyed: true }
      return { kind: 'dragging', from: event.square, to: event.square, again: plan.kind === 'chosen' }
    }
    case 'move':
      return plan.kind === 'dragging' ? { ...plan, to: event.square } : plan
    case 'release':
      return plan.kind === 'dragging' ? { kind: 'chosen', block: blockOf(plan.from, plan.to) } : plan
    case 'clear':
      return IDLE
  }
}

// Where a Shift step from `from` to `to` drags from: the far corner of the chosen block `from` is in, or `from` itself.
// Null when the drag would start on a planting, or cut the block below the `span` squares a side its crop needs.
export function shiftAnchor(bed: FarmBed, block: Block | null, from: Square, to: Square, span: number): Square | null {
  if (!block || !covers(block, from)) return plantingAt(bed, from) ? null : from
  const anchor = { x: from.x === block.x ? block.x + block.w - 1 : block.x, y: from.y === block.y ? block.y + block.h - 1 : block.y }
  const next = blockOf(anchor, to)
  return next.w < Math.min(block.w, span) || next.h < Math.min(block.h, span) ? null : anchor
}

// Where a key, named as `Control+Home` with Ctrl down, takes the keyboard in a bed's squares, as a grid does: the
// arrows a square at a time, Home and End to the ends of the row, Page Up and Page Down to the ends of the column,
// Ctrl with Home or End to the first or last square. Null for any other key.
export function keyStep(bed: Pick<FarmBed, 'w' | 'h'>, { x, y }: Square, key: string): Square | null {
  const right = bed.w - 1
  const bottom = bed.h - 1
  const to: Record<string, Square> = {
    ArrowLeft: { x: Math.max(x - 1, 0), y },
    ArrowRight: { x: Math.min(x + 1, right), y },
    ArrowUp: { x, y: Math.max(y - 1, 0) },
    ArrowDown: { x, y: Math.min(y + 1, bottom) },
    Home: { x: 0, y },
    End: { x: right, y },
    PageUp: { x, y: 0 },
    PageDown: { x, y: bottom },
    'Control+Home': { x: 0, y: 0 },
    'Control+End': { x: right, y: bottom },
  }
  return to[key] ?? null
}

// Why `crop` cannot go on `block`, or null when it can.
export function refusal(
  bed: FarmBed,
  block: Block,
  crop: Pick<Crop, 'name' | 'span'> | undefined,
  taken = 'Some of those squares are already planted.',
) {
  if (!isFree(bed, block)) return taken
  if (crop && (block.w % crop.span || block.h % crop.span)) return `Each ${crop.name} needs a block of ${crop.span} x ${crop.span} squares.`
  return null
}

export const plantsIn = (crop: Pick<Crop, 'per_square' | 'span'>, { w, h }: Block) =>
  crop.span > 1 ? Math.floor(w / crop.span) * Math.floor(h / crop.span) : crop.per_square * w * h

export const spacingLabel = ({ per_square, span }: Pick<Crop, 'per_square' | 'span'>) =>
  span > 1 ? `1 to a ${span} x ${span} block` : `${per_square} to a square`

// Why the bed cannot shrink to `w` x `h`, as the garden refuses it: a planting would be left outside. Null when it can.
export function shrinkRefusal(bed: FarmBed, w: number, h: number, nameOf: (plantId: number) => string) {
  const lost = bed.plantings.filter((planting) => planting.x + planting.w > w || planting.y + planting.h > h)
  if (!lost.length) return null
  const names = [...new Set(lost.map(({ plant_id }) => nameOf(plant_id)))].join(' and ')
  const many = lost.length > 1
  return `The ${names} ${many ? 'grow' : 'grows'} in the squares this would cut off. Clear ${many ? 'them' : 'it'} first.`
}

// The crops with a word starting with each word asked for, best first: the name itself, then names that begin with
// it, then shorter names. "pea" finds Garden pea but never Spearmint.
export function findCrops<T extends Pick<Crop, 'name'>>(crops: T[], query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const rank = (name: string) => {
    const lower = name.toLowerCase()
    const parts = lower.split(/[\s-]+/)
    if (!words.every((word) => parts.some((part) => part.startsWith(word)))) return null
    return lower === words.join(' ') ? 0 : lower.startsWith(words[0]) ? 1 : 2
  }
  return crops
    .flatMap((crop) => {
      const at = rank(crop.name)
      return at === null ? [] : [{ crop, at }]
    })
    .sort((a, b) => a.at - b.at || a.crop.name.length - b.crop.name.length)
    .map(({ crop }) => crop)
}

// A heads-up only: planting stays open whatever the forecast, and a crop the forecast is not too cold for gets nothing.
export function coldAdvice(
  crop: Pick<Crop, 'name' | 'min_temp_f'>,
  cold: ColdCrop | undefined,
  today: string,
  { sheltered, greenhouse }: { sheltered: boolean; greenhouse: boolean },
) {
  if (!cold) return null
  const low = Math.round(cold.temp_min_f)
  const below = crop.min_temp_f - low
  const night = `${cold.day === today ? 'Tonight' : dayName(cold.day, today)} may dip to about ${low}°F, ${below > 0 ? `${below}°F` : 'just'} below ${crop.name}'s ${crop.min_temp_f}°F limit.`
  if (sheltered) return `${night} The bed's frost cover is on, and may help.`
  return `${night} Frost cover may help${greenhouse ? ', or start it in a greenhouse tray' : ''}.`
}
