import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { PantryJar } from '../api/types'
import { bridge } from '../farm/bridge'
import { server } from '../test/handlers'
import { pantryJars } from './pantry'
import { PantryJars } from './PantryJars'

const PICKLE: PantryJar = { id: 7, name: 'Pickled hot peppers', method: 'pickled-peppers', vessel: 'jar', plant_key: 'chilli', color: '#d42a1e', made_on: '2026-08-03', made_real: false }

const shown = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PantryJars />
    </QueryClientProvider>,
  )

test('the pantry read from the kitchen is handed to the rooms that shelve it', async () => {
  server.use(http.get('/api/kitchen/pantry', () => HttpResponse.json([PICKLE])))
  const told = vi.fn()
  const off = bridge.on('set-pantry', told)
  shown()

  await vi.waitFor(() => expect(told).toHaveBeenCalledWith([PICKLE]))
  expect(pantryJars()).toEqual([PICKLE])
  off()
})

test('a jar tapped on the shelves is named, with the day it was made', () => {
  shown()

  act(() => bridge.emit('jar-picked', PICKLE))

  expect(screen.getByRole('status')).toHaveTextContent('Pickled hot peppersMade Aug 3')
})

test('a jar made for real says so when tapped', () => {
  shown()

  act(() => bridge.emit('jar-picked', { ...PICKLE, made_real: true }))

  expect(screen.getByRole('status')).toHaveTextContent('Pickled hot peppersMade Aug 3, made for real too')
})
