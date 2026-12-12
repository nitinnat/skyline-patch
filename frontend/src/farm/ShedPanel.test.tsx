import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { expect, test, vi } from 'vitest'
import type { FarmOut } from '../api/types'
import { InteriorShop } from '../interior/InteriorShop'
import { demoFarm } from '../test/handlers'
import { bridge } from './bridge'
import { ShedPanel } from './ShedPanel'
import { ShopPanel } from './ShopPanel'

vi.mock('../interior/pieceThumbs', () => ({ thumbOf: (kind: string, item: string) => `${kind}-${item}.png` }))

const sideTable = { id: 9, item_key: 'side_table', interior: null, x: null, y: null, turns: 2 }
const withSideTable: FarmOut = { ...demoFarm, furniture: [...demoFarm.furniture.filter(({ interior }) => interior !== null), sideTable] }

const show = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>)

const shed = (farm: FarmOut, onClose = () => {}) => {
  show(<ShedPanel farm={farm} season="spring" onPlace={() => {}} onPostcards={() => {}} onClose={onClose} />)
  return within(screen.getByRole('dialog', { name: 'Shed' }))
}

test('the shed reports the cover it takes to the farm, and clears it once it closes', () => {
  const onCover = vi.fn()
  const { unmount } = show(
    <ShedPanel farm={demoFarm} season="spring" onPlace={() => {}} onPostcards={() => {}} onClose={() => {}} onCover={onCover} />,
  )
  expect(onCover).toHaveBeenCalled()

  unmount()

  expect(onCover).toHaveBeenLastCalledWith({ bottom: 0, right: 0 })
})

test('a stored cottage piece has a Place button that starts the placement the Cottage tab starts', async () => {
  const user = userEvent.setup()
  const started = vi.fn()
  const off = bridge.on('furnish-piece', started)
  const closeShop = vi.fn()
  const closeShed = vi.fn()
  show(<InteriorShop farm={withSideTable} onPlace={closeShop} />)
  await user.click(screen.getByRole('button', { name: 'Place the Side table' }))
  const page = shed(withSideTable, closeShed)

  expect(page.getByText('In the shed, for the cottage')).toBeInTheDocument()
  await user.click(page.getByRole('button', { name: 'Place Side table' }))
  off()

  expect(started.mock.calls).toEqual([[{ id: 9, turns: 2 }], [{ id: 9, turns: 2 }]])
  expect(closeShop).toHaveBeenCalledOnce()
  expect(closeShed).toHaveBeenCalledOnce()
})

test("the shop's shed count is the number of Place buttons in the shed", () => {
  show(
    <ShopPanel
      farm={demoFarm}
      season="spring"
      dismissed={false}
      openQuests={0}
      onBought={() => {}}
      onBuilt={() => {}}
      onShed={() => {}}
      onToday={() => {}}
      onClose={() => {}}
    />,
  )
  const count = screen.getByRole('button', { name: /^Shed, \d+ to place$/ }).getAttribute('aria-label')?.match(/\d+/)?.[0]

  expect(shed(demoFarm).getAllByRole('button', { name: /^Place / })).toHaveLength(Number(count))
})

test('the Stored tab lists what is truly stored before what is out on the farm', () => {
  const rows = shed(withSideTable).getAllByRole('listitem')

  expect(rows.map((row) => within(row).getAllByRole('button')[0].getAttribute('aria-label'))).toEqual([
    'Place Lantern',
    'Place Side table',
    'Move Bench',
  ])
})
