import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import { demoLessons, server } from '../test/handlers'
import { SeasonLessons } from './SeasonLessons'

const page = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SeasonLessons />
    </QueryClientProvider>,
  )

test('each lesson of the last season shows its finding, the numbers behind it and its source', async () => {
  page()

  const section = within(await screen.findByRole('region', { name: 'Lessons from Autumn 2025' }))
  const lessons = section.getAllByRole('listitem').filter((item) => item.parentElement?.tagName === 'OL')
  expect(lessons.map((item) => item.querySelector('p')?.textContent)).toEqual(demoLessons.lessons.map(({ finding }) => finding))
  expect(within(lessons[0]).getByText('Sunny balcony: usually every 2 days, from 14 gaps between waterings')).toBeInTheDocument()
  expect(within(lessons[1]).getByRole('link', { name: 'extension.example.edu' })).toHaveAttribute(
    'href',
    'https://extension.example.edu/tomato',
  )
  expect(within(lessons[0]).queryByRole('link')).not.toBeInTheDocument()
})

test('a season with too little behind it says so instead of guessing', async () => {
  server.use(http.get('/api/almanac/lessons', () => HttpResponse.json({ ...demoLessons, start: '2025-12-01', season: 'winter', lessons: [] })))
  page()

  expect(await screen.findByRole('region', { name: 'Lessons from Winter 2025 to 2026' })).toBeInTheDocument()
  expect(screen.getByText('Not enough to tell yet')).toBeInTheDocument()
  expect(screen.queryByRole('list')).not.toBeInTheDocument()
})
