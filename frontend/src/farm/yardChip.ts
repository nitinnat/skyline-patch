import type { FarmOut } from '../api/types'

// The yards the yard switch offers and the camera reads: the farm's yards, never a vegetable bed's own area, whatever
// the layout lists.
export function chipYards({ layout, beds }: Pick<FarmOut, 'layout' | 'beds'>) {
  const bedAreas = new Set(beds.map(({ area_id }) => area_id))
  return layout.yards.filter(({ area_id }) => !bedAreas.has(area_id))
}
