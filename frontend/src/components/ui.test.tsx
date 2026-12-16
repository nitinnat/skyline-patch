import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import { controlClass, SearchField, Segmented } from './ui'

const SIZES = { S: 'Small', M: 'Medium', L: 'Large' }

function Sizes({ onChange }: { onChange: (size: keyof typeof SIZES) => void }) {
  const [size, setSize] = useState<keyof typeof SIZES>('M')
  return (
    <Segmented
      label="Size"
      value={size}
      options={SIZES}
      onChange={(next) => {
        setSize(next)
        onChange(next)
      }}
    />
  )
}

const radio = (name: string) => screen.getByRole('radio', { name })

test('the arrow keys move through a segmented control, choosing each option and wrapping at the ends', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<Sizes onChange={onChange} />)

  radio('Medium').focus()
  await user.keyboard('{ArrowRight}')
  expect(radio('Large')).toHaveFocus()
  expect(radio('Large')).toBeChecked()
  await user.keyboard('{ArrowDown}')
  expect(radio('Small')).toBeChecked()
  await user.keyboard('{ArrowLeft}{ArrowUp}{Home}{End}')

  expect(onChange.mock.calls.flat()).toEqual(['L', 'S', 'L', 'M', 'S', 'L'])
})

test('only the chosen option of a segmented control is in the Tab order, and other keys are left alone', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(
    <>
      <Sizes onChange={onChange} />
      <button type="button">Save</button>
    </>,
  )

  await user.tab()
  expect(radio('Medium')).toHaveFocus()
  await user.keyboard('x')
  await user.tab()

  expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus()
  expect(onChange).not.toHaveBeenCalled()
})

test('a search field is a labelled searchbox whose edge is drawn inside it, never a ring a scroll container clips', () => {
  render(<SearchField label="Search plants" placeholder="Tomato..." />)

  const box = screen.getByRole('searchbox', { name: 'Search plants' })
  expect(box).toHaveAttribute('autocomplete', 'off')
  expect(controlClass).not.toMatch(/\bring-/)
  expect(controlClass).toContain('focus:shadow-[inset_')
})
