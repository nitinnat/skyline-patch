import { expect, test } from 'vitest'
import { voice } from '../audio/voices'
import { fakeAudioContext } from '../test/audioContext'
import { SEASONS } from '../world/season'
import { henSeason, hiveSeason, hiveSounds } from './animalSeasons'

test('the bees cluster through winter and forage the rest of the year', () => {
  expect(SEASONS.map(hiveSeason)).toEqual(['foraging', 'foraging', 'foraging', 'clustered'])
})

test('the hens moult in autumn and are fully feathered the rest of the year', () => {
  expect(SEASONS.map(henSeason)).toEqual(['feathered', 'feathered', 'moulting', 'feathered'])
})

const listen = (state: 'foraging' | 'clustered', hero: { x: number; z: number }, seconds: number) => {
  const hear = hiveSounds(state, () => 0.5)
  const heard = []
  for (let t = 0; t < seconds; t += 0.05) {
    const sound = hear(0.05, hero, [{ x: 0, z: 0 }, { x: 20, z: 0 }])
    if (sound) heard.push(sound)
  }
  return heard
}

test('a foraging hive buzzes and a clustered one hums lower and less often', () => {
  const buzz = listen('foraging', { x: 1, z: 0 }, 30)
  const hum = listen('clustered', { x: 1, z: 0 }, 30)

  expect(new Set(buzz.map(([name]) => name))).toEqual(new Set(['hive']))
  expect(new Set(hum.map(([name]) => name))).toEqual(new Set(['cluster']))
  expect(hum.length).toBeLessThan(buzz.length)
})

test('the nearest hive is heard, fading with distance and panned to its side', () => {
  const [[, close]] = listen('foraging', { x: 2, z: 0 }, 5)
  const [[, far]] = listen('foraging', { x: 6, z: 0 }, 5)

  expect(close.gain).toBeGreaterThan(far.gain ?? 0)
  expect(far.pan).toBeLessThan(0)
  expect(listen('foraging', { x: 10, z: 30 }, 30)).toEqual([])
})

test.each(['hive', 'cluster', 'cluck'] as const)('the %s sound plays through the engine', (name) => {
  const { ctx, started } = fakeAudioContext()
  voice(name, { ctx, at: 0, dry: ctx.destination, wet: ctx.destination }, { gain: 0.5, foot: 1 })
  expect(started.length).toBeGreaterThan(0)
})

test('a stirred hive is heard louder and more often, and back as it was once the stir is over', () => {
  const count = (swell: number) => {
    const hear = hiveSounds('foraging', () => 0.5)
    const heard = []
    for (let t = 0; t < 12; t += 0.05) {
      const sound = hear(0.05, { x: 6, z: 0 }, [{ x: 0, z: 0 }], swell)
      if (sound) heard.push(sound)
    }
    return heard
  }
  const calm = count(0)
  const stirred = count(1)

  expect(stirred.length).toBeGreaterThan(calm.length * 2)
  expect(stirred.every(([, { gain }]) => gain === 1)).toBe(true)
  expect(calm.every(([, { gain }]) => (gain ?? 0) < 0.2)).toBe(true)
})
