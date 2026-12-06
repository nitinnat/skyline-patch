import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { demoToday, demoWeatherNow } from '../test/handlers'
import { seasonOn } from '../world/season'
import { Dock, DockLink, WeatherSheet } from './Hud'

test('a dock tab tints on hover only where a pointer can hover, so a tap does not leave it tinted', () => {
  render(
    <MemoryRouter>
      <Dock>
        <DockLink icon={null} label="Setup" to="/setup" />
      </Dock>
    </MemoryRouter>,
  )

  expect(screen.getByRole('link', { name: 'Setup' })).toHaveClass('[@media(hover:hover)]:hover:bg-white/50')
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
