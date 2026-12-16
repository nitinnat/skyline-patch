import { expect, test } from 'vitest'
import type { FarmBed, PotSize, Sun, TodayArea, TodayPot } from '../api/types'
import { demoToday } from '../test/handlers'
import { bedChoices, potChoices, wantedSize } from './potUp'

const [template] = demoToday.areas
const basil = template.pots[0].plants
const pot = (id: number, size: PotSize, shared = false): TodayPot => ({
  id, x: id, y: 0, w: 1, h: 1, size, sheltered: false, rest_reason: null, next_water_on: null, planted_on: null, last_fed_on: null, plants: shared ? basil : [],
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

test('beds with a free block for one plant come first, and a full one or one too tight for a sprawler has no room', () => {
  const bed = (id: number, w: number, h: number, plantings: FarmBed['plantings'] = []): FarmBed => ({
    decoration_id: id, pot_id: id, area_id: id, name: `Bed ${id}`, sun: 'S', w, h, max_w: w, max_h: h, plantings, trial: null,
  })
  const planted = { plant_id: 1, x: 0, y: 0, w: 2, h: 2, count: 4, sown_on: '2026-01-01', planted_out_on: null }
  const beds = [bed(1, 2, 2, [planted]), bed(2, 4, 4, [planted]), bed(3, 2, 2)]

  expect(bedChoices({ span: 1 }, beds).map(({ bed: { decoration_id }, room, free }) => [decoration_id, room, free])).toEqual([
    [2, true, 12],
    [3, true, 4],
    [1, false, 0],
  ])
  expect(bedChoices({ span: 3 }, beds).map(({ room }) => room)).toEqual([false, false, false])
})
