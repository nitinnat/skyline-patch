import type { FarmOut } from '../api/types'
import { freeForDecoration, type Point } from '../farm/grid'

// A pile of fallen sticks for each gale still lying, up to `PILES`. They lie in the open grass under the edge of the
// trees, on tiles nothing else stands on, the nearest to the cottage door first and each at least `APART` tiles from
// the others, so a walk out from home finds them; each is drawn leaning towards its tree, turned its own way.
export const PILES = 3
const APART = 5
const SIDES = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
] as const

export interface StickPile {
  tile: Point
  x: number
  z: number
  turn: number
}

export function stickPiles(farm: FarmOut): StickPile[] {
  const count = Math.min(PILES, farm.wood.lying.length)
  if (!count) return []
  const { rows, cottage } = farm.layout
  const [doorX, doorY] = cottage.door
  const edge = rows
    .flatMap((row, y) =>
      [...row].flatMap((_, x) => {
        const side = SIDES.find(([dx, dy]) => rows[y + dy]?.[x + dx] === 't')
        return side && freeForDecoration(farm, { x, y }) ? [{ x, y, side }] : []
      }),
    )
    .sort((a, b) => Math.hypot(a.x - doorX, a.y - doorY) - Math.hypot(b.x - doorX, b.y - doorY))
  const piles: StickPile[] = []
  for (const { x, y, side } of edge) {
    if (piles.length === count) break
    if (piles.some(({ tile }) => Math.hypot(tile.x - x, tile.y - y) < APART)) continue
    piles.push({ tile: { x, y }, x: x + 0.5 + side[0] * 0.2, z: y + 0.5 + side[1] * 0.2, turn: ((x * 7 + y * 13) % 12) * (Math.PI / 6) })
  }
  return piles
}

export const sticksAt = (farm: FarmOut, at: Point) =>
  stickPiles(farm).some(({ tile }) => tile.x === at.x && tile.y === at.y)
