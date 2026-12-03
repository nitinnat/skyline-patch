import { QueryClient } from '@tanstack/react-query'
import { expect, test } from 'vitest'
import { ApiError } from './client'
import { invalidateCoinsAndQuests, invalidateGarden, keys, retry } from './queries'

function seededClient() {
  const client = new QueryClient()
  for (const key of [keys.garden, keys.today, keys.farm, keys.history(2), keys.profile(1)]) client.setQueryData(key, {})
  return client
}

const stale = (client: QueryClient) =>
  client
    .getQueryCache()
    .getAll()
    .filter((query) => query.state.isInvalidated)
    .map((query) => query.queryKey)

test('the query keys are the ones every screen shares', () => {
  expect([keys.garden, keys.today, keys.farm, keys.history(2), keys.profile(1)]).toEqual([
    ['garden'],
    ['today'],
    ['farm'],
    ['history', 2],
    ['profile', 1],
  ])
})

test('a change to coins or quests invalidates today and the farm', async () => {
  const client = seededClient()

  await invalidateCoinsAndQuests(client)

  expect(stale(client)).toEqual([['today'], ['farm']])
})

test('a change to the garden also invalidates the garden', async () => {
  const client = seededClient()

  await invalidateGarden(client)

  expect(stale(client)).toEqual([['garden'], ['today'], ['farm']])
})

test.each([
  [404, 0, false],
  [422, 0, false],
  [500, 0, true],
  [500, 1, false],
  [0, 0, true],
  [0, 1, false],
])('a %i response after %i failures is retried: %s', (status, failures, expected) => {
  expect(retry(failures, new ApiError(status, 'detail'))).toBe(expected)
})
