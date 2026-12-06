import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { Dock, DockLink } from './Hud'

test('a dock tab tints on hover only where a pointer can hover, so a tap does not leave it tinted', () => {
  render(
    <MemoryRouter>
      <Dock>
        <DockLink icon={null} label="Setup" to="/setup" />
      </Dock>
    </MemoryRouter>,
  )

  expect(screen.getByRole('link', { name: 'Setup' })).toHaveClass('[@media(hover:hover)]:hover:bg-white/50')
})
