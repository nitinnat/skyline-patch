import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import { audioSettings } from '.'
import { SoundControl } from './SoundControl'

afterEach(() => {
  act(() => audioSettings.set({ muted: false, volume: 0.7 }))
})

it('mutes, unmutes and sets the volume, and remembers it', async () => {
  const user = userEvent.setup()
  render(<SoundControl />)
  await user.click(screen.getByRole('button', { name: 'Sound' }))
  const toggle = await screen.findByRole('button', { name: 'On' })
  expect(toggle).toHaveAttribute('aria-pressed', 'true')

  await user.click(toggle)
  expect(screen.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'false')
  expect(JSON.parse(localStorage.getItem('garden-audio') ?? '{}')).toEqual({ muted: true, volume: 0.7 })

  fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '0.3' } })
  expect(audioSettings.get()).toEqual({ muted: false, volume: 0.3 })
  expect(screen.getByRole('button', { name: 'On' })).toBeInTheDocument()
})
