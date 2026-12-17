import { render } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { demoFarm } from '../test/handlers'
import { loadRoomModels } from '../interior/roomModels'
import { seasonOn } from '../world/season'
import { loadBuildingModels } from './buildingModels'
import { loadDecorModels } from './decorModels'
import { loadTreeModels } from './treeModels'
import { useFarmScene } from './useFarmScene'
import { loadYardModels } from './yardModels'

const { startWorld, cat, landscaping, hero } = vi.hoisted(() => {
  const later = () => {
    let arrive = () => {}
    const loaded = new Promise<void>((resolve) => (arrive = resolve))
    return { loaded, arrive: () => arrive() }
  }
  return { startWorld: vi.fn(() => () => {}), cat: later(), landscaping: later(), hero: later() }
})
vi.mock('./world', () => ({ startWorld }))
vi.mock('../world/catBody', () => ({ loadCatModel: () => cat.loaded }))
vi.mock('./landscapeModels', () => ({ loadLandscapeModels: () => landscaping.loaded }))
vi.mock('../world/heroBody', () => ({ loadHeroModel: () => hero.loaded }))

function Farm() {
  const { holder } = useFarmScene(
    { latitude: 40, longitude: -100, timezone: 'America/Chicago' },
    {
      farm: demoFarm,
      editing: false,
      placing: null,
      weather: undefined,
      ground: 'mild',
      sheetPot: null,
      season: seasonOn('2026-07-11', 40),
      sightings: undefined,
      meadows: undefined,
      broods: undefined,
      mice: undefined,
    },
  )
  return <div ref={holder} />
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

test('the farm lands only once the authored cat, landscaping and gardener have loaded, so none built in code shows first', async () => {
  render(<Farm />)
  await Promise.all([import('./world'), loadTreeModels(), loadBuildingModels(), loadDecorModels(), loadYardModels(), loadRoomModels()])
  await settle()
  expect(startWorld, 'everything else has loaded; the cat, the landscaping and the gardener have not').not.toHaveBeenCalled()

  cat.arrive()
  await settle()
  expect(startWorld, 'the landscaping has not loaded').not.toHaveBeenCalled()

  landscaping.arrive()
  await settle()
  expect(startWorld, 'the gardener has not loaded').not.toHaveBeenCalled()

  hero.arrive()

  await vi.waitFor(() => expect(startWorld).toHaveBeenCalledOnce())
})
