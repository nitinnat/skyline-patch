import { expect, test } from 'vitest'
import { demoFarm, demoGreenhouseFarm } from '../test/handlers'
import { plantedBeds } from '../test/beds'
import { pointOf } from './grid'
import { farmTargets, opensLabel, pickTarget, potLabel, type Target } from './interact'

const at = (label: string, ...tiles: [number, number][]): Target<string> => ({ tiles: tiles.map(pointOf), label, act: label })
const hero = { x: 5, y: 5 }

test('he acts on what is right in front of him, never beside or behind him', () => {
  const targets = [at('below', [5, 6]), at('above', [5, 4])]

  expect(pickTarget(hero, 'up', targets)?.label).toBe('above')
  expect(pickTarget(hero, 'down', targets)?.label).toBe('below')
  expect(pickTarget(hero, 'left', targets)).toBeNull()
  expect(pickTarget(hero, 'right', targets)).toBeNull()
})

test('reach is about one tile: a diagonal step ahead counts, two tiles away does not', () => {
  expect(pickTarget(hero, 'up', [at('corner', [6, 4])])?.label).toBe('corner')
  expect(pickTarget(hero, 'up', [at('far', [5, 3])])).toBeNull()
})

test('of several in reach the one most squarely in front wins, then the first listed', () => {
  expect(pickTarget(hero, 'up', [at('corner', [4, 4]), at('ahead', [5, 4])])?.label).toBe('ahead')
  expect(pickTarget(hero, 'up', [at('left', [4, 4]), at('right', [6, 4])])?.label).toBe('left')
})

test('a target across several tiles is reached by any of them', () => {
  expect(pickTarget(hero, 'down', [at('bed', [3, 6], [4, 6], [5, 6], [6, 6])])?.label).toBe('bed')
})

test('a pot is named by its plants, a bed by its name, and an empty pot as one', () => {
  const [pot] = demoFarm.pots
  expect(potLabel(demoFarm, pot)).toBe(pot.plants[0].name)
  expect(potLabel(demoFarm, { ...pot, plants: [] })).toBe('Empty pot')
  expect(potLabel(demoFarm, { ...pot, plants: [pot.plants[0], { ...pot.plants[0], name: 'Mint' }] })).toBe(`${pot.plants[0].name} and Mint`)

  const beds = plantedBeds(demoFarm)
  const [bed] = beds.beds
  const bedPot = beds.pots.find(({ id }) => id === bed.pot_id)
  expect(bedPot && potLabel(beds, bedPot)).toBe(bed.name)
})

test('on the farm every pot is a target, and every building by its walls and its door', () => {
  const targets = farmTargets(demoFarm)
  const { cottage } = demoFarm.layout

  expect(targets.filter(({ label }) => label === 'Go inside')).toHaveLength(3)
  const door = pointOf(cottage.door)
  const home = targets.find(({ tiles }) => tiles.some(({ x, y }) => x === door.x && y === door.y))
  expect(home?.act).toEqual({ x: cottage.x, y: cottage.y })
  expect(pickTarget({ x: door.x, y: door.y + 1 }, 'up', targets)).toBe(home)
  expect(pickTarget(door, 'up', targets)).toBe(home)
})

test('just back out of a building, on its doorstep facing away, the interact key still reaches its door', () => {
  const targets = farmTargets(demoFarm)
  const door = pointOf(demoFarm.layout.cottage.door)
  const home = targets.find(({ doorstep }) => doorstep?.x === door.x && doorstep.y === door.y)

  expect(home?.act).toEqual({ x: demoFarm.layout.cottage.x, y: demoFarm.layout.cottage.y })
  for (const facing of ['down', 'left', 'right'] as const) expect(pickTarget(door, facing, targets)).toBe(home)
})

test('something squarely ahead wins over the doorstep underfoot', () => {
  const step = { tiles: [{ x: 5, y: 4 }], label: 'door', act: 'door', doorstep: hero }

  expect(pickTarget(hero, 'down', [step, at('pot', [5, 6])])?.label).toBe('pot')
  expect(pickTarget(hero, 'left', [step, at('pot', [5, 6])])?.label).toBe('door')
})

test('stations are named for the sheet they open, a tray for what is sown in it', () => {
  const [tray] = demoGreenhouseFarm.greenhouse.trays
  expect(opensLabel(demoFarm, { kind: 'shop' })).toBe('Shop')
  expect(opensLabel(demoFarm, { kind: 'shed' })).toBe('Shed')
  expect(opensLabel(demoFarm, { kind: 'larder' })).toBe('Larder')
  expect(opensLabel(demoFarm, { kind: 'almanac' })).toBe('Almanac')
  expect(opensLabel(demoFarm, { kind: 'seedTin' })).toBe('Seed tin')
  expect(opensLabel(demoFarm, { kind: 'sketchbook' })).toBe('Sketchbook')
  expect(opensLabel(demoGreenhouseFarm, { kind: 'greenhouse' })).toBe('Greenhouse')
  expect(opensLabel(demoGreenhouseFarm, { kind: 'greenhouse', tray: tray.id })).toBe('Tomato and 2 more')
  const bare = { ...demoGreenhouseFarm, greenhouse: { ...demoGreenhouseFarm.greenhouse, trays: [{ ...tray, sowings: [] }] } }
  expect(opensLabel(bare, { kind: 'greenhouse', tray: tray.id })).toBe('Seed tray')
})
