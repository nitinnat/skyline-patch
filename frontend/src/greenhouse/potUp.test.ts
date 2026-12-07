import { expect, test } from 'vitest'
import type { PotSize, Sun, TodayArea, TodayPot } from '../api/types'
import { demoToday } from '../test/handlers'
import { potChoices, wantedSize } from './potUp'

const [template] = demoToday.areas
const basil = template.pots[0].plants
const pot = (id: number, size: PotSize, shared = false): TodayPot => ({
  id, x: id, y: 0, w: 1, h: 1, size, sheltered: false, rest_reason: null, plants: shared ? basil : [],
})
const area = (id: number, name: string, sun: Sun, pots: TodayPot[], kind: TodayArea['kind'] = 'balcony'): TodayArea => ({
  ...template, id, name, sun, kind, pots,
})
const tomato = { name: 'Tomato', light: 'full_sun', spread_in: 20 } as const

const areas = [
  area(1, 'North porch', 'N', [pot(10, 'L'), pot(11, 'S')]),
  area(2, 'South balcony', 'S', [pot(20, 'M'), pot(21, 'L', true), pot(22, 'L')]),
  area(3, 'Greenhouse', 'S', [pot(30, 'S')], 'nursery'),
  area(4, 'Vegetable bed', 'S', [pot(40, 'L')], 'bed'),
]

test('a seedling wants a pot by how far it spreads grown', () => {
  expect([8, 12, 19, 20, 36, null].map(wantedSize)).toEqual(['S', 'M', 'M', 'L', 'L', 'M'])
})

test('empty pots with the room and the light it likes come first, and every pot says why', () => {
  const choices = potChoices(tomato, areas, [4])

  expect(choices.map(({ pot, suits, notes }) => [pot.id, suits, notes.map(({ text, good }) => `${good ? '+' : '-'}${text}`)])).toEqual([
    [22, true, ['+Sunny', '+Room to grow']],
    [10, false, ['-Shady, too dark for it', '+Room to grow']],
    [20, false, ['+Sunny', '-Too small for it']],
    [21, false, ['+Sunny', '+Room to grow']],
    [11, false, ['-Shady, too dark for it', '-Too small for it']],
  ])
})

test('trays and vegetable beds are never offered', () => {
  const offered = potChoices(tomato, areas, [4]).map(({ area }) => area.name)

  expect(offered).not.toContain('Greenhouse')
  expect(offered).not.toContain('Vegetable bed')
})

test('a shade lover is kept out of strong sun, and a seedling of unknown light is judged on room alone', () => {
  const [shadeFirst] = potChoices({ name: 'Fern', light: 'shade', spread_in: 10 }, areas, [4])
  const unknown = potChoices({ name: 'Mystery', light: null, spread_in: 10 }, areas, [4])

  expect(shadeFirst.pot.id).toBe(10)
  expect(potChoices({ name: 'Fern', light: 'shade', spread_in: 10 }, areas, [4]).find(({ pot }) => pot.id === 22)?.notes[0]).toEqual({
    text: 'Sunny, too bright for it',
    good: false,
  })
  expect(unknown[0].notes).toEqual([{ text: 'Room to grow', good: true }])
})
