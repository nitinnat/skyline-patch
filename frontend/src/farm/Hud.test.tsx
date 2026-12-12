import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { demoToday, demoWeatherNow } from '../test/handlers'
import { seasonOn } from '../world/season'
import { Dock, DockLink, GardenChip, WeatherSheet, YardSwitch } from './Hud'

test('a dock tab tints on hover only where a fine pointer can hover, so a tap does not leave it tinted', () => {
  render(
    <MemoryRouter>
      <Dock>
        <DockLink icon={null} label="Setup" to="/setup" />
      </Dock>
    </MemoryRouter>,
  )

  expect(screen.getByRole('link', { name: 'Setup' })).toHaveClass('[@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/50')
})

test('a press on the Setup tab takes no focus, so no ring stays on it after a tap elsewhere', async () => {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <Dock>
        <DockLink icon={null} label="Setup" to="/setup" />
      </Dock>
    </MemoryRouter>,
  )
  const setup = screen.getByRole('link', { name: 'Setup' })

  await user.pointer({ keys: '[MouseLeft>]', target: setup })

  expect(setup).not.toHaveFocus()
})

const chip = (choice: 'live' | 'snow') => (
  <GardenChip
    name="Garden"
    place="Prairie Town, Kansas"
    latitude={40}
    longitude={-100}
    today={demoToday}
    now={demoWeatherNow}
    choice={choice}
    onOpen={() => {}}
  />
)

test('the weather chip names the town for live weather and drops it for a chosen sky, leaving the room to Not live', () => {
  const { rerender } = render(chip('live'))
  expect(screen.getByText(/Prairie Town/)).toBeInTheDocument()

  rerender(chip('snow'))

  expect(screen.queryByText(/Prairie Town/)).not.toBeInTheDocument()
  expect(screen.getByText('Not live')).toBeInTheDocument()
})

test('the weather sheet reports the cover it takes to the farm, and clears it once it closes', () => {
  const onCover = vi.fn()
  const { unmount } = render(
    <WeatherSheet
      name="Garden"
      place={null}
      latitude={40}
      longitude={-100}
      today={demoToday}
      now={demoWeatherNow}
      choice="live"
      season={seasonOn('2026-04-10', 40)}
      onChoose={() => {}}
      onLocation={() => {}}
      onClose={() => {}}
      onCover={onCover}
    />,
  )
  expect(onCover).toHaveBeenCalled()

  unmount()

  expect(onCover).toHaveBeenLastCalledWith({ bottom: 0, right: 0 })
})

test('the arrow keys move through the yards, choosing each, with one of them in the Tab order', async () => {
  const user = userEvent.setup()
  const onFocus = vi.fn()
  const yards = [
    { areaId: 1, name: 'Front yard' },
    { areaId: 2, name: 'Back yard' },
    { areaId: 3, name: 'Balcony' },
  ]
  render(<YardSwitch yards={yards} current={1} onFocus={onFocus} />)
  const yard = (name: string) => screen.getByRole('radio', { name })
  expect(screen.getAllByRole('radio').filter(({ tabIndex }) => tabIndex === 0)).toEqual([yard('Front yard')])

  yard('Front yard').focus()
  await user.keyboard('{ArrowRight}')
  expect(yard('Back yard')).toHaveFocus()
  expect(onFocus).toHaveBeenLastCalledWith(2)
  await user.keyboard('{End}')
  expect(onFocus).toHaveBeenLastCalledWith(3)
  await user.keyboard('{ArrowDown}')
  expect(onFocus).toHaveBeenLastCalledWith(1)
})
