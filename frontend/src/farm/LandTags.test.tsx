import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { demoLand, demoRestoration, server } from '../test/handlers'
import { bridge } from './bridge'
import { LandTags } from './LandTags'

afterEach(() => {
  bridge.emit('set-view-inset', { left: 0, right: 0, top: 0, bottom: 0 })
  bridge.emit('doors-at', [])
  bridge.emit('yards-at', [])
  bridge.emit('veiled', false)
  document.querySelectorAll('[role="dialog"], button').forEach((node) => node.remove())
})

test('a price tag names its plot and sits where the scene puts it, hidden while it is off the canvas', () => {
  render(<LandTags land={demoLand} level={5} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 120, y: 80 } }))

  expect(tag.style.transform).toBe('translate3d(120px, 80px, 0px) translate(-50%, -100%)')
  expect(tag.style.visibility).toBe('visible')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: null }))
  expect(tag.style.visibility).toBe('hidden')
})

test('a tag ignores the scene talking about another plot', () => {
  render(<LandTags land={demoLand} level={5} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement

  act(() => bridge.emit('land-at', { key: 'south_orchard', at: { x: 10, y: 10 } }))

  expect(tag.style.visibility).toBe('')
})

test('a tag that would run off the left or right edge is held inside the screen', () => {
  render(<LandTags land={demoLand} level={5} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement
  Object.defineProperty(tag, 'offsetWidth', { value: 200 })

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 10, y: 80 } }))
  expect(tag.style.transform).toBe('translate3d(108px, 80px, 0px) translate(-50%, -100%)')

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 5000, y: 80 } }))
  expect(tag.style.transform).toBe(`translate3d(${window.innerWidth - 108}px, 80px, 0px) translate(-50%, -100%)`)
})

test('a price tag shows the price with a coin', () => {
  render(<LandTags land={demoLand} level={5} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement

  expect(tag?.querySelector('svg')).not.toBeNull()
})

test("a price tag is kept off the HUD, the dock and the sheets, the cover the page reports", () => {
  render(<LandTags land={demoLand} level={5} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement

  act(() => bridge.emit('set-view-inset', { left: 0, right: 0, top: 100, bottom: 200 }))
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 120, y: 90 } }))
  expect(tag.style.visibility).toBe('hidden')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 120, y: 300 } }))
  expect(tag.style.visibility).toBe('visible')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 120, y: window.innerHeight - 150 } }))
  expect(tag.style.visibility).toBe('hidden')
})

test("a price tag is kept off a building's door", () => {
  render(<LandTags land={demoLand} level={5} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement

  act(() => bridge.emit('doors-at', [{ x: 400, y: 300 }]))
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 430, y: 320 } }))
  expect(tag.style.visibility).toBe('hidden')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 700, y: 320 } }))
  expect(tag.style.visibility).toBe('visible')
})

test('a price tag is hidden while a fade veils the scene, even one that came back with the farm mid-fade', () => {
  act(() => bridge.emit('veiled', true))
  render(<LandTags land={demoLand} level={5} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 300, y: 300 } }))
  expect(tag.style.visibility).toBe('hidden')

  act(() => bridge.emit('veiled', false))
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 300, y: 300 } }))
  expect(tag.style.visibility).toBe('visible')
})

test('a price tag with any part under the cover or an open sheet is hidden, not left poking out', () => {
  render(<LandTags land={demoLand} level={5} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement
  Object.defineProperty(tag, 'offsetWidth', { value: 200 })
  Object.defineProperty(tag, 'offsetHeight', { value: 40 })
  const sheet = document.createElement('div')
  sheet.setAttribute('role', 'dialog')
  sheet.getBoundingClientRect = () => new DOMRect(700, 0, 324, 768)
  document.body.append(sheet)

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 650, y: 300 } }))
  expect(tag.style.visibility).toBe('hidden')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 550, y: 300 } }))
  expect(tag.style.visibility).toBe('visible')

  act(() => bridge.emit('set-view-inset', { left: 0, right: 0, top: 280, bottom: 0 }))
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 550, y: 300 } }))
  expect(tag.style.visibility).toBe('hidden')
})

test('at level 2 a plot he can buy shows its price, and a level-5 plot only a quiet sign with its name and level', () => {
  const near = { ...demoLand[0], key: 'near_copse', name: 'Near Copse', level: 2, price: 300 }
  render(<LandTags land={[near, ...demoLand]} level={2} onOpen={() => {}} />)

  const full = screen.getByText('Near Copse · Level 2').parentElement as HTMLElement
  expect(full).toHaveTextContent('300')
  expect(full.querySelector('svg')).not.toBeNull()
  const quiet = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement
  expect(quiet).toHaveTextContent(/^East Meadow · Level 5$/)
  expect(quiet.querySelector('svg')).toBeNull()
})

const outline = (left: number, right: number, top: number, bottom: number) => [
  { x: left, y: top },
  { x: right, y: top },
  { x: right, y: bottom },
  { x: left, y: bottom },
]

test('a tag whose box would overlap a yard on screen is hidden', () => {
  render(<LandTags land={demoLand} level={2} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement
  Object.defineProperty(tag, 'offsetWidth', { value: 200 })
  Object.defineProperty(tag, 'offsetHeight', { value: 30 })

  act(() => bridge.emit('yards-at', [outline(100, 400, 200, 400)]))
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 450, y: 215 } }))
  expect(tag.style.visibility).toBe('hidden')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 450, y: 200 } }))
  expect(tag.style.visibility).toBe('visible')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 510, y: 300 } }))
  expect(tag.style.visibility).toBe('visible')
})

test('a tag is kept off a button floating over the farm, as the find-me button is', () => {
  render(<LandTags land={demoLand} level={2} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement
  Object.defineProperty(tag, 'offsetWidth', { value: 200 })
  Object.defineProperty(tag, 'offsetHeight', { value: 20 })
  const button = document.createElement('button')
  button.getBoundingClientRect = () => new DOMRect(330, 590, 44, 44)
  document.body.append(button)

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 280, y: 640 } }))
  expect(tag.style.visibility).toBe('hidden')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 200, y: 640 } }))
  expect(tag.style.visibility).toBe('visible')
})

test("a tag in the grass beside a yard's far fence shows, though it sits inside the yard's bounding box", () => {
  render(<LandTags land={demoLand} level={2} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement
  Object.defineProperty(tag, 'offsetWidth', { value: 100 })
  Object.defineProperty(tag, 'offsetHeight', { value: 30 })
  const trapezoid = [
    { x: 400, y: 200 },
    { x: 600, y: 200 },
    { x: 800, y: 500 },
    { x: 200, y: 500 },
  ]

  act(() => bridge.emit('yards-at', [trapezoid]))
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 300, y: 250 } }))
  expect(tag.style.visibility).toBe('visible')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 500, y: 250 } }))
  expect(tag.style.visibility).toBe('hidden')
})

test('without checkVisibility, as on Safari before 17.4, a hidden or faded button does not hide a tag, as a visible one does', () => {
  expect(Element.prototype).not.toHaveProperty('checkVisibility')
  render(<LandTags land={demoLand} level={2} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement
  Object.defineProperty(tag, 'offsetWidth', { value: 200 })
  Object.defineProperty(tag, 'offsetHeight', { value: 20 })
  const hud = document.createElement('div')
  const button = document.createElement('button')
  button.getBoundingClientRect = () => new DOMRect(330, 590, 44, 44)
  hud.append(button)
  document.body.append(hud)
  const at = { x: 280, y: 640 }

  button.style.visibility = 'hidden'
  act(() => bridge.emit('land-at', { key: 'east_meadow', at }))
  expect(tag.style.visibility).toBe('visible')

  button.style.visibility = ''
  hud.style.visibility = 'hidden'
  act(() => bridge.emit('land-at', { key: 'east_meadow', at }))
  expect(tag.style.visibility).toBe('visible')

  hud.style.visibility = ''
  hud.style.display = 'none'
  act(() => bridge.emit('land-at', { key: 'east_meadow', at }))
  expect(tag.style.visibility).toBe('visible')

  hud.style.display = ''
  hud.style.opacity = '0'
  act(() => bridge.emit('land-at', { key: 'east_meadow', at }))
  expect(tag.style.visibility).toBe('visible')

  hud.style.opacity = ''
  act(() => bridge.emit('land-at', { key: 'east_meadow', at }))
  expect(tag.style.visibility).toBe('hidden')
  hud.remove()
})

test('where the browser has checkVisibility, a tag asks it whether a button shows', () => {
  const checkVisibility = vi.fn(() => false)
  Object.defineProperty(Element.prototype, 'checkVisibility', { configurable: true, value: checkVisibility })
  onTestFinished(() => {
    Reflect.deleteProperty(Element.prototype, 'checkVisibility')
  })
  render(<LandTags land={demoLand} level={2} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement
  Object.defineProperty(tag, 'offsetWidth', { value: 200 })
  Object.defineProperty(tag, 'offsetHeight', { value: 20 })
  const button = document.createElement('button')
  button.getBoundingClientRect = () => new DOMRect(330, 590, 44, 44)
  document.body.append(button)

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 280, y: 640 } }))
  expect(tag.style.visibility).toBe('visible')
  expect(checkVisibility).toHaveBeenCalledWith({ opacityProperty: true, visibilityProperty: true })
})

test('a tag fades in and out rather than blinking, and switches at once under reduced motion', () => {
  render(<LandTags land={demoLand} level={5} onOpen={() => {}} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement
  expect(tag).toHaveClass('opacity-0', 'transition-[opacity,visibility]', 'motion-reduce:transition-none')

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 300, y: 300 } }))
  expect(tag.style.opacity).toBe('1')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: null }))
  expect(tag.style.opacity).toBe('0')
  expect(tag.style.visibility).toBe('hidden')
})

test('a plot he owns has a tag that says what it is becoming and opens it', async () => {
  server.use(
    http.get('/api/restoration', () =>
      HttpResponse.json({
        ...demoRestoration,
        plots: [
          { plot_key: 'east_meadow', future: 'meadow', sown_on: null },
          { plot_key: 'south_orchard', future: 'woodland', sown_on: null },
          { plot_key: 'brook_clearing', future: 'pond', sown_on: null },
        ],
      }),
    ),
  )
  const onOpen = vi.fn()
  const owned = demoLand.map((plot) => ({ ...plot, owned: true, gap: null, stake: null }))
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <LandTags land={owned} level={5} onOpen={onOpen} />
    </QueryClientProvider>,
  )
  const tag = await screen.findByRole('button', { name: 'East Meadow: Meadow to sow' })
  expect(screen.getByRole('button', { name: 'Brook Clearing: Dug pond' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'South Orchard Corner: Woodland edge' })).toBeInTheDocument()

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 300, y: 200 } }))
  expect(tag.style.visibility).toBe('visible')
  tag.click()

  expect(onOpen).toHaveBeenCalledWith('east_meadow')
  expect(screen.queryByText('East Meadow · Level 5')).not.toBeInTheDocument()
  unmount()
})
