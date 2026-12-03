import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import atlas from './atlas.json'
import { Sprite } from './Sprite'

test('draws pot_m at scale 3 as 48 by 48 from its atlas frame', () => {
  const sprite = render(<Sprite name="pot_m" scale={3} />).container.querySelector('div')
  const { x, y } = atlas.frames.pot_m.frame

  expect(sprite?.style).toMatchObject({
    width: '48px',
    height: '48px',
    backgroundImage: 'url("/assets/sprites.png")',
    backgroundPosition: `${-x * 3}px ${-y * 3}px`,
    backgroundSize: '768px 384px',
    imageRendering: 'pixelated',
  })
  expect(sprite).toHaveAttribute('aria-hidden', 'true')
})

test('draws a frame at its own size by default and passes the class name on', () => {
  const sprite = render(<Sprite name="cottage" className="mx-auto" />).container.querySelector('div')
  const { x, y } = atlas.frames.cottage.frame

  expect(sprite?.style).toMatchObject({
    width: '80px',
    height: '64px',
    backgroundPosition: `${-x}px ${-y}px`,
    backgroundSize: '256px 128px',
  })
  expect(sprite).toHaveClass('mx-auto')
})

test('throws on a frame the atlas does not have', () => {
  expect(() => render(<Sprite name="pot_xl" />)).toThrow('Unknown sprite frame "pot_xl"')
})
