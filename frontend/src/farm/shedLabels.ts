import type { Layout } from '../api/types'
import type { Owned } from './grid'

export function shedNames(items: Owned[]) {
  const totals = new Map<string, number>()
  for (const { item } of items) totals.set(item.key, (totals.get(item.key) ?? 0) + 1)
  const seen = new Map<string, number>()
  return items.map(({ item }) => {
    const nth = (seen.get(item.key) ?? 0) + 1
    seen.set(item.key, nth)
    return totals.get(item.key) === 1 ? item.name : `${item.name} ${nth}`
  })
}

export function whereIs(layout: Layout, x: number, y: number) {
  const places = [
    { name: 'the cottage', ...layout.cottage },
    { name: 'the shop', ...layout.shop },
    { name: 'the shed', ...layout.shed },
    ...layout.yards.map((yard) => ({ ...yard, name: `the ${yard.name}` })),
  ]
  const distance = (place: (typeof places)[number]) =>
    Math.hypot(
      x - Math.max(place.x, Math.min(x, place.x + place.w - 1)),
      y - Math.max(place.y, Math.min(y, place.y + place.h - 1)),
    )
  const nearest = places.reduce((best, place) => (distance(place) < distance(best) ? place : best))
  return `By ${nearest.name}`
}
