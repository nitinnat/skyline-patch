import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { MoonTonight } from './MoonTonight'

const rows = () => Object.fromEntries(screen.getAllByRole('term').map((term) => [term.textContent, term.nextSibling?.textContent]))

// The full moon of 2024 April 23 came at 23:49 UTC and the next new moon at 03:22 UTC on May 8, still May 7 in the
// garden's time zone (US Naval Observatory).
test('on the evening of a full moon it names the phase, how much is lit, when it rises and sets, and the next new moon', () => {
  render(<MoonTonight latitude={40} longitude={-100} timeZone="America/Chicago" now={new Date('2024-04-23T22:00:00Z')} />)

  expect(screen.getByText('Full moon')).toBeInTheDocument()
  expect(screen.getByText('100% lit')).toBeInTheDocument()
  const shown = rows()
  expect(Object.keys(shown)).toEqual(['Moonrise', 'Moonset', 'Next new moon'])
  expect(shown.Moonrise).toMatch(/^Tue \d{1,2}:\d\d PM$/)
  expect(shown.Moonset).toMatch(/^Wed \d{1,2}:\d\d AM$/)
  expect(shown['Next new moon']).toBe('Tue, May 7')
})

test('a week after new it is a first-quarter moon, and the next full and new moons are both ahead', () => {
  render(<MoonTonight latitude={40} longitude={-100} timeZone="America/Chicago" now={new Date('2024-04-15T12:00:00Z')} />)

  expect(screen.getByText('First quarter')).toBeInTheDocument()
  expect(rows()['Next full moon']).toBe('Tue, Apr 23')
})
