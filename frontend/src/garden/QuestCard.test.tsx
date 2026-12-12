import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { type Answer, QuestCard } from './care'

const answers: Answer[] = [
  { label: 'Sheltered it', care: 'sheltered', primary: true, send: vi.fn() },
  { label: 'Later', care: 'soil_wet', send: vi.fn() },
]

function card(props: Partial<Parameters<typeof QuestCard>[0]> = {}) {
  return (
    <QuestCard
      mark="protect"
      title="Shelter the Basil"
      reason="Low of 32°F coming, it suffers below 35°F."
      reward={12}
      answers={answers}
      pending={false}
      onAnswer={vi.fn()}
      compact
      {...props}
    />
  )
}

test('a compact quest card shows its reason under the title', () => {
  render(card())

  expect(screen.getByText('Low of 32°F coming, it suffers below 35°F.')).toBeInTheDocument()
})

test('a compact quest card without an error reserves no empty line', () => {
  const { container } = render(card())

  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(container.querySelector('p:empty')).toBeNull()
})

test('an error appears over the reason without moving the answers', async () => {
  const { rerender } = render(card())
  const [shelter, later] = screen.getAllByRole('button')

  rerender(card({ error: "Couldn't save, try again." }))

  expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save, try again.")
  expect(screen.getByRole('alert')).toHaveClass('absolute')
  expect(screen.getAllByRole('button')).toEqual([shelter, later])
})

test('answering still calls the answer with the tapped button', async () => {
  const onAnswer = vi.fn()
  render(card({ onAnswer }))

  await userEvent.click(screen.getByRole('button', { name: 'Sheltered it' }))

  expect(onAnswer).toHaveBeenCalledWith(answers[0], expect.any(HTMLButtonElement))
})
