import { act, render, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { PieceThumb } from './PieceThumb'

const thumbOf = vi.hoisted(() => vi.fn((kind: string, item: string) => `${kind}-${item}.png`))
vi.mock('./pieceThumbs', () => ({ thumbOf }))

test('a piece thumb stands on a contact shadow, so a pale piece still reads on the cream card', async () => {
  const { container } = render(<PieceThumb item="floor_lamp" />)

  await waitFor(() => expect(container.querySelector('img')).not.toBeNull())
  expect(container.querySelector('[data-shadow]')).not.toBeNull()
})

test('decorations and cottage upgrades are drawn from their own models', async () => {
  const { container } = render(
    <>
      <PieceThumb item="bench" kind="decoration" />
      <PieceThumb item="porch" kind="home" />
    </>,
  )

  await waitFor(() => expect(container.querySelectorAll('img')).toHaveLength(2))
  expect([...container.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual(['decoration-bench.png', 'home-porch.png'])
})

test('a thumb is drawn only once its card scrolls near the view', async () => {
  const seen: ((entries: { isIntersecting: boolean }[]) => void)[] = []
  const original = globalThis.IntersectionObserver
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    writable: true,
    value: class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        seen.push(callback)
      }
      observe() {}
      disconnect() {}
    },
  })
  thumbOf.mockClear()
  try {
    const { container } = render(<PieceThumb item="sofa" />)
    await act(() => new Promise((done) => setTimeout(done, 50)))
    expect(thumbOf).not.toHaveBeenCalled()

    act(() => seen.forEach((callback) => callback([{ isIntersecting: true }])))

    await waitFor(() => expect(container.querySelector('img')).toHaveAttribute('src', 'furniture-sofa.png'))
  } finally {
    Object.defineProperty(globalThis, 'IntersectionObserver', { writable: true, value: original })
  }
})
