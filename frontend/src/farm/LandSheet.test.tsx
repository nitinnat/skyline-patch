import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { demoFarm, demoLand } from '../test/handlers'
import { LandSheet } from './LandSheet'

test('the land sheet reports the cover it takes to the farm, and clears it once it closes', () => {
  const onCover = vi.fn()
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <LandSheet farm={demoFarm} land={demoLand[0]} onBought={() => {}} onToday={() => {}} onClose={() => {}} onCover={onCover} />
    </QueryClientProvider>,
  )
  expect(onCover).toHaveBeenCalled()

  unmount()

  expect(onCover).toHaveBeenLastCalledWith({ bottom: 0, right: 0 })
})
