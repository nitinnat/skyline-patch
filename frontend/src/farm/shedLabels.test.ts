import { expect, test } from 'vitest'
import { demoFarm } from '../test/handlers'
import { owned } from './grid'
import { shedNames, whereIs } from './shedLabels'

test('identical decorations are numbered in order, single ones keep their name', () => {
  const [bench, lantern] = owned(demoFarm)
  const fence = { ...bench, item: { ...bench.item, key: 'fence', name: 'Fence' } }

  expect(shedNames([fence, lantern, fence, bench])).toEqual(['Fence 1', 'Lantern', 'Fence 2', 'Bench'])
})

test('a placed decoration is described by the nearest building or yard', () => {
  const { layout } = demoFarm
  const { shop, yards } = layout

  expect(whereIs(layout, shop.door[0], shop.door[1] + 1)).toBe('By the shop')
  expect(whereIs(layout, yards[0].x + 1, yards[0].y + 1)).toBe(`By the ${yards[0].name}`)
})
