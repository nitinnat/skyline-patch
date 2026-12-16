import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { HowMany } from './HowMany'

test('a count past the most keeps every digit typed, says the limit and cannot be saved', async () => {
  const onSave = vi.fn()
  render(<HowMany question="How many did you pick?" other="Skip" onSave={onSave} onOther={() => {}} />)
  const user = userEvent.setup()
  const count = screen.getByRole('textbox', { name: 'How many did you pick?' })

  await user.clear(count)
  await user.type(count, '100000')

  expect(count).toHaveValue('100000')
  expect(count).toHaveAccessibleDescription('Up to 999 in one pick.')
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  await user.type(count, '{Enter}')
  expect(onSave).not.toHaveBeenCalled()
})

test('a tap on the box selects its number, so typing replaces it, and the tap ending leaves it selected', async () => {
  render(<HowMany question="How many did you pick?" other="Skip" onSave={() => {}} onOther={() => {}} />)
  const user = userEvent.setup()
  const count = screen.getByRole('textbox', { name: 'How many did you pick?' })

  await user.click(count)

  expect(fireEvent.mouseUp(count)).toBe(false)
  await user.keyboard('12')
  expect(count).toHaveValue('12')
})
