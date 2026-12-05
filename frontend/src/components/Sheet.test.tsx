import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { DIP_MS, Sheet, SNAPS, type Snap, type SnapAction, snapReducer, useSheetDip } from './Sheet'

const run = (actions: SnapAction[], from: Snap = { kind: 'resting', at: SNAPS[1] }) => actions.reduce(snapReducer, from)

test('a dip drops the sheet for a moment and rises back to where the owner left it', () => {
  expect(run([{ type: 'dip' }])).toEqual({ kind: 'dipped', back: SNAPS[1] })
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
const at = (point: number) => Math.min(HIGH, point * window.innerHeight)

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

test('a reward that lands while its sheet is closing does not dip it', async () => {
  const cover = covers()
  const grabbed: { dip?: () => void } = {}
  render(
    <Sheet title="Basil" snap onCover={cover} onClose={() => {}}>
      <Grab into={grabbed} />
    </Sheet>,
  )

  await userEvent.click(screen.getByRole('button', { name: 'Close' }))
  act(() => grabbed.dip?.())

  expect(cover).not.toHaveBeenCalledWith(at(SNAPS[0]))
})
