import { expect, test } from 'vitest'
import { type Beat, type BeatAction, beatReducer, holding, type Spot } from './beat'

const button = { x: 300, y: 700 }
const pot = { x: 120, y: 340 }
const run = (actions: BeatAction[], from: Beat[] = []) => actions.reduce(beatReducer, from)
const paid = (id: number, pot: number | number[], from: Spot | null = button): BeatAction => ({
  type: 'paid',
  id,
  pots: typeof pot === 'number' ? [pot] : pot,
  from,
})

test('paid coins wait for the visit, then fly from the pot it watered', () => {
  const waiting = run([paid(1, 7)])

  expect(waiting).toEqual([{ id: 1, pots: [7], phase: 'waiting', from: button }])
  expect(holding(waiting)).toBe(true)
  expect(run([{ type: 'landed', potId: 7, at: pot }], waiting)).toEqual([{ id: 1, phase: 'flying', from: pot }])
})

test('a pot off screen sends its coins from the answer that paid them', () => {
  expect(run([paid(1, 7), { type: 'landed', potId: 7, at: null }])).toEqual([
    { id: 1, phase: 'flying', from: button },
  ])
})

test('a landing for another pot leaves the coins waiting', () => {
  expect(run([paid(1, 7), { type: 'landed', potId: 8, at: pot }])).toEqual(run([paid(1, 7)]))
})

test('two answers at one pot fly one landing at a time, oldest first', () => {
  const beats = run([paid(1, 7), paid(2, 7), { type: 'landed', potId: 7, at: pot }])

  expect(beats.map(({ phase }) => phase)).toEqual(['flying', 'waiting'])
})

test('the counter is held until the coins arrive, while the last ones are still settling', () => {
  const flying = run([paid(1, 7), { type: 'landed', potId: 7, at: pot }])
  const settling = run([{ type: 'arrived', id: 1 }], flying)

  expect(holding(flying)).toBe(true)
  expect(settling).toEqual([{ id: 1, phase: 'settling', from: pot }])
  expect(holding(settling)).toBe(false)
  expect(run([{ type: 'done', id: 1 }], settling)).toEqual([])
})

test('when the visits end, coins still waiting fly from their answers', () => {
  const beats = run([paid(1, 7), paid(2, 8), { type: 'landed', potId: 7, at: pot }, { type: 'released' }])

  expect(beats).toEqual([
    { id: 1, phase: 'flying', from: pot },
    { id: 2, phase: 'flying', from: button },
  ])
})

test('coins with nowhere to fly from go straight to the counter', () => {
  expect(run([paid(1, 7, null), { type: 'landed', potId: 7, at: null }])).toEqual([])
  expect(run([paid(1, 7, null), { type: 'released' }])).toEqual([])
})

test('one answer for several pots waits for each visit, then flies once from the last pot to land', () => {
  const last = { x: 40, y: 200 }
  const beats = run([paid(1, [7, 8, 9]), { type: 'landed', potId: 8, at: pot }, { type: 'landed', potId: 7, at: pot }])

  expect(beats).toEqual([{ id: 1, pots: [9], phase: 'waiting', from: button }])
  expect(run([{ type: 'landed', potId: 9, at: last }], beats)).toEqual([{ id: 1, phase: 'flying', from: last }])
})

test('the visits ending part way through a round send its coins from the answer', () => {
  expect(run([paid(1, [7, 8]), { type: 'landed', potId: 7, at: pot }, { type: 'released' }])).toEqual([
    { id: 1, phase: 'flying', from: button },
  ])
})

test('an undo drops the coins still waiting on its pots without a flight, and leaves coins already flying', () => {
  const flying = run([paid(1, 7), { type: 'landed', potId: 7, at: pot }])

  expect(run([paid(2, [8, 9]), { type: 'withdrawn', pots: [8, 9] }], flying)).toEqual(flying)
  expect(run([paid(2, [8, 9]), { type: 'withdrawn', pots: [8] }])).toEqual(run([paid(2, 9)]))
  expect(holding(run([paid(2, 8), { type: 'withdrawn', pots: [8] }]))).toBe(false)
})
