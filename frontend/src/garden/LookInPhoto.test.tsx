import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { keys } from '../api/queries'
import type { CareThread, Quest } from '../api/types'
import { TodayPanel } from '../farm/TodayPanel'
import { demoAction, demoJournal, demoThread, demoToday, server } from '../test/handlers'
import { LookCloser } from './LookCloser'

const look = demoToday.quests.find(({ kind }) => kind === 'look_in')!
const checkBack: Quest = { ...look, title: 'Check back on the Marigold', check_back: true }
const noticed: CareThread = {
  ...demoThread,
  noticed_on: '2026-06-12',
  photo: { id: 21, url: '/media/noticed.jpg', day: '2026-06-12', stage: 'growing' },
}

function serve(threads: CareThread[] = []) {
  const answered = vi.fn()
  const uploaded = vi.fn()
  server.use(
    http.get('/api/today', () => HttpResponse.json(demoToday)),
    http.get('/api/plants/3/journal', () => HttpResponse.json({ ...demoJournal, plant: { ...demoJournal.plant, name: 'Marigold' }, threads })),
    http.post('/api/quests/:id/complete', () => {
      answered()
      return HttpResponse.json(demoAction)
    }),
    http.post('/api/plants/3/photo', () => {
      uploaded()
      return HttpResponse.json({ log_id: 30, photo_url: '/media/new.jpg' }, { status: 201 })
    }),
  )
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:preview' }))
  return { answered, uploaded }
}

function renderPanel(quests: Quest[], client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  render(
    <QueryClientProvider client={client}>
      <TodayPanel
        today={{ ...demoToday, quests }}
        folded={[]}
        onFold={vi.fn()}
        onOpen={vi.fn()}
        onToast={vi.fn()}
        onPaid={vi.fn()}
      />
      <LookCloser />
    </QueryClientProvider>,
  )
  return userEvent.setup({ pointerEventsCheck: 0 })
}

const leaf = () => new File(['leaf'], 'leaf.jpg', { type: 'image/jpeg' })

test("a Look in card's camera saves a photo to the plant's journal and answers nothing", async () => {
  const { answered, uploaded } = serve()
  const user = renderPanel([look])
  const card = within(screen.getByRole('group', { name: look.title }))

  await user.upload(await card.findByLabelText('Add a photo of the Marigold'), leaf())

  expect(await card.findByText('Photo saved')).toBeInTheDocument()
  expect(uploaded).toHaveBeenCalledTimes(1)
  expect(answered).not.toHaveBeenCalled()
  expect(card.getByRole('button', { name: 'Looks good' })).toBeEnabled()
})

test("the Try this step after something's off offers the camera", async () => {
  const { uploaded } = serve()
  const user = renderPanel([look])

  await user.click(screen.getByRole('button', { name: "Something's off" }))
  const step = within(await screen.findByRole('dialog', { name: 'Look closer at the Marigold' }))
  await user.click(step.getByRole('button', { name: 'Yellow leaves' }))

  expect(await step.findByText('A photo now makes it easy to compare when I check back.')).toBeInTheDocument()
  await user.upload(step.getByLabelText('Add a photo of the Marigold'), leaf())
  expect(await step.findByText('Photo saved')).toBeInTheDocument()
  expect(uploaded).toHaveBeenCalledTimes(1)
})

test('a check back shows the photo from the day the problem was noticed', async () => {
  serve([noticed])
  renderPanel([checkBack])
  const card = within(screen.getByRole('group', { name: checkBack.title }))

  const print = await card.findByRole('button', { name: 'Photo from Jun 12, 2026' })
  expect(print.querySelector('img')).toHaveAttribute('src', '/media/noticed.jpg?thumb=1')
  expect(card.queryByLabelText(/^Add (a )?photo/)).not.toBeInTheDocument()
})

test('a check back without a photo from that day looks as it did', async () => {
  serve([{ ...noticed, photo: null }])
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  renderPanel([checkBack], client)
  const card = within(screen.getByRole('group', { name: checkBack.title }))

  await waitFor(() => expect(client.getQueryState(keys.journal(checkBack.plant_id))?.status).toBe('success'))
  expect(card.queryByRole('img')).not.toBeInTheDocument()
  expect(card.queryByRole('button', { name: /^Photo from/ })).not.toBeInTheDocument()
})
