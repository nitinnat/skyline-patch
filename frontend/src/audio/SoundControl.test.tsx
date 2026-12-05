import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import { audioSettings } from '.'
import { SoundControl } from './SoundControl'

afterEach(() => {
  act(() => audioSettings.set({ muted: false, volume: 0.7, musicMuted: false, music: 0.5 }))
})

it('mutes, unmutes and sets the volume, and remembers it', async () => {
  const user = userEvent.setup()
  render(<SoundControl />)
  await user.click(screen.getByRole('button', { name: 'Sound' }))
  const toggle = await screen.findByRole('switch', { name: 'Sound' })
  expect(toggle).toBeChecked()

  await user.click(toggle)
  expect(toggle).not.toBeChecked()
  expect(JSON.parse(localStorage.getItem('garden-audio') ?? '{}')).toMatchObject({ muted: true, volume: 0.7 })

  fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '0.3' } })
  expect(audioSettings.get()).toMatchObject({ muted: false, volume: 0.3 })
  expect(toggle).toBeChecked()
})

it('sets and mutes the music on its own, and remembers it', async () => {
  const user = userEvent.setup()
  render(<SoundControl />)
  await user.click(screen.getByRole('button', { name: 'Sound' }))
  const music = await screen.findByRole('switch', { name: 'Music' })
  expect(music).toBeChecked()

  await user.click(music)
  expect(music).not.toBeChecked()
  expect(audioSettings.get()).toMatchObject({ muted: false, musicMuted: true })

  fireEvent.change(screen.getByRole('slider', { name: 'Music volume' }), { target: { value: '0.25' } })
  expect(music).toBeChecked()
  expect(JSON.parse(localStorage.getItem('garden-audio') ?? '{}')).toEqual({
    muted: false,
    volume: 0.7,
    musicMuted: false,
    music: 0.25,
  })
})
