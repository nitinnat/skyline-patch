import { expect, test } from 'vitest'
import type { FarmOut, LandscapeTile } from '../api/types'
import { demoFarm, demoLandFarm } from '../test/handlers'
import { blockedTiles, findPath, freeForDecoration, stepFrom, surfaceAt } from './grid'
import { canLandscape, changes, edgesBetween, farmPathLinks, PATH_PIECES, PIECE_LINKS, pathLinks, pathPiece, priceOf, tilesBetween, turnLinks } from './landscape'

const laidWith = (...landscape: LandscapeTile[]): FarmOut => ({ ...demoFarm, landscape })
const tile = (x: number, y: number, kind: string, layer: LandscapeTile['layer'] = 'ground'): LandscapeTile => ({ x, y, layer, kind })

test('ground goes on grass only, and not on the path, a yard or the trees', () => {
  expect(canLandscape(demoFarm, { x: 10, y: 20, layer: 'ground' })).toBe(true)
  expect(canLandscape(demoFarm, { x: 10, y: 6, layer: 'ground' })).toBe(false)
  expect(canLandscape(demoFarm, { x: 5, y: 9, layer: 'ground' })).toBe(false)
  expect(canLandscape(demoFarm, { x: 0, y: 0, layer: 'ground' })).toBe(false)
})

test('bought land takes landscaping like the clearing', () => {
  const meadow = demoLandFarm.land.find(({ key }) => key === 'east_meadow')!.rect
  const spot = { x: meadow.x + 3, y: meadow.y + 3, layer: 'ground' as const }

  expect(canLandscape(demoFarm, spot)).toBe(false)
  expect(canLandscape(demoLandFarm, spot)).toBe(true)
})

test('a plant takes a tile no decoration stands on, and once planted no decoration takes it', () => {
  const bench = demoFarm.decorations[0]

  expect(canLandscape(demoFarm, { x: 10, y: 20, layer: 'plant' })).toBe(true)
  expect(canLandscape(demoFarm, { x: bench.x!, y: bench.y!, layer: 'plant' })).toBe(false)
  const planted = laidWith(tile(10, 20, 'box_shrub', 'plant'))
  expect(freeForDecoration(planted, { x: 10, y: 20 })).toBe(false)
  expect(canLandscape(planted, { x: 10, y: 20, layer: 'plant' })).toBe(true)
})

test('a hedge may line the path but never cross it or close off a door', () => {
  expect(canLandscape(demoFarm, { x: 25, y: 7, layer: 'edge_n' })).toBe(true)
  expect(canLandscape(demoFarm, { x: 10, y: 6, layer: 'edge_w' })).toBe(false)
  expect(canLandscape(demoFarm, { x: 5, y: 5, layer: 'edge_n' })).toBe(false)
})

test('a quick drag paints every tile it passes over', () => {
  expect(tilesBetween({ x: 2, y: 2 }, { x: 5, y: 3 })).toEqual([
    { x: 2, y: 2 },
    { x: 3, y: 2 },
    { x: 4, y: 3 },
    { x: 5, y: 3 },
  ])
  expect(tilesBetween({ x: 4, y: 4 }, { x: 4, y: 4 })).toEqual([{ x: 4, y: 4 }])
})

test('a drag between grid corners traces the tile edges along the lines, across then down', () => {
  expect(edgesBetween({ x: 3, y: 5 }, { x: 1, y: 7 })).toEqual([
    { x: 2, y: 5, layer: 'edge_n' },
    { x: 1, y: 5, layer: 'edge_n' },
    { x: 1, y: 5, layer: 'edge_w' },
    { x: 1, y: 6, layer: 'edge_w' },
  ])
})

test('a stroke changes only what it may and what is not laid already, and grass clears only what is laid', () => {
  const farm = laidWith(tile(10, 20, 'gravel'), tile(11, 20, 'brick'))
  const spots = [10, 11, 12].map((x) => ({ x, y: 20, layer: 'ground' as const }))
  const onPath = { x: 10, y: 6, layer: 'ground' as const }

  expect(changes(farm, { kind: 'gravel', group: 'ground' }, [...spots, onPath]).map(({ x }) => x)).toEqual([11, 12])
  expect(changes(farm, { kind: null, group: 'ground' }, spots).map(({ x }) => x)).toEqual([10, 11])
  expect(priceOf(farm, 'gravel')).toBe(2)
  expect(priceOf(farm, null)).toBe(0)
})

test('a path tile joins the paths laid beside it and the farm path, at corners and junctions', () => {
  const farm = laidWith(tile(10, 7, 'stone_path'), tile(10, 8, 'gravel_path'), tile(11, 8, 'stone_path'), tile(9, 8, 'mulch'))

  expect(pathLinks(farm, { x: 10, y: 7 })).toEqual({ up: true, right: false, down: true, left: false })
  expect(pathLinks(farm, { x: 10, y: 8 })).toEqual({ up: true, right: true, down: false, left: false })
  expect(pathLinks(farm, { x: 11, y: 8 })).toEqual({ up: false, right: false, down: false, left: true })
})

test.each(PATH_PIECES)('a farm path tile joined as the %s piece is laid with it, turned to fit, whichever way it faces', (piece) => {
  for (const turn of [0, 1, 2, 3]) {
    const links = turnLinks(PIECE_LINKS[piece], turn)
    const laid = pathPiece(links)

    expect(laid.piece).toBe(piece)
    expect(laid.turns).toContain(turn)
    for (const fit of laid.turns) expect(turnLinks(PIECE_LINKS[piece], fit)).toEqual(links)
  }
})

test("the farm's path runs on through its doors, gates and the paths laid off it, and is kerbed on every other side", () => {
  const at = (farm: FarmOut, x: number, y: number) => pathPiece(farmPathLinks(farm, { x, y }))

  expect(at(demoFarm, 2, 6)).toEqual({ piece: 'end', turns: [3] })
  expect(at(demoFarm, 3, 6)).toEqual({ piece: 'straight', turns: [1, 3] })
  expect(at(demoFarm, 5, 5)).toEqual({ piece: 'straight', turns: [0, 2] })
  expect(at(demoFarm, 5, 6)).toEqual({ piece: 'tee', turns: [0] })
  expect(at(demoFarm, 8, 6)).toEqual({ piece: 'tee', turns: [2] })
  expect(at(demoFarm, 27, 6)).toEqual({ piece: 'corner', turns: [1] })
  expect(farmPathLinks(demoFarm, { x: 8, y: 7 })).toEqual({ up: true, right: false, down: true, left: false })
  const offshoot = laidWith(tile(10, 7, 'stone_path'), tile(12, 7, 'gravel'))
  expect(at(offshoot, 10, 6)).toEqual({ piece: 'tee', turns: [2] })
  expect(at(offshoot, 12, 6)).toEqual({ piece: 'straight', turns: [1, 3] })
})

test('hedges and scenery plants stop the gardener; edging and painted ground do not', () => {
  const farm = laidWith(
    tile(10, 21, 'hedge', 'edge_n'),
    tile(12, 20, 'edging', 'edge_w'),
    tile(14, 20, 'conifer', 'plant'),
    tile(13, 20, 'gravel'),
  )
  const blocked = blockedTiles(farm)

  expect(stepFrom(farm, blocked, { x: 10, y: 20 }, 'down')).toBeNull()
  expect(stepFrom(farm, blocked, { x: 11, y: 20 }, 'right')).toEqual({ x: 12, y: 20 })
  expect(stepFrom(farm, blocked, { x: 13, y: 20 }, 'right')).toBeNull()
  expect(findPath(farm, blocked, { x: 10, y: 20 }, { x: 10, y: 21 })?.length).toBe(3)
  expect(surfaceAt(farm, { x: 13, y: 20 })).toBe('path')
  expect(surfaceAt(farm, { x: 15, y: 20 })).toBe('grass')
})
