import { expect, test } from 'vitest'
import { demoFarm } from '../test/handlers'
import { freeForDecoration, panelAt } from '../farm/grid'
import { farmTargets } from '../farm/interact'
import { PILES, stickPiles, sticksAt } from './sticks'

const after = (...lying: string[]) => ({ ...demoFarm, wood: { ...demoFarm.wood, lying } })
const GALES = ['2026-01-02', '2026-01-05', '2026-01-09', '2026-01-11']

test('no sticks lie until a gale has brought some down', () => {
  expect(stickPiles(demoFarm)).toEqual([])
  expect(farmTargets(demoFarm).some(({ label }) => label === 'Fallen sticks')).toBe(false)
})

test('a pile lies for each gale, up to three, on free grass under the trees, nearest the cottage first and apart', () => {
  const one = stickPiles(after(GALES[0]))
  const piles = stickPiles(after(...GALES))

  expect(one.map(({ tile }) => tile)).toEqual([{ x: 2, y: 5 }])
  expect(one[0]).toMatchObject({ x: 2.3, z: 5.5 })
  expect(piles).toHaveLength(PILES)
  expect(piles[0]).toEqual(one[0])
  for (const { tile } of piles) {
    expect(demoFarm.layout.rows[tile.y][tile.x]).toBe('g')
    expect(freeForDecoration(demoFarm, tile)).toBe(true)
    for (const other of piles) if (other.tile !== tile) expect(Math.hypot(other.tile.x - tile.x, other.tile.y - tile.y)).toBeGreaterThanOrEqual(5)
  }
})

test('a piece set down where sticks lie moves them to the next free spot', () => {
  const farm = after(GALES[0])

  const moved = stickPiles({ ...farm, decorations: [...farm.decorations, { id: 50, item_key: 'barrel', x: 2, y: 5, turns: 0, lit: true }] })

  expect(moved).toHaveLength(1)
  expect(moved[0].tile).not.toEqual({ x: 2, y: 5 })
})

test('a tap on the sticks opens them, and the interact key reaches them', () => {
  const farm = after(GALES[0])

  expect(sticksAt(farm, { x: 2, y: 5 })).toBe(true)
  expect(panelAt(farm, { x: 2, y: 5 })).toEqual({ kind: 'wood' })
  expect(panelAt(demoFarm, { x: 2, y: 5 })).toBeNull()
  expect(farmTargets(farm)).toContainEqual({ tiles: [{ x: 2, y: 5 }], label: 'Fallen sticks', act: { x: 2, y: 5 } })
})
