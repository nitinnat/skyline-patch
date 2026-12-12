import { expect, test } from 'vitest'
import { api } from '../api/client'

test('a request the game did not make is refused, as the backend refuses it', async () => {
  const bare = await fetch('/api/garden')

  expect(bare.status).toBe(403)
  expect((await api.getGarden()).areas.length).toBeGreaterThan(0)
})

test('a thing changed by id comes back under the id that was asked for', async () => {
  expect((await api.updateArea(41, { name: 'Porch' })).id).toBe(41)
  expect((await api.updatePot(42, { size: 'L' })).id).toBe(42)
  expect((await api.updatePlant(43, { variety: 'Genovese' })).id).toBe(43)
})

test('a decoration or a piece of furniture comes back where the request put it, and stored when it was put away', async () => {
  expect(await api.placeDecoration(7, 12, 15, 1)).toMatchObject({ id: 7, x: 12, y: 15, turns: 1 })
  expect(await api.storeDecoration(7)).toMatchObject({ id: 7, x: null, y: null })
  expect(await api.placePiece(8, { interior: 'cottage', x: 3, y: 4, turns: 2 })).toMatchObject({ id: 8, interior: 'cottage', x: 3, y: 4, turns: 2 })
  expect(await api.storePiece(8)).toMatchObject({ id: 8, interior: null, x: null, y: null })
})
