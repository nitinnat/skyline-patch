import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { delay, HttpResponse, http } from 'msw'
import { expect, test, vi } from 'vitest'
import { keys } from '../api/queries'
import type { FarmOut } from '../api/types'
import { demoFarm, server } from '../test/handlers'
import { bridge } from './bridge'
import { useLampSwitch } from './useLampSwitch'

function Switch({ fail }: { fail: (message: string) => void }) {
  useLampSwitch(fail)
  return null
}

function mount(fail = vi.fn()) {
  const client = new QueryClient()
  client.setQueryData(keys.farm, demoFarm)
  render(
    <QueryClientProvider client={client}>
      <Switch fail={fail} />
    </QueryClientProvider>,
  )
  const lit = () => client.getQueryData<FarmOut>(keys.farm)?.decorations.find(({ id }) => id === 1)?.lit
  return { lit, fail }
}

test('a switched lamp goes dark at once and sends one switch for it', async () => {
  const sent: unknown[] = []
  server.use(
    http.patch('/api/farm/decorations/:id', async ({ params, request }) => {
      sent.push([params.id, await request.json()])
      await delay(40)
      return HttpResponse.json({ ...demoFarm.decorations[0], lit: false })
    }),
  )
  const { lit } = mount()

  act(() => bridge.emit('switch-lamp', { id: 1, lit: false }))

  expect(lit()).toBe(false)
  await act(() => new Promise((resolve) => setTimeout(resolve, 60)))
  expect(sent).toEqual([['1', { lit: false }]])
})

test('a refused switch says why and lights the lamp again', async () => {
  server.use(
    http.patch('/api/farm/decorations/:id', () => HttpResponse.json({ detail: 'Only a lamp switches on and off.' }, { status: 409 })),
  )
  const { lit, fail } = mount()

  act(() => bridge.emit('switch-lamp', { id: 1, lit: false }))
  await act(() => new Promise((resolve) => setTimeout(resolve, 40)))

  expect(fail).toHaveBeenCalledWith('Only a lamp switches on and off.')
  expect(lit()).toBe(true)
})
