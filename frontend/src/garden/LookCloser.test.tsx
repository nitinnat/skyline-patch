import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { CompleteIn, Quest, TodayOut } from '../api/types'
import { TodayPanel } from '../farm/TodayPanel'
import { demoAction, demoThread, demoToday, server } from '../test/handlers'
import { questAnswers } from './care'
import { LookCloser } from './LookCloser'

const look = demoToday.quests.find(({ kind }) => kind === 'look_in')!
const checkBack: Quest = {
  ...look,
  title: 'Check back on the Marigold',
  reason: 'Is the Marigold perking up? A few days ago you noticed yellow leaves.',
  paid: false,
  check_back: true,
  cause: null,
  forecast: null,
}

function serve(today: TodayOut) {
  const answers: CompleteIn[] = []
  const symptoms: unknown[] = []
  server.use(
    http.get('/api/today', () => HttpResponse.json(today)),
    http.post('/api/quests/:id/complete', async ({ request }) => {
      answers.push((await request.json()) as CompleteIn)
      return HttpResponse.json(demoAction)
    }),
    http.post('/api/plants/3/symptoms', async ({ request }) => {
      symptoms.push(await request.json())
      return HttpResponse.json(demoThread)
    }),
  )
  return { answers, symptoms }
}

function renderPanel(today: TodayOut) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TodayPanel today={today} folded={[]} onFold={vi.fn()} onOpen={vi.fn()} onToast={vi.fn()} onPaid={vi.fn()} />
      <LookCloser />
    </QueryClientProvider>,
  )
  return userEvent.setup({ pointerEventsCheck: 0 })
}

const withQuests = (quests: Quest[]): TodayOut => ({ ...demoToday, quests })

test('a check back asks better, same or worse, and only the ones that are not better look closer', () => {
  expect(questAnswers(checkBack).map(({ label, closer }) => [label, closer])).toEqual([
    ['Better', undefined],
    ['Same', { plantId: 3, again: true }],
    ['Worse', { plantId: 3, again: true }],
  ])
  expect(questAnswers(look).map(({ label, closer }) => [label, closer])).toEqual([
    ['Looks good', undefined],
    ["Something's off", { plantId: 3, again: false }],
  ])
})

test("something's off leads to a look closer step that gives a tip and says when it will check back", async () => {
  const today = withQuests([look])
  const { answers, symptoms } = serve(today)
  const user = renderPanel(today)

  await user.click(screen.getByRole('button', { name: "Something's off" }))
  const step = within(await screen.findByRole('dialog', { name: 'Look closer at the Marigold' }))
  expect(step.getByText('What do you see? Pick the closest one.')).toBeInTheDocument()
  expect(step.getAllByRole('button').map((button) => button.textContent)).toEqual([
    '',
    'Yellow leaves',
    'Drooping',
    'Spots',
    'Pests',
    'Crispy edges',
    'Not growing',
    'Not sure, skip for now',
  ])

  await user.click(step.getByRole('button', { name: 'Yellow leaves' }))

  expect(await step.findByText(demoThread.tip)).toBeInTheDocument()
  expect(step.getByText(/I'll check back with you on Thursday, Jun 18/)).toBeInTheDocument()
  expect(answers).toEqual([{ answer: 'something_off', note: null }])
  expect(symptoms).toEqual([{ symptom: 'yellow_leaves' }])

  await user.click(step.getByRole('button', { name: 'Got it' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('skipping the step logs nothing more', async () => {
  const today = withQuests([look])
  const { symptoms } = serve(today)
  const user = renderPanel(today)

  await user.click(screen.getByRole('button', { name: "Something's off" }))
  const step = within(await screen.findByRole('dialog', { name: 'Look closer at the Marigold' }))
  await user.click(step.getByRole('button', { name: 'Not sure, skip for now' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(symptoms).toEqual([])
})

test('a check back answered better just says thanks', async () => {
  const today = withQuests([checkBack])
  const { answers } = serve(today)
  const user = renderPanel(today)

  expect(screen.getByText(checkBack.reason)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Better' }))

  await waitFor(() => expect(answers).toEqual([{ answer: 'better', note: null }]))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('a check back answered worse looks closer again', async () => {
  const today = withQuests([checkBack])
  const { answers } = serve(today)
  const user = renderPanel(today)

  await user.click(screen.getByRole('button', { name: 'Worse' }))

  expect(await screen.findByRole('dialog', { name: 'How does the Marigold look now?' })).toBeInTheDocument()
  expect(answers).toEqual([{ answer: 'worse', note: null }])
})
