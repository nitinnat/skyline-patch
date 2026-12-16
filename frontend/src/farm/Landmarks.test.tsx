import { render, screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { demoFarm } from '../test/handlers'
import { owned } from './grid'
import { Landmarks } from './Landmarks'

const earning = (...keys: string[]) => ({
  ...demoFarm,
  decorations: keys.map((item_key, i) => ({ id: i + 1, item_key, x: null, y: null, turns: 0 })),
})

test('earned landmarks are named and counted, the rest wait as silhouettes', () => {
  render(<Landmarks farm={earning('harvest_cairn', 'milestone', 'fence')} />)

  const section = screen.getByRole('region', { name: 'Landmarks, 2 of 6' })
  const slots = within(section).getAllByRole('listitem')
  expect(slots.map((slot) => slot.textContent)).toEqual([
    'Harvest cairn',
    'Herb drying frameNot earned yet, from a Garden Project',
    'Bee skep plinthNot earned yet, from a Garden Project',
    'Perch postNot earned yet, from a Garden Project',
    "Keeper's lamp stoneNot earned yet, from a Garden Project",
    "Settler's milestone",
  ])
})

test('an earned landmark is an owned piece the shed can place', () => {
  expect(owned(earning('perch_post')).map(({ item }) => item.name)).toEqual(['Perch post'])
})
