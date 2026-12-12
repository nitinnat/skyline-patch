import * as THREE from 'three'
import { describe, expect, test } from 'vitest'
import type { Stage } from '../../api/types'
import { disposeOwned, outlineOf } from '../../farm/farmModels'
import { freedUnder } from '../../test/resources'
import { FORMS, MODEL_IDS } from '../types'
import { buildPlant } from '.'
import { KEPT_LOOKS } from './kit'
import { FORM_DEFAULTS, MODEL_DEFAULTS } from './looks'
import { blendHex, countFor, fruitColor, grows, plantSize, ripeness } from './stage'

const STAGES: Stage[] = ['seedling', 'growing', 'blooming', 'dormant']

const meshesOf = (object: THREE.Object3D) => {
  const out: THREE.Mesh[] = []
  object.traverse((o) => {
    if (o instanceof THREE.Mesh) out.push(o)
  })
  return out
}
const vertices = (object: THREE.Object3D) => meshesOf(object).reduce((n, m) => n + m.geometry.attributes.position.count, 0)

describe('buildPlant', () => {
  test.each(MODEL_IDS)('the %s model draws in every stage', (model) => {
    const { form, look } = MODEL_DEFAULTS[model]
    for (const stage of STAGES) expect(vertices(buildPlant({ model, form, look }, stage))).toBeGreaterThan(50)
  })

  test.each(FORMS)('the %s form draws in every stage', (form) => {
    for (const stage of STAGES) expect(vertices(buildPlant({ model: null, form, look: FORM_DEFAULTS[form].look }, stage))).toBeGreaterThan(50)
  })

  test('a plant is a handful of merged meshes, not one mesh per leaf', () => {
    const { form, look } = MODEL_DEFAULTS.tomato
    expect(meshesOf(buildPlant({ model: 'tomato', form, look }, 'blooming')).length).toBeLessThanOrEqual(4)
  })

  test('the same plant twice shares its geometry', () => {
    const { form, look } = MODEL_DEFAULTS.basil
    const [a, b] = [buildPlant({ model: 'basil', form, look }, 'growing'), buildPlant({ model: 'basil', form, look }, 'growing')]
    expect(meshesOf(a)[0].geometry).toBe(meshesOf(b)[0].geometry)
  })

  test('an unknown model falls back to its form, and an unknown form to a bushy herb', () => {
    const look = FORM_DEFAULTS.fern.look
    const fern = buildPlant({ model: null, form: 'fern', look }, 'growing')
    expect(meshesOf(buildPlant({ model: 'no-such-model', form: 'fern', look }, 'growing'))[0].geometry).toBe(meshesOf(fern)[0].geometry)
    expect(vertices(buildPlant({ model: null, form: 'no-such-form', look: null }, 'growing'))).toBeGreaterThan(50)
  })

  test('past KEPT_LOOKS looks no plant draws, the parts used longest ago are freed with their outline, never those a plant draws', () => {
    const { form, look } = MODEL_DEFAULTS.basil
    const basil = (k: number) => buildPlant({ model: 'basil', form, look: { ...look, height_in: look.height_in + k / 64 } }, 'growing')
    const drawn = basil(0)
    const kept = freedUnder(drawn)
    const first = basil(1)
    const shadow = outlineOf(meshesOf(first)[0].geometry)
    const freed = freedUnder(first.add(new THREE.Mesh(shadow, meshesOf(first)[0].material)))
    disposeOwned(first)

    for (let k = 2; k <= KEPT_LOOKS; k++) disposeOwned(basil(k))
    expect(freed.size).toBe(0)
    disposeOwned(basil(KEPT_LOOKS + 1))

    expect(freed).toEqual(new Set([...meshesOf(first).map(({ geometry }) => geometry), shadow]))
    expect(kept.size).toBe(0)
    expect(meshesOf(basil(0))[0].geometry).toBe(meshesOf(drawn)[0].geometry)
  })

  test('fruiting stage adds fruit to a tomato', () => {
    const { form, look } = MODEL_DEFAULTS.tomato
    const glossy = (stage: Stage) => meshesOf(buildPlant({ model: 'tomato', form, look }, stage)).some((m) => m.material instanceof THREE.MeshStandardMaterial && m.material.roughness < 0.4)
    expect(glossy('blooming')).toBe(true)
    expect(glossy('growing')).toBe(false)
  })
})

describe('stage rules', () => {
  const look = MODEL_DEFAULTS.tomato.look

  test('a seedling is a small sprout whatever the plant', () => {
    expect(plantSize(look, 'seedling')).toEqual(plantSize(MODEL_DEFAULTS.areca_palm.look, 'seedling'))
  })

  test('growing and dormant plants are smaller than flowering ones, taller plants are taller', () => {
    expect(plantSize(look, 'growing').height).toBeLessThan(plantSize(look, 'blooming').height)
    expect(plantSize(look, 'dormant').height).toBeLessThan(plantSize(look, 'growing').height)
    expect(plantSize(MODEL_DEFAULTS.areca_palm.look, 'blooming').height).toBeGreaterThan(plantSize(look, 'blooming').height)
  })

  test('fruit ripens from the first to the last', () => {
    const ripe = ripeness(4)
    expect(ripe[0]).toBe(1)
    expect(ripe[3]).toBe(0)
    expect([...ripe].sort((a, b) => b - a)).toEqual(ripe)
    expect(ripeness(1)).toEqual([1])
  })

  test('fruit colour goes from the unripe to the ripe colour', () => {
    expect(fruitColor(look, 0)).toBe(look.fruit_unripe_color)
    expect(fruitColor(look, 1)).toBe(look.fruit_color)
    expect(fruitColor(look, 0.55)).toBe(blendHex(look.fruit_unripe_color ?? '', look.fruit_color ?? '', 0.5))
  })

  test('blendHex mixes channel by channel', () => {
    expect(blendHex('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(blendHex('#ff0000', '#0000ff', 1)).toBe('#0000ff')
  })

  test('denser looks and leafier stages get more leaves, never none', () => {
    expect(countFor(10, 1, 1)).toBeGreaterThan(countFor(10, 0, 1))
    expect(countFor(10, 0.7, 1)).toBeGreaterThan(countFor(10, 0.7, 0.55))
    expect(countFor(1, 0, 0.1)).toBe(1)
  })
})

describe('grows', () => {
  test.each([
    ['seedling', 'growing', true],
    ['growing', 'blooming', true],
    ['seedling', 'blooming', true],
    ['dormant', 'growing', true],
    ['dormant', 'seedling', true],
    ['blooming', 'growing', false],
    ['growing', 'seedling', false],
    ['blooming', 'dormant', false],
    ['growing', 'growing', false],
  ] satisfies [Stage, Stage, boolean][])('%s to %s grew: %s', (before, after, grew) => {
    expect(grows(before, after)).toBe(grew)
  })
})
