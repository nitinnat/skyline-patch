import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { keepReadPass } from '../api/laptop'
import { MadeForReal } from './MadeForReal'

afterEach(() => keepReadPass(undefined))

test("on the laptop a batch's photo carries the read pass", () => {
  keepReadPass('99.abc')
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <MadeForReal
        batches={[{ id: 6, produce: 'Basil', made_on: '2026-06-10', made_real_on: '2026-06-12', photo_url: '/media/a.jpg' }]}
      />
    </QueryClientProvider>,
  )

  expect(container.querySelector('img')).toHaveAttribute('src', '/media/a.jpg?thumb=1&pass=99.abc')
})
