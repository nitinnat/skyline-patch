import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import atlas from '../sprites/atlas.json'
import { AreaGrid } from './AreaGrid'
import { PotSprite } from './PotSprite'

const HINT = 'Swipe sideways to see the rest.'

afterEach(() => vi.unstubAllGlobals())

function measured() {
  let resize = (_entries: { contentRect: { width: number } }[]) => {}
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: typeof resize) {
        resize = callback
      }
      observe() {}
      disconnect() {}
    },
  )
  return (width: number) => act(() => resize([{ contentRect: { width } }]))
}

function drawn(container: HTMLElement, name: keyof typeof atlas.frames, scale: number) {
  const { x, y, w } = atlas.frames[name].frame
  return [...container.querySelectorAll<HTMLElement>('[aria-hidden]')].filter(
    ({ style }) => style.backgroundPosition === `${-x * scale}px ${-y * scale}px` && style.width === `${w * scale}px`,
  )
}

test('without layout it draws a railing row and one 48 pixel cell per foot', () => {
  const renderCell = vi.fn((x: number, y: number) => `${x},${y}`)
  const { container } = render(<AreaGrid width_ft={3} depth_ft={2} renderCell={renderCell} />)

  expect(renderCell.mock.calls).toEqual([
    [0, 0, 48],
    [1, 0, 48],
    [2, 0, 48],
    [0, 1, 48],
    [1, 1, 48],
    [2, 1, 48],
  ])
  expect(drawn(container, 'tile_railing', 3)).toHaveLength(3)
  expect(drawn(container, 'tile_balcony', 3)).toHaveLength(9)
  expect(container).toHaveTextContent('2,1')
})

test.each([
  [330, 48, 3],
  [383, 48, 3],
  [384, 64, 4],
  [1000, 64, 4],
  [100, 48, 3],
])('a %i pixel container gives 6 columns of %i pixels with sprites at scale %i', (width, cellSize, scale) => {
  const resize = measured()
  const renderCell = vi.fn(() => null)
  const { container } = render(<AreaGrid width_ft={6} depth_ft={1} renderCell={renderCell} />)

  resize(width)

  expect(renderCell).toHaveBeenLastCalledWith(5, 0, cellSize)
  expect(drawn(container, 'tile_balcony', scale)).toHaveLength(12)
  expect(drawn(container, 'tile_railing', scale)).toHaveLength(6)
})

test.each([
  [10, 358],
  [10, 479],
  [3, 100],
])('a %i foot grid in a %i pixel container says it can be swiped', (width_ft, width) => {
  const resize = measured()
  render(<AreaGrid width_ft={width_ft} depth_ft={1} renderCell={() => null} />)

  resize(width)

  expect(screen.getByText(HINT)).toBeInTheDocument()
})

test.each([
  [10, 480],
  [10, 576],
  [6, 358],
  [6, 384],
])('a %i foot grid that fits a %i pixel container has no hint', (width_ft, width) => {
  const resize = measured()
  render(<AreaGrid width_ft={width_ft} depth_ft={1} renderCell={() => null} />)

  resize(width)

  expect(screen.queryByText(HINT)).not.toBeInTheDocument()
})

test('the hint goes when the container grows and is not there before the first measurement', () => {
  const resize = measured()
  render(<AreaGrid width_ft={10} depth_ft={1} renderCell={() => null} />)

  expect(screen.queryByText(HINT)).not.toBeInTheDocument()

  resize(358)
  expect(screen.getByText(HINT)).toBeInTheDocument()

  resize(600)
  expect(screen.queryByText(HINT)).not.toBeInTheDocument()
})

test('a pot is drawn with its first plant on top', () => {
  const { container } = render(<PotSprite size="L" plant={{ category: 'fruiting', stage: 'blooming' }} scale={3} />)

  expect(drawn(container, 'pot_l', 3)).toHaveLength(1)
  expect(drawn(container, 'plant_fruiting_blooming', 3)).toHaveLength(1)
})

test('an empty pot is drawn alone', () => {
  const { container } = render(<PotSprite size="S" scale={2} />)

  expect(drawn(container, 'pot_s', 2)).toHaveLength(1)
  expect(container.querySelectorAll('[aria-hidden]')).toHaveLength(1)
})
