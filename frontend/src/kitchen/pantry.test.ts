import { expect, test } from 'vitest'
import type { PantryJar } from '../api/types'
import { demoFarm } from '../test/handlers'
import type { Placed } from '../interior/furniture'
import { SHELF_HOLDS, shelve, vesselOf } from './pantry'

const piece = (key: string) => {
  const found = demoFarm.pieces.find((each) => each.key === key)
  if (!found) throw new Error(`no ${key}`)
  return found
}
const shelf = (id: number, x: number): Placed => ({ id, piece: piece('pantry_shelf'), at: { x, y: 0, turns: 0 } })
const jars = (count: number, vessel: PantryJar['vessel'] = 'jar'): PantryJar[] =>
  Array.from({ length: count }, (_, k) => ({ id: k + 1, name: `Batch ${k + 1}`, method: 'pickled-peppers', vessel, plant_key: 'chilli', color: '#d42a1e', made_on: '2026-08-01', made_real: false }))

test('jars fill the shelf bought first from its top shelf down, left to right, then the next', () => {
  const shelved = shelve([shelf(9, 10), { id: 3, piece: piece('armchair'), at: { x: 0, y: 0, turns: 0 } }, shelf(4, 8)], jars(SHELF_HOLDS + 2))

  expect(shelved.slice(0, 7).map(({ shelf, at }) => [shelf.id, at.x, at.y])).toEqual([
    [4, -0.75, 1.62], [4, -0.45, 1.62], [4, -0.15, 1.62], [4, 0.15, 1.62], [4, 0.45, 1.62], [4, 0.75, 1.62], [4, -0.75, 1.18],
  ])
  expect(shelved.at(-1)).toMatchObject({ shelf: { id: 9 }, at: { x: -0.45, y: 1.62 } })
})

test('what no shelf has room for stays in the pantry, and with no shelf nothing is shown', () => {
  expect(shelve([shelf(1, 8)], jars(SHELF_HOLDS + 5))).toHaveLength(SHELF_HOLDS)
  expect(shelve([], jars(3))).toEqual([])
})

test('a drying bunch hangs from the hook under the shelf above, or under the cornice on the top shelf', () => {
  const shelved = shelve([shelf(1, 8)], jars(13, 'bunch'))

  expect(shelved.map(({ vessel }) => vessel)).toEqual(Array(13).fill('Bunch'))
  expect(shelved[0].at.y).toBeCloseTo(2.02 - 0.066)
  expect(shelved[6].at.y).toBeCloseTo(1.62 - 0.066)
  expect(shelved[12].at.y).toBeCloseTo(1.18 - 0.066)
})

test('each batch stands in the vessel its method keeps it in', () => {
  expect((['bunch', 'bottle', 'crock', 'jar'] as const).map((vessel) => vesselOf(jars(1, vessel)[0]))).toEqual(['Bunch', 'Bottle', 'Crock', 'Jar'])
})
