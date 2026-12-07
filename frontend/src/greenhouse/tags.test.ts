import { expect, test } from 'vitest'
import { tagText } from './tags'

const upTo = (length: number) => (text: string) => text.length <= length

test('a tag names everything sown in the tray, once each, when it fits', () => {
  expect(tagText(['Tomato', 'Basil', 'Tomato'], upTo(40))).toBe('Tomato, Basil')
  expect(tagText(['Coriander'], upTo(4))).toBe('Coriander')
})

test('a crowded tag names what fits and counts the rest', () => {
  expect(tagText(['Tomato', 'Basil', 'Lettuce', 'Chilli'], upTo(25))).toBe('Tomato, Basil, Lettuce +1')
  expect(tagText(['Cherry tomato', 'Spearmint', 'Lettuce'], upTo(10))).toBe('Cherry tomato +2')
})
