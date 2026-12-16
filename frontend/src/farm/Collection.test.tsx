import { render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { FarmOut } from '../api/types'
import { demoFarm } from '../test/handlers'
import { Collection } from './Collection'

const played = vi.hoisted(() => vi.fn())
vi.mock('../components/sound', () => ({ play: played }))

afterEach(() => {
  window.localStorage.clear()
  played.mockClear()
})

const owning = (...keys: string[]): FarmOut => ({
  ...demoFarm,
  decorations: keys.map((item_key, i) => ({ id: i + 1, item_key, x: null, y: null, turns: 0, lit: true })),
})

const row = (name: string) => within(screen.getByRole('listitem', { name }))

test('twelve slots by season show owned pieces by name and missing ones as their season', () => {
  render(<Collection farm={owning('birdhouse', 'leaf_pile', 'leaf_pile')} now="winter" />)

  expect(screen.getAllByRole('listitem', { name: /of 3$/ }).map((item) => item.getAttribute('aria-label'))).toEqual([
    'Spring, 1 of 3',
    'Summer, 0 of 3',
    'Autumn, 1 of 3',
    'Winter, 0 of 3',
  ])
  expect(row('Spring, 1 of 3').getAllByRole('listitem').map((slot) => slot.textContent)).toEqual([
    "SpringNot collected yet, on the shop's shelf each spring",
    'Birdhouse',
    "SpringNot collected yet, on the shop's shelf each spring",
  ])
  expect(screen.queryByText('Complete')).not.toBeInTheDocument()
  expect(played).not.toHaveBeenCalled()
})

test("completing a season's three gives its row a gold border and one chime, once", () => {
  const farm = owning('pumpkin_stack', 'leaf_pile', 'wheelbarrow', 'brazier')
  const { unmount } = render(<Collection farm={farm} now="autumn" />)

  const autumn = screen.getByRole('listitem', { name: 'Autumn, 3 of 3, complete' })
  expect(autumn).toHaveClass('ring-coin')
  expect(within(autumn).getByText('Complete')).toBeInTheDocument()
  expect(screen.getByRole('listitem', { name: 'Winter, 1 of 3' })).not.toHaveClass('ring-coin')
  expect(played).toHaveBeenCalledExactlyOnceWith('collected')

  unmount()
  render(<Collection farm={farm} now="autumn" />)

  expect(screen.getByRole('listitem', { name: 'Autumn, 3 of 3, complete' })).toHaveClass('ring-coin')
  expect(played).toHaveBeenCalledOnce()
})

test('a season on the shelf names its pieces, and the other seasons keep their names hidden', () => {
  render(<Collection farm={owning()} now="winter" />)

  expect(row('Winter, 0 of 3').getByText('Frosted evergreen')).toBeInTheDocument()
  expect(row('Spring, 0 of 3').getAllByRole('listitem').map((slot) => slot.querySelector('span')?.textContent)).toEqual([
    'Spring',
    'Spring',
    'Spring',
  ])
})

test('no copy hurries the player', () => {
  render(<Collection farm={owning()} now="autumn" />)

  expect(document.body.textContent).not.toMatch(/left|hurry|last chance|only|before it|ends|gone|miss/i)
})
