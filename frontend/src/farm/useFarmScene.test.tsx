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

const { startWorld, cat } = vi.hoisted(() => {
  let arrive = () => {}
  const loaded = new Promise<void>((resolve) => (arrive = resolve))
  return { startWorld: vi.fn(() => () => {}), cat: { loaded, arrive: () => arrive() } }
})
vi.mock('./world', () => ({ startWorld }))
vi.mock('../world/catBody', () => ({ loadCatModel: () => cat.loaded }))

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
    },
  )
  return <div ref={holder} />
}

test('the farm lands only once the authored cat has loaded, so the cat built in code never shows first', async () => {
  render(<Farm />)
  await Promise.all([import('./world'), loadTreeModels(), loadBuildingModels(), loadDecorModels(), loadYardModels(), loadRoomModels()])
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(startWorld, 'everything else has loaded; the cat has not').not.toHaveBeenCalled()

  cat.arrive()

  await vi.waitFor(() => expect(startWorld).toHaveBeenCalledOnce())
})
