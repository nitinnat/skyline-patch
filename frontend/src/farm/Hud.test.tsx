import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import { demoOutlook, demoToday, demoWeatherNow, server } from '../test/handlers'
import { seasonOn } from '../world/season'
import { Dock, DockLink, GardenChip, WeatherSheet, YardSwitch } from './Hud'
import { type Choice, weatherFor } from './weatherChoice'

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

const sheet = (choice: 'live' | 'storm', onCover?: () => void, onChoose: (choice: Choice) => void = () => {}, today = demoToday) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <WeatherSheet
      name="Garden"
      place={null}
      latitude={40}
      longitude={-100}
      today={today}
      now={weatherFor(choice, demoWeatherNow)}
      live={demoWeatherNow}
      timezone="America/Chicago"
      choice={choice}
      season={seasonOn('2026-04-10', 40)}
      onChoose={onChoose}
      onLocation={() => {}}
      onClose={() => {}}
      onCover={onCover}
    />
  </QueryClientProvider>
)

const daysAhead = async () =>
  within(await screen.findByRole('list')).getAllByRole('listitem').map((day) => day.textContent)

test('the weather sheet lists the six days ahead, each with its high and low and the notes it has', async () => {
  render(sheet('live'))

  expect(await daysAhead()).toEqual([
    'TomorrowHigh 86°low 61°',
    'WednesdayHigh 97°low 64°High of about 97°F: Lettuce may want shade.Gusts of about 36 mph: Tomato and basil may want shelter.',
    'ThursdayHigh 74°low 58°About 0.5 in of rain: pots the rain reaches can likely skip a watering.',
    'FridayHigh 72°low 55°',
    'SaturdayHigh 78°low 57°',
    'SundayHigh 81°low 60°',
  ])
  expect(screen.queryByText('The real forecast, not the chosen sky')).not.toBeInTheDocument()
})

test('a low of 40.5°F reads 41° on the days ahead, as the Shelter quest for that night quotes it', async () => {
  const tomorrow = { ...demoOutlook.days[0], temp_min_f: 40.5 }
  server.use(http.get('/api/outlook', () => HttpResponse.json({ week: [], days: [tomorrow] })))
  render(sheet('live'))

  expect(await daysAhead()).toEqual(['TomorrowHigh 86°low 41°'])
})

// The backend's COLDER_TOMORROW_NIGHT fixture (tests/test_hourly.py): Shelter reads "Down to 33°F tomorrow night", and
// /api/outlook gives the Tomorrow row that night's low.
test('the low the Shelter quest names for tomorrow night is on the Tomorrow row', async () => {
  const tomorrow = {
    day: '2026-01-16',
    temp_min_f: 33,
    temp_max_f: 75,
    precip_in: 0,
    wind_gust_mph: 5,
    sky: 'clear',
    notes: [{ kind: 'cold', text: 'Low of about 33°F: Basil may want shelter.' }],
  }
  server.use(http.get('/api/outlook', () => HttpResponse.json({ week: [], days: [tomorrow] })))
  render(sheet('live', undefined, undefined, { ...demoToday, day: '2026-01-15' }))

  expect(await daysAhead()).toEqual(['TomorrowHigh 75°low 33°Low of about 33°F: Basil may want shelter.'])
})

test('what holds every day ahead is said once above the days, and no day repeats it', async () => {
  render(sheet('live'))

  const week = await screen.findByText(/pothos/)

  expect(screen.getAllByText(/pothos/)).toEqual([week])
  expect(week.compareDocumentPosition(screen.getByRole('list')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test.each([
  ['empty', []],
  ['missing', undefined],
])('with the week %s, the days ahead are listed alone', async (_, week) => {
  server.use(http.get('/api/outlook', () => HttpResponse.json({ week, days: demoOutlook.days })))
  render(sheet('live'))

  expect(await daysAhead()).toHaveLength(6)
  expect(screen.queryByText(/pothos/)).not.toBeInTheDocument()
})

test('a day whose sky the forecast did not give shows no sky icon', async () => {
  render(sheet('live'))

  const skies = (await screen.findAllByRole('listitem')).map((day) => day.querySelectorAll('svg').length > 0)

  expect(skies).toEqual(demoOutlook.days.map(({ sky, notes }) => sky !== null || notes.length > 0))
})

test('under a chosen sky the days ahead are still listed, and say they are the real forecast', async () => {
  render(sheet('storm'))

  expect(await daysAhead()).toHaveLength(6)
  expect(screen.getByText('The real forecast, not the chosen sky')).toBeInTheDocument()
})

test('the weather sheet leads with the real weather, and the sky tiles come after it', async () => {
  render(sheet('live'))
  const sky = screen.getByRole('group', { name: 'Sky on the farm' })

  for (const forecast of [screen.getByRole('region', { name: 'Today' }), await screen.findByRole('list')])
    expect(forecast.compareDocumentPosition(sky) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

// The backend's COLD_TONIGHT fixture (tests/test_hourly.py): Shelter reads "Down to 35°F tonight", the day's own low is
// this morning's 50°F, and the Tomorrow row is tomorrow night's.
test('the low the Shelter quest names for tonight is in the Today section', () => {
  const weather = { temp_min_f: 50, temp_max_f: 75, precip_in: 0, wind_gust_mph: 5 }
  render(sheet('live', undefined, undefined, { ...demoToday, weather, tonight_low_f: 35 }))
  const today = screen.getByRole('region', { name: 'Today' })

  expect(within(today).getByText('Forecast high and low').nextSibling?.textContent).toBe('High 75°F, low tonight 35°F')
})

test("under a chosen sky today's real figures stay, said to be the real weather and not the chosen sky", () => {
  render(sheet('storm'))
  const today = screen.getByRole('region', { name: 'Today' })
  const row = (label: string) => within(today).getByText(label).nextSibling?.textContent

  expect(today).toHaveAccessibleDescription('The real weather, not the chosen sky')
  expect([row('Wind now'), row('Forecast high and low'), row('Forecast rain'), row('Forecast gusts')]).toEqual([
    '8 mph',
    'High 84°F, low tonight 58°F',
    '0.00 in',
    '34 mph',
  ])
  expect(within(today).getByText('Windy today')).toBeInTheDocument()
})

test('the live weather sheet says the wind is a reading now and the other figures are the forecast', () => {
  render(sheet('live'))
  const today = screen.getByRole('region', { name: 'Today' })

  expect(today).toHaveAccessibleDescription('The real weather')
  expect(within(today).getAllByRole('term').map((term) => term.textContent)).toEqual([
    'Wind now',
    'Forecast high and low',
    'Forecast rain',
    'Forecast gusts',
    'Season',
  ])
})

test('the sky tiles say they only change how the farm looks, and the quests follow the real weather', () => {
  render(sheet('live'))

  const sky = screen.getByRole('group', { name: 'Sky on the farm' })

  expect(within(sky).getByRole('heading', { name: 'Sky on the farm' })).toBeVisible()
  expect(sky).toHaveAccessibleDescription(
    'Only changes how the farm looks and records nothing. Your quests still follow the real weather.',
  )
})

test('a chosen sky is marked as a preview with a way back to the live weather, which live weather does not need', async () => {
  const user = userEvent.setup()
  const onChoose = vi.fn()
  const { rerender } = render(sheet('storm', undefined, onChoose))
  expect(screen.getByText(/Sky preview/)).toHaveTextContent('Sky preview: Storm')

  await user.click(screen.getByRole('button', { name: 'Back to live weather' }))
  expect(onChoose).toHaveBeenCalledWith('live')
  expect(screen.getByRole('button', { name: /^Live weather/ })).toHaveFocus()

  rerender(sheet('live'))
  expect(screen.queryByText(/Sky preview/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Back to live weather' })).not.toBeInTheDocument()
})

test('the days ahead say so when there is no forecast', async () => {
  server.use(http.get('/api/outlook', () => HttpResponse.json({ week: [], days: [] })))
  render(sheet('live'))

  expect(await screen.findByText('Forecast unavailable', { selector: 'p' })).toBeInTheDocument()
})

test('the weather sheet reports the cover it takes to the farm, and clears it once it closes', () => {
  const onCover = vi.fn()
  const { unmount } = render(sheet('live', onCover))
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
