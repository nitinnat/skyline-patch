import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import type { FarmOut, Feature } from '../api/types'

// Answers for the meadow's authored detail with the files the game ships.
export const meadowFiles = () =>
  http.get('*/models/meadow/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/meadow/${params.file}`)).buffer))

// And for a meadow's mown trail and its lookout bench.
export const trailFiles = () =>
  http.get('*/models/landscaping/:file', ({ params }) =>
    HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/landscaping/${params.file}`)).buffer),
  )

// The pond `build_layout` digs on Brook Clearing, in tiles from its corner.
const POND: [number, number][] = [
  ...[15, 16, 17].map((x): [number, number] => [x, 1]),
  ...[14, 15, 16, 17, 18].flatMap((x): [number, number][] => [
    [x, 2],
    [x, 3],
  ]),
  [16, 4],
]

// The farm with the pond dug on its bought Brook Clearing, as the farm view gives it.
export function dugPond(farm: FarmOut): FarmOut {
  const brook = farm.land.find(({ key }) => key === 'brook_clearing')
  if (!brook) return farm
  const water = POND.map(([x, y]): Feature => [brook.rect.x + x, brook.rect.y + y, 'd'])
  const at = new Set(water.map(([x, y]) => `${x},${y}`))
  return {
    ...farm,
    layout: { ...farm.layout, rows: farm.layout.rows.map((row, y) => [...row].map((tile, x) => (at.has(`${x},${y}`) ? 'd' : tile)).join('')) },
    land: farm.land.map((land) => (land === brook ? { ...land, features: [...land.features, ...water] } : land)),
  }
}
