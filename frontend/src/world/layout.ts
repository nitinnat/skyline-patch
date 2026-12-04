import type { PotSize } from '../api/types'

export interface LayoutArea {
  width_ft: number
  depth_ft: number
  pots: { id: number; x: number; y: number; size: PotSize }[]
}

export type Point = [number, number, number]

export interface Cell {
  x: number
  y: number
  position: Point
  potId: number | null
}

export interface PotSpot {
  potId: number
  x: number
  y: number
  size: PotSize
  position: Point
}

export function areaLayout(area: LayoutArea) {
  const { width_ft: width, depth_ft: depth } = area
  const at = (x: number, y: number): Point => [x + 0.5 - width / 2, 0, y + 0.5 - depth / 2]
  const potAt = new Map(area.pots.map((pot) => [`${pot.x},${pot.y}`, pot.id]))
  const cells: Cell[] = []
  for (let y = 0; y < depth; y++)
    for (let x = 0; x < width; x++) cells.push({ x, y, position: at(x, y), potId: potAt.get(`${x},${y}`) ?? null })
  const potSpots: PotSpot[] = area.pots.map((pot) => ({ potId: pot.id, x: pot.x, y: pot.y, size: pot.size, position: at(pot.x, pot.y) }))
  const min: Point = [-width / 2, 0, -depth / 2]
  const max: Point = [width / 2, 0, depth / 2]
  return { cells, potSpots, bounds: { width, depth, min, max, radius: Math.hypot(width, depth) / 2 } }
}
