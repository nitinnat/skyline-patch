import { http, HttpResponse } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'
import { demoBuy, server } from '../test/handlers'
import { api } from './client'

const SHOPS = [
  ['/api/farm/buy', (key: string) => api.buyItem(key)],
  ['/api/farm/furniture/buy', (key: string) => api.buyPiece(key)],
] as const

afterEach(() => vi.useRealTimers())

/** Records each buy the shop is sent, and answers them in turn: `lost` fails like a dropped connection. */
function shop(path: string, ...answers: ('bought' | 'refused' | 'lost')[]) {
  const sent: { item_key: string; request_id: string }[] = []
  server.use(
    http.post(path, async ({ request }) => {
      sent.push((await request.json()) as (typeof sent)[number])
      const answer = answers[sent.length - 1] ?? 'bought'
      if (answer === 'lost') return HttpResponse.error()
      return answer === 'bought' ? HttpResponse.json(demoBuy) : HttpResponse.json({ detail: 'Not enough coins.' }, { status: 409 })
    }),
  )
  return sent
}

test.each(SHOPS)('%s: a second tap before the answer is the same request', async (path, buy) => {
  const sent = shop(path)

  await Promise.all([buy('fence'), buy('fence')])

  expect(sent).toHaveLength(2)
  expect(sent[0].request_id).toMatch(/^[0-9a-f-]{36}$/)
  expect(sent[1]).toEqual(sent[0])
})

test.each(SHOPS)('%s: a buy that never heard back is sent again as the same request', async (path, buy) => {
  const sent = shop(path, 'lost', 'refused', 'bought')

  await expect(buy('fence')).rejects.toThrow('Could not reach the garden')
  await expect(buy('fence')).rejects.toThrow('Not enough coins.')
  await buy('fence')

  expect(sent[0].request_id).toMatch(/^[0-9a-f-]{36}$/)
  expect(new Set(sent.map(({ request_id }) => request_id)).size).toBe(1)
})

test.each(SHOPS)('%s: each buy after an answer, and each other piece, is a request of its own', async (path, buy) => {
  const sent = shop(path, 'lost')

  await expect(buy('lantern')).rejects.toThrow()
  await buy('fence')
  await buy('fence')
  await buy('lantern')

  const [lantern, fence, another, lanternAgain] = sent.map(({ request_id }) => request_id)
  expect(new Set([lantern, fence, another]).size).toBe(3)
  expect(lanternAgain).toBe(lantern)
})

test.each(SHOPS)('%s: a buy left unanswered is retried as the same request only for a while', async (path, buy) => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const sent = shop(path, 'lost', 'lost')

  await expect(buy('fence')).rejects.toThrow()
  vi.advanceTimersByTime(29_000)
  await expect(buy('fence')).rejects.toThrow()
  vi.advanceTimersByTime(29_000)
  await buy('fence')

  const [first, retry, laterRetry] = sent.map(({ request_id }) => request_id)
  expect(retry).toBe(first)
  expect(laterRetry).toBe(first)
})

test.each(SHOPS)('%s: a later buy of a piece whose answer was lost is a request of its own', async (path, buy) => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const sent = shop(path, 'lost')

  await expect(buy('fence')).rejects.toThrow()
  vi.advanceTimersByTime(31_000)
  await expect(buy('fence')).resolves.toEqual(demoBuy)

  expect(sent[1].request_id).toMatch(/^[0-9a-f-]{36}$/)
  expect(sent[1].request_id).not.toBe(sent[0].request_id)
})
