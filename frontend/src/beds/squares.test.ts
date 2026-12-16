import { expect, test } from 'vitest'
import type { FarmBed } from '../api/types'
import { planting } from '../test/beds'
import { blockIn, blockOf, coldAdvice, findCrops, IDLE, keyStep, type Plan, planStep, plantsIn, refusal, shiftAnchor, shrinkRefusal, spacingLabel } from './squares'

const bed: FarmBed = {
  decoration_id: 1, pot_id: 2, area_id: 3, name: 'Vegetable bed', sun: 'S', w: 4, h: 4, max_w: 4, max_h: 4,
  plantings: [planting(10, 'lettuce', 1, 1)],
  trial: null,
}

const run = (...events: Parameters<typeof planStep>[2][]) => events.reduce<Plan>((plan, event) => planStep(bed, plan, event), IDLE)

test('a drag across free squares chooses the block between its ends, whichever way it went', () => {
  const plan = run({ type: 'press', square: { x: 3, y: 3 } }, { type: 'move', square: { x: 2, y: 2 } }, { type: 'release' })

  expect(plan).toEqual({ kind: 'chosen', block: { x: 2, y: 2, w: 2, h: 2 } })
})

test('a tap on a free square chooses that one square', () => {
  expect(run({ type: 'press', square: { x: 0, y: 3 } }, { type: 'release' })).toEqual({
    kind: 'chosen',
    block: { x: 0, y: 3, w: 1, h: 1 },
  })
})

test('a tap on a planted square looks at its planting', () => {
  expect(run({ type: 'press', square: { x: 1, y: 1 } })).toEqual({ kind: 'viewing', plantId: 10 })
})

test('moving without a drag, or letting go when nothing is held, changes nothing', () => {
  expect(run({ type: 'move', square: { x: 2, y: 2 } }, { type: 'release' })).toBe(IDLE)
})

test('a square chosen from the keyboard grows to the block one plant of the crop needs', () => {
  const plan = run({ type: 'pick', square: { x: 2, y: 2 } })

  expect(plan).toEqual({ kind: 'chosen', block: { x: 2, y: 2, w: 1, h: 1 }, keyed: true })
  expect(blockIn(bed, plan, 1)).toEqual({ x: 2, y: 2, w: 1, h: 1 })
  expect(blockIn(bed, plan, 2)).toEqual({ x: 2, y: 2, w: 2, h: 2 })
})

test('a key on a square of the block already chosen keeps the block, and one outside it starts again there', () => {
  const dragged = run({ type: 'press', square: { x: 2, y: 2 } }, { type: 'move', square: { x: 3, y: 3 } }, { type: 'release' })

  expect(planStep(bed, dragged, { type: 'pick', square: { x: 3, y: 2 } })).toBe(dragged)
  expect(planStep(bed, dragged, { type: 'pick', square: { x: 0, y: 3 } })).toEqual({
    kind: 'chosen',
    block: { x: 0, y: 3, w: 1, h: 1 },
    keyed: true,
  })
})

test('keys move through the squares as through a grid, stopping at the edges', () => {
  const step = (key: string, x = 1, y = 2) => keyStep({ w: 4, h: 8 }, { x, y }, key)

  expect([step('ArrowRight'), step('ArrowLeft'), step('ArrowDown'), step('ArrowUp')]).toEqual([
    { x: 2, y: 2 },
    { x: 0, y: 2 },
    { x: 1, y: 3 },
    { x: 1, y: 1 },
  ])
  expect([step('ArrowLeft', 0, 0), step('ArrowUp', 0, 0), step('ArrowRight', 3, 7), step('ArrowDown', 3, 7)]).toEqual([
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 3, y: 7 },
    { x: 3, y: 7 },
  ])
  expect([step('Home'), step('End'), step('PageUp'), step('PageDown')]).toEqual([
    { x: 0, y: 2 },
    { x: 3, y: 2 },
    { x: 1, y: 0 },
    { x: 1, y: 7 },
  ])
  expect([step('Control+Home'), step('Control+End')]).toEqual([
    { x: 0, y: 0 },
    { x: 3, y: 7 },
  ])
  expect([step('Control+ArrowDown'), step('Enter'), step('w')]).toEqual([null, null, null])
})

test('the grown block slides back from the bed edge, and stays one square where no free block holds it', () => {
  const grown = (x: number, y: number, span: number) => blockIn(bed, run({ type: 'pick', square: { x, y } }), span)

  expect(grown(3, 3, 2)).toEqual({ x: 2, y: 2, w: 2, h: 2 })
  expect(grown(0, 2, 2)).toEqual({ x: 0, y: 2, w: 2, h: 2 })
  expect(grown(0, 0, 2)).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  expect(grown(3, 0, 3)).toEqual({ x: 3, y: 0, w: 1, h: 1 })
})

test('a dragged block is never grown, and a key on a planted square looks at its planting', () => {
  const pressed = run({ type: 'press', square: { x: 2, y: 2 } })

  expect(blockIn(bed, planStep(bed, pressed, { type: 'release' }), 2)).toEqual({ x: 2, y: 2, w: 1, h: 1 })
  expect(blockIn(bed, planStep(bed, pressed, { type: 'move', square: { x: 3, y: 2 } }), 2)).toEqual({ x: 2, y: 2, w: 2, h: 1 })
  expect(run({ type: 'pick', square: { x: 1, y: 1 } })).toEqual({ kind: 'viewing', plantId: 10 })
  expect(blockIn(bed, IDLE, 2)).toBeNull()
})

test('a block over a planted square, or the wrong size for a sprawling crop, is refused with the reason', () => {
  expect(refusal(bed, blockOf({ x: 0, y: 0 }, { x: 1, y: 1 }), undefined)).toBe('Some of those squares are already planted.')
  expect(refusal(bed, { x: 0, y: 2, w: 2, h: 2 }, { name: 'Zucchini', span: 3 })).toBe('Each Zucchini needs a block of 3 x 3 squares.')
  expect(refusal(bed, { x: 2, y: 2, w: 2, h: 2 }, { name: 'Radish', span: 1 })).toBeNull()
})

test('the plants a block holds follow square-foot spacing', () => {
  expect(plantsIn({ per_square: 16, span: 1 }, { x: 0, y: 0, w: 2, h: 1 })).toBe(32)
  expect(plantsIn({ per_square: 1, span: 3 }, { x: 0, y: 0, w: 3, h: 3 })).toBe(1)
  expect([spacingLabel({ per_square: 4, span: 1 }), spacingLabel({ per_square: 1, span: 3 })]).toEqual(['4 to a square', '1 to a 3 x 3 block'])
})

test('a bed shrinks freely over empty squares, and is refused, naming the crop, where a planting would be cut off', () => {
  const planted = { ...bed, plantings: [planting(10, 'lettuce', 1, 1), planting(11, 'radish', 3, 0, 1, 2), planting(12, 'radish', 0, 3)] }
  const nameOf = (id: number) => (id === 10 ? 'Lettuce' : 'Radish')

  expect(shrinkRefusal(bed, 2, 2, nameOf)).toBeNull()
  expect(shrinkRefusal(planted, 4, 3, nameOf)).toBe('The Radish grows in the squares this would cut off. Clear it first.')
  expect(shrinkRefusal(planted, 1, 4, nameOf)).toBe('The Lettuce and Radish grow in the squares this would cut off. Clear them first.')
})

test('finding a crop matches the start of a word, best match first, and never the middle of one', () => {
  const crops = ['Spearmint', 'Yellow pear tomato', 'Garden pea', 'Chickpea', 'Peanut', 'Cherry tomato', 'Tomatillo', 'Tomato', 'Zucchini', 'Chilli']
  const names = (query: string) => findCrops(crops.map((name) => ({ name })), query).map(({ name }) => name)

  expect(names('pea')).toEqual(['Peanut', 'Garden pea', 'Yellow pear tomato'])
  expect(names('tom')).toEqual(['Tomato', 'Tomatillo', 'Cherry tomato', 'Yellow pear tomato'])
  expect(names('tomato')).toEqual(['Tomato', 'Cherry tomato', 'Yellow pear tomato'])
  expect(names('chi')).toEqual(['Chilli', 'Chickpea'])
  expect(names('cherry tom')).toEqual(['Cherry tomato'])
})

test('a Shift step drags from the far corner of the chosen block, or from a free square, and never from a planting', () => {
  const block = { x: 2, y: 2, w: 2, h: 2 }

  expect(shiftAnchor(bed, block, { x: 2, y: 2 }, { x: 1, y: 2 }, 1)).toEqual({ x: 3, y: 3 })
  expect(shiftAnchor(bed, block, { x: 3, y: 2 }, { x: 3, y: 1 }, 1)).toEqual({ x: 2, y: 3 })
  expect(shiftAnchor(bed, null, { x: 0, y: 0 }, { x: 1, y: 0 }, 1)).toEqual({ x: 0, y: 0 })
  expect(shiftAnchor(bed, null, { x: 1, y: 1 }, { x: 2, y: 1 }, 1)).toBeNull()
})

test('a Shift step never cuts a block below the size its crop needs, but may grow one that is short of it', () => {
  const grown = { x: 0, y: 0, w: 3, h: 3 }
  const short = { x: 2, y: 0, w: 2, h: 2 }

  expect(shiftAnchor(bed, grown, { x: 0, y: 0 }, { x: 1, y: 0 }, 3)).toBeNull()
  expect(shiftAnchor(bed, grown, { x: 2, y: 2 }, { x: 2, y: 3 }, 3)).toEqual({ x: 0, y: 0 })
  expect(shiftAnchor(bed, short, { x: 2, y: 1 }, { x: 2, y: 2 }, 3)).toEqual({ x: 3, y: 0 })
  expect(shiftAnchor(bed, short, { x: 2, y: 1 }, { x: 2, y: 0 }, 3)).toBeNull()
})

const tomato = { name: 'Tomato', min_temp_f: 50 }
const cold = { key: 'tomato', day: '2026-01-18', temp_min_f: 39.2 }
const out = { sheltered: false, greenhouse: false }

test('a crop the coldest night ahead goes below the limit of is told which night, how cold and how far below', () => {
  expect(coldAdvice(tomato, cold, '2026-01-15', out)).toBe(
    "Sunday may dip to about 39°F, 11°F below Tomato's 50°F limit. Frost cover may help.",
  )
})

test('tonight and tomorrow are named as such, as the Shelter quest reads them', () => {
  expect(coldAdvice(tomato, { ...cold, day: '2026-01-15', temp_min_f: 44 }, '2026-01-15', out)).toBe(
    "Tonight may dip to about 44°F, 6°F below Tomato's 50°F limit. Frost cover may help.",
  )
  expect(coldAdvice(tomato, { ...cold, day: '2026-01-16' }, '2026-01-15', out)).toMatch(/^Tomorrow may dip/)
})

test('the gap is taken from the rounded low, so the two figures always add up to the limit', () => {
  expect(coldAdvice(tomato, { ...cold, temp_min_f: 39.5 }, '2026-01-15', out)).toMatch(/about 40°F, 10°F below Tomato's 50°F limit/)
  expect(coldAdvice(tomato, { ...cold, temp_min_f: 49.5 }, '2026-01-15', out)).toMatch(/about 50°F, just below Tomato's 50°F limit/)
})

test('a greenhouse tray is offered only once the greenhouse is built, and a bed under its cover is told the cover is on', () => {
  expect(coldAdvice(tomato, cold, '2026-01-15', { sheltered: false, greenhouse: true })).toMatch(
    /limit\. Frost cover may help, or start it in a greenhouse tray\.$/,
  )
  expect(coldAdvice(tomato, cold, '2026-01-15', { sheltered: true, greenhouse: true })).toMatch(
    /limit\. The bed's frost cover is on, and may help\.$/,
  )
})

test('a crop the outlook does not name, from a missing forecast or nights above its limit, gets no advice', () => {
  expect(coldAdvice(tomato, undefined, '2026-01-15', out)).toBeNull()
})
