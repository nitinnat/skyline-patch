import type { Crop, FarmBed } from '../api/types'
import { plantedSquares } from './layout'

export type Square = { x: number; y: number }
export type Block = Square & { w: number; h: number }

// Planning a bed: nothing chosen, a drag across squares under way, a block of free squares chosen to plant, or a
// planting looked at.
export type Plan =
  | { kind: 'idle' }
  | { kind: 'dragging'; from: Square; to: Square }
  | { kind: 'chosen'; block: Block }
  | { kind: 'viewing'; plantId: number }

export type PlanEvent =
  | { type: 'press'; square: Square }
  | { type: 'move'; square: Square }
  | { type: 'release' }
  | { type: 'clear' }

export const IDLE: Plan = { kind: 'idle' }

export const blockOf = (from: Square, to: Square): Block => ({
  x: Math.min(from.x, to.x),
  y: Math.min(from.y, to.y),
  w: Math.abs(from.x - to.x) + 1,
  h: Math.abs(from.y - to.y) + 1,
})

const squaresOf = ({ x, y, w, h }: Block) => Array.from({ length: w * h }, (_, i) => `${x + (i % w)},${y + Math.floor(i / w)}`)

export const plantingAt = (bed: FarmBed, { x, y }: Square) =>
  bed.plantings.find((planting) => x >= planting.x && x < planting.x + planting.w && y >= planting.y && y < planting.y + planting.h)

export const isFree = (bed: FarmBed, block: Block) => {
  const planted = plantedSquares(bed)
  return squaresOf(block).every((square) => !planted.has(square))
}

export function planStep(bed: FarmBed, plan: Plan, event: PlanEvent): Plan {
  switch (event.type) {
    case 'press': {
      const planting = plantingAt(bed, event.square)
      return planting ? { kind: 'viewing', plantId: planting.plant_id } : { kind: 'dragging', from: event.square, to: event.square }
    }
    case 'move':
      return plan.kind === 'dragging' ? { ...plan, to: event.square } : plan
    case 'release':
      return plan.kind === 'dragging' ? { kind: 'chosen', block: blockOf(plan.from, plan.to) } : plan
    case 'clear':
      return IDLE
  }
}

// Why `crop` cannot go on `block`, or null when it can.
export function refusal(bed: FarmBed, block: Block, crop: Pick<Crop, 'name' | 'span'> | undefined) {
  if (!isFree(bed, block)) return 'Some of those squares are already planted.'
  if (crop && (block.w % crop.span || block.h % crop.span)) return `Each ${crop.name} needs a block of ${crop.span} x ${crop.span} squares.`
  return null
}

export const plantsIn = (crop: Pick<Crop, 'per_square' | 'span'>, { w, h }: Block) =>
  crop.span > 1 ? Math.floor(w / crop.span) * Math.floor(h / crop.span) : crop.per_square * w * h

export const spacingLabel = ({ per_square, span }: Pick<Crop, 'per_square' | 'span'>) =>
  span > 1 ? `1 to a ${span} x ${span} block` : `${per_square} to a square`
