import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { keys } from '../api/queries'
import type { Animals } from '../api/types'
import { demoAnimals } from '../test/handlers'
import { MouseNote } from './MouseNote'

function wrap(animals?: Animals) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  if (animals) client.setQueryData(keys.animals, animals)
  return render(
    <QueryClientProvider client={client}>
      <MouseNote />
    </QueryClientProvider>,
  )
}

test('the morning after a catch, the farm notes it', async () => {
  wrap()
  expect(await screen.findByText('The cat caught a mouse by the shed last night.')).toBeInTheDocument()
})

test.each([
  [true, false],
  [false, false],
])('after a night with a mouse %s and caught %s there is no note', (mouse, caught) => {
  const nights = [{ night: '2026-05-02', mouse, caught }, ...demoAnimals.mice.nights.slice(1)]
  const { container } = wrap({ ...demoAnimals, mice: { ...demoAnimals.mice, nights } })
  expect(container).toBeEmptyDOMElement()
})
