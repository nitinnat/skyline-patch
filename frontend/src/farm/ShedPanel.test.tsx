import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { demoFarm } from '../test/handlers'
import { ShedPanel } from './ShedPanel'

test('the shed reports the cover it takes to the farm, and clears it once it closes', () => {
  const onCover = vi.fn()
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <ShedPanel farm={demoFarm} season="spring" onPlace={() => {}} onPostcards={() => {}} onClose={() => {}} onCover={onCover} />
    </QueryClientProvider>,
  )
  expect(onCover).toHaveBeenCalled()

  unmount()

  expect(onCover).toHaveBeenLastCalledWith({ bottom: 0, right: 0 })
})
