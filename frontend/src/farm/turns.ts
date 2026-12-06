import type { Point } from './grid'

export interface Size {
  w: number
  h: number
}

// Placed pieces turn in quarter turns, clockwise seen from above, about the corner tile their footprint grows from:
// an odd turn swaps width and depth. Decorations turn this way, and furniture indoors will too.
export const turned = ({ w, h }: Size, turns: number): Size => (turns % 2 ? { w: h, h: w } : { w, h })

export const nextTurn = (turns: number) => (turns + 1) % 4

export const yawOf = (turns: number) => (-turns * Math.PI) / 2

export function footprint(size: Size, { x, y }: Point, turns = 0): Point[] {
  const { w, h } = turned(size, turns)
  return Array.from({ length: w * h }, (_, i) => ({ x: x + (i % w), y: y + Math.floor(i / w) }))
}

export function middleOf(size: Size, { x, y }: Point, turns: number) {
  const { w, h } = turned(size, turns)
  return { x: x + w / 2, z: y + h / 2 }
}
