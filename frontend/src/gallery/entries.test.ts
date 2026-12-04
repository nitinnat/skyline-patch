import { expect, test } from 'vitest'
import { FORMS, MODEL_IDS } from '../world/types'
import { galleryEntries } from './entries'

test('lists the hero, the pots, every bespoke model and every form once', () => {
  const ids = galleryEntries().map(({ id }) => id)
  expect(ids.slice(0, 2)).toEqual(['hero', 'pots'])
  expect(new Set(ids).size).toBe(ids.length)
  for (const model of MODEL_IDS) expect(ids).toContain(model)
  for (const form of FORMS) expect(ids).toContain(`form-${form}`)
  expect(ids).toHaveLength(2 + MODEL_IDS.length + FORMS.length)
})

test('a bespoke entry draws its own model, a form entry has none', () => {
  const [tomato, fern] = galleryEntries(['tomato', 'form-fern'])
  expect(tomato.kind === 'plant' && tomato.plant.model).toBe('tomato')
  expect(fern.kind === 'plant' && fern.plant).toMatchObject({ model: null, form: 'fern' })
})

test('can be narrowed to a few entries', () => {
  expect(galleryEntries(['tulsi', 'hero']).map(({ id }) => id)).toEqual(['hero', 'tulsi'])
})
