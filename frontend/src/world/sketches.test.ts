import { expect, test } from 'vitest'
import { createHabit } from './behaviour'
import { ACTS, creature, type Mode } from './flock'
import { DIETS } from './hosts'
import { rng } from './plants/kit'
import { TIMED_ACTS } from './actConditions'
import { actOf, type SketchAct, SKETCHES, sketchesOf } from './sketches'
import { type Visitor, VISITORS } from './visitors'

// What the farm can show each visitor doing, by its body and the rules that only let some of them do some things.
function shown({ key, body, lure, haunts = [] }: Visitor): SketchAct[] {
  if (body === 'bird') {
    const bath = lure === 'bath' || haunts.some((haunt) => haunt.lure === 'bath')
    return ['perched', 'ground', 'preen', 'stretch', 'dust', 'sing', 'cache', ...(bath ? (['bathe'] as const) : [])]
  }
  if (body === 'butterfly') return ['settled', 'bask', 'flick', ...(DIETS[key] ? (['laying'] as const) : [])]
  if (body === 'moth') return ['hover', ...(DIETS[key] ? (['laying'] as const) : [])]
  if (body === 'bee') return ['hover', 'dip', 'rest']
  if (body === 'mammal')
    return [
      'ground',
      'sitUp',
      'groom',
      ...(['gray_squirrel', 'eastern_chipmunk'].includes(key) ? (['dig'] as const) : []),
      ...(key === 'eastern_cottontail' ? (['binky'] as const) : []),
    ]
  return ['ground', 'croak', 'snap']
}

test('every sketchable act names its source and is something the farm shows that visitor doing', () => {
  for (const [key, entries] of Object.entries(SKETCHES)) {
    const visitor = VISITORS.find((one) => one.key === key)
    expect(visitor, key).toBeDefined()
    if (!visitor) continue
    expect(new Set(entries.map(({ act }) => act)).size).toBe(entries.length)
    for (const { act, caption, source } of entries) {
      expect(shown(visitor), `${key} ${act}`).toContain(act)
      expect(new URL(source).protocol).toBe('https:')
      expect(caption).toMatch(/^[A-Z][^.]*\.$/)
    }
  }
  expect(Object.keys(SKETCHES).length).toBeGreaterThanOrEqual(30)
})

test('a visitor is sketchable doing a habit worth drawing, or how it holds still, never on the move', () => {
  const bird = creature('bird', 0, 0.5)
  const at = (mode: Mode, act: (typeof ACTS)['bird'][number]['name']) => {
    bird.mode = mode
    bird.habit = createHabit(ACTS.bird, rng(1))
    bird.habit.start(act)
    return actOf(bird)
  }

  expect(at('ground', 'still')).toBe('ground')
  expect(at('perched', 'preen')).toBe('preen')
  expect(at('flying', 'preen')).toBeNull()
  expect(at('leaving', 'still')).toBeNull()
})

test('the acts that keep a real hour or weather are sketchable by their visitors, with their own source and when to look', () => {
  for (const { act, visitors, source, hint } of TIMED_ACTS)
    for (const key of visitors) expect(sketchesOf(key).filter((entry) => entry.act === act)).toEqual([expect.objectContaining({ source, hint })])
  expect(sketchesOf('american_robin').map(({ act }) => act)).toEqual(['perched', 'ground', 'sing'])
})
