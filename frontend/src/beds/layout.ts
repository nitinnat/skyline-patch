import type { BedPlanting, FarmBed, FarmOut } from '../api/types'
import type { Size } from '../farm/turns'
import { rng } from '../world/plants/kit'

export interface CropSpot {
  x: number
  z: number
  // The room one plant has, in feet a side: a quarter of a square for sixteen to a square, three for a 3x3 block.
  room: number
  yaw: number
}

// The shop's bed sizes as the farm lays them out, for pictures drawn and shelves sorted from a key alone.
const BOUGHT: Record<string, Size> = {
  veg_bed_4x4: { w: 4, h: 4 },
  veg_bed_4x8: { w: 8, h: 4 },
  veg_bed_8x8: { w: 8, h: 8 },
  veg_plot_16x16: { w: 16, h: 16 },
}
export const boughtBed = (key: string): Size | undefined => BOUGHT[key]

export const bedOfPot =(farm: FarmOut, potId: number) => farm.beds.find(({ pot_id }) => pot_id === potId)
export const bedOfDecoration = (farm: FarmOut, id: number | null) => farm.beds.find(({ decoration_id }) => decoration_id === id)

// Rows of plants in a square foot: two cucumbers side by side, eight peas in two rows along a trellis, otherwise an
// even grid of 1, 4, 9 or 16.
function grid(perSquare: number) {
  const columns = Math.ceil(Math.sqrt(perSquare))
  return { columns, rows: Math.ceil(perSquare / columns) }
}

// Where each plant of a planting stands, from the bed's corner in its unturned frame, with a little give so the rows
// look sown by hand. Fewer plants than squares, a sprawler's or seedlings planted out over more squares than they need,
// stand in rows spread evenly over the block, each in the middle of a square of its own.
export type CropSpotOf = Pick<BedPlanting, 'plant_id' | 'x' | 'y' | 'w' | 'h' | 'count'>

export function cropSpots({ plant_id, x, y, w, h, count }: CropSpotOf): CropSpot[] {
  const random = rng(plant_id)
  const jitter = (room: number) => (random() - 0.5) * room * 0.16
  if (count < w * h) {
    const rows = Math.ceil(count / Math.min(w, Math.ceil(Math.sqrt((count * w) / h))))
    const across = Math.ceil(count / rows)
    const room = Math.min(w / across, h / rows)
    return Array.from({ length: count }, (_, i) => {
      const row = Math.floor(i / across)
      const inRow = Math.min(across, count - row * across)
      const sx = Math.floor((((i % across) + 0.5) * w) / inRow)
      const sz = Math.floor(((row + 0.5) * h) / rows)
      return { x: x + sx + 0.5, z: y + sz + 0.5, room, yaw: random() * Math.PI * 2 }
    })
  }
  const { columns, rows } = grid(count / (w * h))
  const room = 1 / Math.max(columns, rows)
  const spots: CropSpot[] = []
  for (let sz = 0; sz < h; sz++)
    for (let sx = 0; sx < w; sx++)
      for (let row = 0; row < rows; row++)
        for (let column = 0; column < columns; column++)
          spots.push({
            x: x + sx + (column + 0.5) / columns + jitter(room),
            z: y + sz + (row + 0.5) / rows + jitter(room),
            room,
            yaw: random() * Math.PI * 2,
          })
  return spots
}

export const plantedSquares = (bed: FarmBed) =>
  new Set(bed.plantings.flatMap(({ x, y, w, h }) => Array.from({ length: w * h }, (_, i) => `${x + (i % w)},${y + Math.floor(i / w)}`)))
