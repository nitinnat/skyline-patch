import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { buzz } from '../components/sound'
import { audioSettings } from '.'
import { SoundControl } from './SoundControl'

afterEach(() => {
  act(() => audioSettings.set({ muted: false, volume: 0.7, musicMuted: false, music: 0.5, haptics: true }))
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
    haptics: true,
  })
})

it('turns vibration off where the device can vibrate, and then answers stay still', async () => {
  const vibrate = vi.fn()
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
  const user = userEvent.setup()
  render(<SoundControl />)
  await user.click(screen.getByRole('button', { name: 'Sound' }))
  const vibration = await screen.findByRole('switch', { name: 'Vibration' })
  buzz(10)
  expect(vibrate).toHaveBeenCalledExactlyOnceWith(10)

  await user.click(vibration)
  buzz(10)
  expect(vibration).not.toBeChecked()
  expect(audioSettings.get().haptics).toBe(false)
  expect(vibrate).toHaveBeenCalledOnce()
  Reflect.deleteProperty(navigator, 'vibrate')
})

it('never vibrates with reduced motion on, and hides the switch where nothing can vibrate', async () => {
  const vibrate = vi.fn()
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
  const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    Object.assign(new EventTarget(), {
      matches: true,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
    }),
  )
  buzz(10)
  expect(vibrate).not.toHaveBeenCalled()
  media.mockRestore()
  Reflect.deleteProperty(navigator, 'vibrate')

  const user = userEvent.setup()
  render(<SoundControl />)
  await user.click(screen.getByRole('button', { name: 'Sound' }))
  await screen.findByRole('switch', { name: 'Music' })
  expect(screen.queryByRole('switch', { name: 'Vibration' })).not.toBeInTheDocument()
})
