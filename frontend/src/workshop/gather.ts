import type { FarmOut } from '../api/types'
import type { Point } from '../farm/grid'
import { type Meadows, meadowPhase } from '../farm/meadowPlot'

// What a right-click or long press on the farm can gather from: a pot with a plant in flower, or a sown meadow in its
// bloom. The server has the last word; this only decides whether to offer it.
export type GatherSpot = { kind: 'pot'; potId: number } | { kind: 'plot'; key: string }

// A sown meadow is in flower once it is up and one of its natives is in its bloom months, as the server reads it.
export const meadowInBloom = (sownOn: string, today: string, { natives }: Pick<Meadows, 'natives'>) =>
  meadowPhase(sownOn, today) !== 'sown' && natives.some(({ bloom }) => bloom.includes(Number(today.slice(5, 7))))

export function gatherAt(farm: FarmOut, meadows: Meadows, potId: number | null, tile: Point | null): GatherSpot | null {
  if (potId !== null) {
    const pot = farm.pots.find(({ id }) => id === potId)
    return pot?.plants.some(({ stage }) => stage === 'blooming') ? { kind: 'pot', potId } : null
  }
  if (!tile) return null
  const plot = meadows.plots.find(({ plot_key, future, sown_on }) => {
    const rect = farm.land.find(({ key }) => key === plot_key)?.rect
    return (
      future === 'meadow' &&
      sown_on !== null &&
      rect !== undefined &&
      tile.x >= rect.x &&
      tile.x < rect.x + rect.w &&
      tile.y >= rect.y &&
      tile.y < rect.y + rect.h &&
      meadowInBloom(sown_on, meadows.today, meadows)
    )
  })
  return plot ? { kind: 'plot', key: plot.plot_key } : null
}
