import type { FarmOut, FarmPot } from '../api/types'
import type { Rect } from './edit'
import { houses } from './grid'

export type Spot = Pick<FarmPot, 'tiles' | 'tile_x' | 'tile_y' | 'w' | 'h'>

// Where he goes to tend a pot, and what the camera frames there: the pot itself out on the farm, or for one kept
// inside, a seed tray in the greenhouse or a houseplant in the cottage, the doorstep of the building that holds it.
export function tendAt(farm: FarmOut, potId: number): { spot: Spot; frame: Rect; inside: boolean } | null {
  const pot = farm.pots.find(({ id }) => id === potId)
  if (pot) return { spot: pot, frame: { x: pot.tile_x, y: pot.tile_y, w: pot.w, h: pot.h }, inside: false }
  const holder = farm.greenhouse.trays.some(({ id }) => id === potId)
    ? 'greenhouse'
    : farm.indoor_pots.some(({ id }) => id === potId)
      ? 'home'
      : null
  const house = houses(farm).find(({ kind }) => kind === holder)
  if (!house) return null
  const [x, y] = house.door
  return {
    spot: { tiles: [[x, y]], tile_x: x, tile_y: y, w: 1, h: 1 },
    frame: { x: house.x, y: house.y, w: house.w, h: house.h + 1 },
    inside: true,
  }
}
