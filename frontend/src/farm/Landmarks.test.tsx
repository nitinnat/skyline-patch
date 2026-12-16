import { render, screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { demoFarm } from '../test/handlers'
import { owned } from './grid'
import { Landmarks } from './Landmarks'

const earning = (...keys: string[]) => ({
  ...demoFarm,
  decorations: keys.map((item_key, i) => ({ id: i + 1, item_key, x: null, y: null, turns: 0, lit: true })),
})

test('earned landmarks are named and counted, the rest wait as silhouettes', () => {
  render(<Landmarks farm={earning('harvest_cairn', 'milestone', 'fence')} />)

  const section = screen.getByRole('region', { name: 'Landmarks, 2 of 10' })
  const slots = within(section).getAllByRole('listitem')
  expect(slots.map((slot) => slot.textContent)).toEqual([
    'Harvest cairn',
    'Herb drying frameNot earned yet, from a Garden Project',
    'Bee skep plinthNot earned yet, from a Garden Project',
    'Perch postNot earned yet, from a Garden Project',
    "Keeper's lamp stoneNot earned yet, from a Garden Project",
    "Settler's milestone",
    'Meadow stileNot earned yet, from a Garden Project',
    'Seed chestNot earned yet, from a Garden Project',
    'Trial boardNot earned yet, from a Garden Project',
    'Garden pavilionNot earned yet, from a Garden Project',
  ])
})

test('the pavilion takes one slot, at the stage it stands', () => {
  render(<Landmarks farm={earning('pavilion_2')} />)

  const slots = within(screen.getByRole('region', { name: 'Landmarks, 1 of 10' })).getAllByRole('listitem')
  expect(slots.at(-1)?.textContent).toBe('Pavilion frame')
  expect(owned(earning('pavilion_2')).map(({ item }) => [item.name, item.w, item.h])).toEqual([['Pavilion frame', 3, 3]])
})

test('an earned landmark is an owned piece the shed can place', () => {
  expect(owned(earning('perch_post')).map(({ item }) => item.name)).toEqual(['Perch post'])
})
