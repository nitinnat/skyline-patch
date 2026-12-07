import { expect, test } from 'vitest'
import { farmReducer, startState } from '../farm/farmState'
import { blockedTiles, interactionAt, panelAt, pointOf, tapRoute } from '../farm/grid'
import { interiorFor } from '../interior/scenes'
import { demoFarm, demoGreenhouseFarm } from '../test/handlers'

const farm = demoGreenhouseFarm
const door = { x: 17, y: 5 }

test('the built greenhouse is walked round, and a tap anywhere on it walks to its door', () => {
  const blocked = blockedTiles(farm)
  const route = tapRoute(farm, blocked, pointOf(farm.layout.spawn), { x: 16, y: 3 })

  expect(blocked.has('16,3') && !blocked.has('17,5')).toBe(true)
  expect(route?.at(-1)).toEqual(door)
  expect(panelAt(farm, { x: 18, y: 2 })).toEqual({ kind: 'greenhouse' })
  expect(panelAt(demoFarm, { x: 18, y: 2 })).toBeNull()
})

test('coming to rest on its doorstep takes him inside, as the other buildings do', () => {
  expect(interactionAt(farm, door)).toEqual({ kind: 'greenhouse' })
  expect(interiorFor(interactionAt(farm, door))).toBe('greenhouse')
  expect(interactionAt(farm, pointOf(farm.layout.shed.door))).toEqual({ kind: 'shed' })
  expect(interactionAt(demoFarm, door)).toBeNull()
})

test('a bench inside opens the greenhouse sheet at its tray, and walking off closes it', () => {
  const opened = farmReducer(startState(false), { type: 'interact', interaction: { kind: 'greenhouse', tray: 301 } })

  expect(opened.overlay).toEqual({ kind: 'greenhouse', tray: 301 })
  expect(farmReducer(opened, { type: 'interact', interaction: null }).overlay).toEqual({ kind: 'none' })
})
