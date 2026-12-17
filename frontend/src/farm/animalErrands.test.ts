import * as THREE from 'three'
import { afterEach, expect, test, vi } from 'vitest'
import { ACTION_SECONDS, TOSSES } from '../world/heroAnim'
import { runMotion } from '../world/motion'
import { animalErrands, BESIDE } from './animalErrands'

const reduce = (on: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: on && query.includes('reduce'), addEventListener() {}, removeEventListener() {} }))

afterEach(() => vi.unstubAllGlobals())

function setup(canWalk = true) {
  reduce(false)
  const hero = new THREE.Object3D()
  const calls = {
    act: vi.fn(),
    walkTo: vi.fn(() => canWalk),
    scatter: vi.fn(() => ({ x: 1, z: 1 })),
    listen: vi.fn(),
    grain: vi.fn(),
    sound: vi.fn(),
    openHive: vi.fn(),
  }
  return { hero, calls, errands: animalErrands({ hero, ...calls }) }
}

const until = (seconds: number) => {
  for (let t = 0; t <= seconds; t += 0.05) runMotion(performance.now() / 1000 + t)
}

test('beside the hens he throws grain at once, with a cluck and grain thrown at each toss', () => {
  const { calls, errands } = setup()
  errands.send({ kind: 'hens', at: { x: 1, z: 1 } })

  expect(calls.walkTo).not.toHaveBeenCalled()
  expect(calls.scatter).toHaveBeenCalledWith({ x: 0, z: 0 })
  expect(calls.act).toHaveBeenCalledWith('scatter', Math.PI / 4)
  expect(calls.sound).toHaveBeenCalledWith('cluck')
  expect(calls.grain).toHaveBeenCalledWith({ x: 1, z: 1 }, TOSSES)
})

test('far from the hens he walks over first and throws once he comes to rest; with no henhouse near nothing happens', () => {
  const { calls, errands } = setup()
  errands.send({ kind: 'hens', at: { x: BESIDE + 3, z: 0 } })
  expect(calls.walkTo).toHaveBeenCalledWith({ x: BESIDE + 3, z: 0 })
  expect(calls.scatter).not.toHaveBeenCalled()

  errands.rested()
  expect(calls.act).toHaveBeenCalledWith('scatter', expect.any(Number))

  calls.scatter.mockReturnValueOnce(null as never)
  calls.act.mockClear()
  errands.send({ kind: 'hens', at: { x: 1, z: 0 } })
  expect(calls.act).not.toHaveBeenCalled()
  expect(calls.sound).toHaveBeenCalledTimes(1)
})

test('at the hive he leans in to listen and the card opens once the listen is over', () => {
  const { calls, errands } = setup()
  errands.send({ kind: 'hive', at: { x: 0, z: 1 } })

  expect(calls.listen).toHaveBeenCalledWith({ x: 0, z: 1 })
  expect(calls.act).toHaveBeenCalledWith('listen', 0)
  expect(calls.openHive).not.toHaveBeenCalled()
  until(ACTION_SECONDS.listen + 0.1)
  expect(calls.openHive).toHaveBeenCalledTimes(1)
})

test('walking off before the listen is over lets the card go, as does a new errand on the way', () => {
  const { calls, errands } = setup()
  errands.send({ kind: 'hive', at: { x: 0, z: 1 } })
  errands.drop()
  until(ACTION_SECONDS.listen + 0.1)
  expect(calls.openHive).not.toHaveBeenCalled()

  errands.send({ kind: 'hive', at: { x: 9, z: 0 } })
  errands.drop()
  errands.rested()
  expect(calls.listen).toHaveBeenCalledTimes(1)
})

test('with reduced motion the hens only cluck and the hive is heard as its card opens at once', () => {
  const { calls, errands } = setup()
  reduce(true)
  errands.send({ kind: 'hens', at: { x: 1, z: 0 } })
  expect(calls.sound).toHaveBeenCalledWith('cluck')
  expect(calls.act).not.toHaveBeenCalled()
  expect(calls.grain).not.toHaveBeenCalled()

  errands.send({ kind: 'hive', at: { x: 1, z: 0 } })
  expect(calls.listen).toHaveBeenCalled()
  expect(calls.openHive).toHaveBeenCalledTimes(1)
})

test('with no way to the hive he listens from where he is', () => {
  const { calls, errands } = setup(false)
  errands.send({ kind: 'hive', at: { x: 8, z: 0 } })
  expect(calls.listen).toHaveBeenCalled()
})
