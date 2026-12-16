import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { keyBindings } from '../controls'
import { rebind } from '../controls/bindings'
import { DIP_MS, Sheet, SNAPS, type Snap, type SnapAction, snapReducer, useSheetDip, useSheetRaise } from './Sheet'

const run = (actions: SnapAction[], from: Snap = { kind: 'resting', at: SNAPS[1] }) => actions.reduce(snapReducer, from)

test('a dip drops the sheet for a moment and rises back to where the owner left it', () => {
  expect(run([{ type: 'dip' }])).toEqual({ kind: 'dipped', back: SNAPS[1], lifted: false, flight: true, visits: false })
  expect(run([{ type: 'snap', to: 1 }, { type: 'dip' }, { type: 'rise' }])).toEqual({ kind: 'resting', at: 1 })
})

test('a snap by the owner during a dip wins, and the rise that follows changes nothing', () => {
  expect(run([{ type: 'dip' }, { type: 'snap', to: 1 }, { type: 'rise' }])).toEqual({ kind: 'resting', at: 1 })
})

test('the lowest snap point is a resting place of its own', () => {
  expect(run([{ type: 'snap', to: SNAPS[0] }, { type: 'dip' }, { type: 'rise' }])).toEqual({
    kind: 'resting',
    at: SNAPS[0],
  })
})

test('a second reward during a dip does not stack', () => {
  expect(run([{ type: 'dip' }, { type: 'dip' }, { type: 'rise' }])).toEqual({ kind: 'resting', at: SNAPS[1] })
})

test('a quest visit holds the dip past the coin flight and the sheet rises only once the visits drain', () => {
  const held = run([{ type: 'snap', to: 1 }, { type: 'dip' }, { type: 'visits', pending: true }, { type: 'rise' }])
  expect(held).toEqual({ kind: 'dipped', back: 1, lifted: false, flight: false, visits: true })
  expect(run([{ type: 'visits', pending: false }], held)).toEqual({ kind: 'resting', at: 1 })
})

test('visits that drain before the coin flight ends leave the dip to the flight', () => {
  expect(run([{ type: 'dip' }, { type: 'visits', pending: true }, { type: 'visits', pending: false }])).toEqual({
    kind: 'dipped',
    back: SNAPS[1],
    lifted: false,
    flight: true,
    visits: false,
  })
})

test('an unpaid answer still dips the sheet for its visit', () => {
  expect(run([{ type: 'visits', pending: true }, { type: 'visits', pending: false }])).toEqual({ kind: 'resting', at: SNAPS[1] })
  expect(run([{ type: 'visits', pending: true }]).kind).toBe('dipped')
})

test('a snap by the owner during a visit wins, and the visits draining after it change nothing', () => {
  expect(run([{ type: 'dip' }, { type: 'visits', pending: true }, { type: 'snap', to: 1 }, { type: 'visits', pending: false }])).toEqual({
    kind: 'resting',
    at: 1,
  })
})

test('a step that raised the sheet lowers it back to where it was once it is done', () => {
  expect(run([{ type: 'raise' }])).toEqual({ kind: 'raised', back: SNAPS[1] })
  expect(run([{ type: 'raise' }, { type: 'lower' }])).toEqual({ kind: 'resting', at: SNAPS[1] })
})

test('a snap by the owner while raised wins, and the step ending after it changes nothing', () => {
  expect(run([{ type: 'raise' }, { type: 'snap', to: SNAPS[0] }, { type: 'lower' }])).toEqual({ kind: 'resting', at: SNAPS[0] })
})

test('a reward during a raised step dips the sheet, and it still goes back to where it was before the step', () => {
  const dipped = run([{ type: 'snap', to: SNAPS[0] }, { type: 'raise' }, { type: 'dip' }])
  expect(run([{ type: 'rise' }], dipped)).toEqual({ kind: 'raised', back: SNAPS[0] })
  expect(run([{ type: 'rise' }, { type: 'lower' }], dipped)).toEqual({ kind: 'resting', at: SNAPS[0] })
  expect(run([{ type: 'lower' }, { type: 'rise' }], dipped)).toEqual({ kind: 'resting', at: SNAPS[0] })
})

test('a second raise keeps the point the first one gives back', () => {
  expect(run([{ type: 'raise' }, { type: 'raise' }, { type: 'lower' }])).toEqual({ kind: 'resting', at: SNAPS[1] })
})

afterEach(() => vi.restoreAllMocks())

function Grab({ into }: { into: { dip?: () => void } }) {
  into.dip = useSheetDip()
  return <p>Inside</p>
}

const HIGH = 800
const covers = () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(HIGH)
  return vi.fn()
}
const at = (point: number) => ({ bottom: Math.min(HIGH, point * window.innerHeight), right: 0 })

test('a reward inside a sheet dips that sheet for a moment, then it rises back', () => {
  vi.useFakeTimers()
  const cover = covers()
  const grabbed: { dip?: () => void } = {}
  render(
    <Sheet title="Basil" snap onCover={cover} onClose={() => {}}>
      <Grab into={grabbed} />
    </Sheet>,
  )
  expect(cover).toHaveBeenLastCalledWith(at(SNAPS[1]))

  act(() => grabbed.dip?.())
  expect(cover).toHaveBeenLastCalledWith(at(SNAPS[0]))
  act(() => vi.advanceTimersByTime(DIP_MS))
  expect(cover).toHaveBeenLastCalledWith(at(SNAPS[1]))
  vi.useRealTimers()
})

test('a compact phone sheet tells the farm it covers only its compact height, so the farm stays in view above it', () => {
  const cover = covers()
  document.documentElement.style.fontSize = '16px'
  render(
    <Sheet title="Weather" snap compact="17rem" onCover={cover} onClose={() => {}}>
      <p>Clear</p>
    </Sheet>,
  )

  expect(cover).toHaveBeenLastCalledWith({ bottom: 272, right: 0 })
  document.documentElement.style.fontSize = ''
})

function Step() {
  const raise = useSheetRaise()
  useEffect(raise, [raise])
  return <p>Step</p>
}

test('a phone sheet raised for a step goes back down when the step is done, not left tall over what is left', () => {
  const cover = covers()
  const sheet = (step: boolean) => (
    <Sheet title="Greenhouse" snap onCover={cover} onClose={() => {}}>
      {step && <Step />}
    </Sheet>
  )
  const { rerender } = render(sheet(false))

  rerender(sheet(true))
  expect(cover).toHaveBeenLastCalledWith(at(1))
  rerender(sheet(false))
  expect(cover).toHaveBeenLastCalledWith(at(SNAPS[1]))
})

test('a sheet held by quest visits stays low until they drain, however long they take', () => {
  vi.useFakeTimers()
  const cover = covers()
  const grabbed: { dip?: () => void } = {}
  const sheet = (hold: boolean) => (
    <Sheet title="Today" snap hold={hold} onCover={cover} onClose={() => {}}>
      <Grab into={grabbed} />
    </Sheet>
  )
  const { rerender } = render(sheet(false))

  rerender(sheet(true))
  act(() => grabbed.dip?.())
  act(() => vi.advanceTimersByTime(DIP_MS * 3))
  expect(cover).toHaveBeenLastCalledWith(at(SNAPS[0]))
  rerender(sheet(false))
  expect(cover).toHaveBeenLastCalledWith(at(SNAPS[1]))
  vi.useRealTimers()
})

test('a reward that lands after its sheet has gone never dips the sheet opened since', () => {
  const cover = covers()
  const grabbed: { dip?: () => void } = {}
  const first = render(
    <Sheet title="Basil" snap onClose={() => {}}>
      <Grab into={grabbed} />
    </Sheet>,
  )
  const late = grabbed.dip
  first.unmount()
  render(
    <Sheet title="Tomato" snap onCover={cover} onClose={() => {}}>
      <Grab into={{}} />
    </Sheet>,
  )

  act(() => late?.())

  expect(cover).not.toHaveBeenCalledWith(at(SNAPS[0]))
})

test('a wide sheet tells the farm what it covers only once it knows where it stands, never the whole screen first', () => {
  const original = window.matchMedia
  window.matchMedia = (query: string) => Object.assign(original(query), { matches: query === '(min-width: 1024px)' })
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockReturnValue(window.innerWidth - 444)
  const cover = vi.fn()

  render(
    <Sheet title="Lemon" onCover={cover} onClose={() => {}}>
      <p>Inside</p>
    </Sheet>,
  )

  expect(cover).not.toHaveBeenCalledWith({ bottom: 0, right: window.innerWidth })
  expect(cover).toHaveBeenLastCalledWith({ bottom: 0, right: 444 })
  window.matchMedia = original
})

test('a sheet that turns from wide to phone keeps its snap point controlled', () => {
  const original = window.matchMedia
  window.matchMedia = (query: string) => Object.assign(original(query), { matches: query === '(min-width: 1024px)' })
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const sheet = () => (
    <Sheet title="Lemon" snap onClose={() => {}}>
      <p>Inside</p>
    </Sheet>
  )
  const { rerender } = render(sheet())

  window.matchMedia = original
  rerender(sheet())

  expect(error.mock.calls.flat().join(' ')).not.toMatch(/uncontrolled/)
})

const barred = () => (
  <Sheet title="Shop" subtitle={<button type="button">Shed</button>} bar={<div role="radiogroup" aria-label="Shop view" />} onClose={() => {}}>
    <p>Inside</p>
  </Sheet>
)

test('on a phone a sheet with a bar keeps its header to one row, the bar standing in for the title it still names', () => {
  render(barred())

  const header = screen.getByRole('radiogroup', { name: 'Shop view' }).closest('header')
  expect(screen.getByRole('dialog', { name: 'Shop' })).toBeInTheDocument()
  expect(screen.getByText('Shop')).toHaveClass('sr-only')
  expect(header).toContainElement(screen.getByRole('button', { name: 'Shed' }))
  expect(header).toContainElement(screen.getByRole('button', { name: 'Close' }))
})

test('on a wide screen the title shows and the bar sits under it', () => {
  const original = window.matchMedia
  window.matchMedia = (query: string) => Object.assign(original(query), { matches: query === '(min-width: 1024px)' })

  render(barred())

  expect(screen.getByText('Shop')).not.toHaveClass('sr-only')
  expect(screen.getByRole('radiogroup', { name: 'Shop view' }).closest('header')).toBeNull()
  window.matchMedia = original
})

test('the first field in a sheet sits below the scroll edge, so its outline is never clipped', () => {
  render(
    <Sheet title="Add several" onClose={() => {}}>
      <input aria-label="Search plants" />
    </Sheet>,
  )

  const scroller = screen.getByRole('textbox', { name: 'Search plants' }).parentElement
  expect(scroller).toHaveClass('overflow-y-auto', 'pt-1')
})

test('Esc closes a sheet, and so does a key bound to Close, but not when typed into a field', async () => {
  const result = rebind(keyBindings.get(), 'back', 1, 'q')
  if (result.kind !== 'bound') throw new Error(result.reason)
  keyBindings.set(result.bindings)
  const closed = vi.fn()
  render(
    <Sheet title="Basil" onClose={closed}>
      <input aria-label="Note" />
    </Sheet>,
  )

  fireEvent.keyDown(screen.getByLabelText('Note'), { key: 'q' })
  await new Promise((done) => setTimeout(done, 50))
  expect(closed).not.toHaveBeenCalled()

  fireEvent.keyDown(document.body, { key: 'q' })
  await waitFor(() => expect(closed).toHaveBeenCalledOnce())
  keyBindings.reset()
})
