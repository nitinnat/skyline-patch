import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { demoClaim, demoProjects, server } from '../test/handlers'
import { ProjectCard, ProjectsPage, readyToClaim } from './Projects'

const card = (name: string) => within(screen.getByRole('listitem', { name }))

test('a project in progress shows each step as "3 of 5" with a quiet bar, its purse and no Claim', () => {
  render(<ProjectCard project={demoProjects[0]} onClaim={() => {}} />)

  expect(card('Bird Table').getByText('3 of 5')).toBeInTheDocument()
  expect(card('Bird Table').getByRole('progressbar', { name: 'Birds met' })).toHaveAttribute('aria-valuenow', '3')
  expect(card('Bird Table').getByText('250')).toBeInTheDocument()
  expect(card('Bird Table').queryByRole('button', { name: /Claim/ })).toBeNull()
})

test('a finished project offers Claim with its purse, and says where it was claimed from', async () => {
  const onClaim = vi.fn()
  render(<ProjectCard project={demoProjects[1]} onClaim={onClaim} />)

  await userEvent.click(card('Herb Shelf').getByRole('button', { name: 'Claim 200 coins' }))

  expect(onClaim).toHaveBeenCalledWith(card('Herb Shelf').getByRole('button', { name: 'Claim 200 coins' }))
})

test('a claimed project settles as Done with its date', () => {
  render(<ProjectCard project={demoProjects[2]} onClaim={() => {}} />)

  expect(card('Settled In').getByText('Done Apr 2')).toBeInTheDocument()
  expect(card('Settled In').queryByRole('button')).toBeNull()
})

test('a seasonal project out of season waits for its season, with no count, no red and no Claim', () => {
  render(<ProjectCard project={demoProjects[3]} onClaim={() => {}} />)

  expect(card('Winter Keeper').getByText('Comes back next winter')).toBeInTheDocument()
  expect(card('Winter Keeper').queryByRole('progressbar')).toBeNull()
  expect(card('Winter Keeper').queryByRole('button')).toBeNull()
  expect(screen.getByRole('listitem', { name: 'Winter Keeper' }).outerHTML).not.toMatch(/berry|red|fail/i)
})

test('the projects resting until their season come after the rest', async () => {
  server.use(http.get('/api/projects', () => HttpResponse.json([demoProjects[3], ...demoProjects.slice(0, 3)])))
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProjectsPage onClaimed={() => {}} />
    </QueryClientProvider>,
  )

  await screen.findByRole('listitem', { name: 'Winter Keeper' })
  const names = screen.getAllByRole('listitem').flatMap((item) => item.getAttribute('aria-label') ?? [])

  expect(names).toEqual(['Bird Table', 'Herb Shelf', 'Settled In', 'Winter Keeper'])
})

test('the land, seed tin and trial bed projects show their own steps', () => {
  const steps = [
    ['Wild Acre', 'Meadows sown', 0, 1],
    ['Seed Keeper', 'Plants saved from', 2, 3],
    ['Tested First', 'Trials finished', 1, 2],
  ] as const
  for (const [name, label, have, need] of steps) {
    render(<ProjectCard project={{ ...demoProjects[0], key: name, name, steps: [{ label, have, need }] }} onClaim={() => {}} />)

    expect(card(name).getByText(`${have} of ${need}`)).toBeInTheDocument()
    expect(card(name).getByRole('progressbar', { name: label })).toHaveAttribute('aria-valuenow', String(have))
  }
})

test('only a finished, unclaimed project is ready to claim', () => {
  expect(demoProjects.map(readyToClaim)).toEqual([false, true, false, false])
})

test('claiming pays through the reward moment and the card settles as Done', async () => {
  const onClaimed = vi.fn()
  let listed = demoProjects
  server.use(
    http.get('/api/projects', () => HttpResponse.json(listed)),
    http.post('/api/projects/herb_shelf/claim', () => {
      listed = demoProjects.map((project) => (project.key === 'herb_shelf' ? demoClaim.project : project))
      return HttpResponse.json(demoClaim)
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProjectsPage onClaimed={onClaimed} />
    </QueryClientProvider>,
  )

  await userEvent.click(await screen.findByRole('button', { name: 'Claim 200 coins' }))

  expect(await card('Herb Shelf').findByText('Done Apr 20')).toBeInTheDocument()
  expect(onClaimed).toHaveBeenCalledWith(demoClaim, expect.any(HTMLElement))
  expect(screen.queryByRole('button', { name: /Claim/ })).toBeNull()
})
