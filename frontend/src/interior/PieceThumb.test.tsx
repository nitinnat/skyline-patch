import { render, waitFor } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { PieceThumb } from './PieceThumb'

vi.mock('./pieceThumbs', () => ({ pieceThumb: () => 'lamp.png', decorationThumb: () => 'lamp.png' }))

test('a piece thumb stands on a contact shadow, so a pale piece still reads on the cream card', async () => {
  const { container } = render(<PieceThumb item="floor_lamp" />)

  await waitFor(() => expect(container.querySelector('img')).not.toBeNull())
  expect(container.querySelector('[data-shadow]')).not.toBeNull()
})
