import * as THREE from 'three'
import { describe, expect, test } from 'vitest'
import { only, SEASONS, type SeasonNow } from '../season'
import type { PlantLook } from '../types'
import { buildPlant } from '.'
import { MODEL_DEFAULTS } from './looks'
import { deciduous, type Foliage, foliageFor } from './seasonal'

const at = (season: SeasonNow['season'], progress = 0.5): SeasonNow => ({ season, progress, mix: only(season) })

const CHERRY: PlantLook = {
  leaf: 'oval',
  leaf_color: '#3f6a2a',
  leaf_size: 1.4,
  height_in: 72,
  spread_in: 48,
  density: 0.75,
  flower_shape: 'cup',
  flower_color: '#f6f2f2',
  fruit_shape: 'round',
  fruit_color: '#9a1f2e',
  fruit_unripe_color: '#d8c060',
  fruit_size: 0.4,
}
const cherry = { model: null, form: 'small_tree', look: CHERRY }

const meshesOf = (object: THREE.Object3D) => {
  const out: THREE.Mesh[] = []
  object.traverse((o) => {
    if (o instanceof THREE.Mesh) out.push(o)
  })
  return out
}
const finishes = (object: THREE.Object3D) =>
  meshesOf(object).flatMap((m) => (m.material instanceof THREE.MeshStandardMaterial ? [m.material.userData.finish] : []))
const vertices = (object: THREE.Object3D) => meshesOf(object).reduce((n, m) => n + m.geometry.attributes.position.count, 0)

describe('which species follow the season', () => {
  test('the cherry and other temperate trees, shrubs and vines are deciduous', () => {
    for (const key of ['sweet-cherry', 'apple', 'peach', 'japanese-maple', 'grapes', 'wisteria', 'hydrangea']) expect(deciduous(key)).toBe(true)
  })

  test('citrus, evergreens, the annual vegetables and unknown plants are not', () => {
    for (const key of ['lemon', 'banana-pepper', 'capsicum', 'okra', 'brinjal', 'basil', 'monstera', 'jasmine']) expect(deciduous(key)).toBe(false)
    expect(deciduous(null)).toBe(false)
  })
})

describe('foliageFor', () => {
  const tree = { id: 8, catalogue_key: 'sweet-cherry' }
  const lemon = { id: 9, catalogue_key: 'lemon' }

  test('a deciduous plant blossoms, leafs out, colours and goes bare through the year', () => {
    expect(foliageFor(tree, at('spring', 0.2))).toBe('blossom')
    expect(foliageFor(tree, at('spring', 0.8))).toBe('leaf')
    expect(foliageFor(tree, at('summer'))).toBe('leaf')
    expect(foliageFor(tree, at('autumn'))).toBe('autumn')
    expect(foliageFor(tree, at('winter'))).toBe('bare')
  })

  test('an evergreen keeps its leaves and only dulls in winter', () => {
    expect(SEASONS.map((season) => foliageFor(lemon, at(season)))).toEqual(['leaf', 'leaf', 'leaf', 'chilled'])
  })

  test('in a blend week plants split between the two seasons, each the same after a reload', () => {
    const blend: SeasonNow = { season: 'autumn', progress: 0.98, mix: { spring: 0, summer: 0, autumn: 0.5, winter: 0.5 } }
    const trees = () => Array.from({ length: 40 }, (_, id) => foliageFor({ id, catalogue_key: 'sweet-cherry' }, blend))
    expect(new Set(trees())).toEqual(new Set(['autumn', 'bare']))
    expect(trees()).toEqual(trees())
  })
})

describe('a plant in its season', () => {
  test('the bare cherry keeps its branches but loses its leaves', () => {
    const [leafy, bare] = [buildPlant(cherry, 'growing', 'leaf'), buildPlant(cherry, 'growing', 'bare')]
    expect(vertices(bare)).toBeGreaterThan(500)
    expect(vertices(bare)).toBeLessThan(vertices(leafy) / 2)
  })

  test('the blooming cherry trades its fruit for blossom in spring and has neither in winter', () => {
    const glossy = (foliage: Foliage) =>
      meshesOf(buildPlant(cherry, 'blooming', foliage)).some((m) => m.material instanceof THREE.MeshStandardMaterial && m.material.roughness < 0.4)
    expect(glossy('leaf')).toBe(true)
    expect(glossy('blossom')).toBe(false)
    expect(finishes(buildPlant(cherry, 'growing', 'blossom'))).toContain('petal')
    expect(finishes(buildPlant(cherry, 'blooming', 'bare'))).not.toContain('petal')
  })

  test('a seedling looks the same in every season', () => {
    const geometry = (foliage: Foliage) => meshesOf(buildPlant(cherry, 'seedling', foliage))[0].geometry
    expect(geometry('bare')).toBe(geometry('leaf'))
  })

  test('a chilled evergreen keeps the same leaves, a little duller', () => {
    const { form, look } = MODEL_DEFAULTS.lemon
    const [summer, winter] = (['leaf', 'chilled'] as const).map((foliage) => buildPlant({ model: 'lemon', form, look }, 'growing', foliage))
    expect(vertices(winter)).toBe(vertices(summer))
    const saturation = (object: THREE.Object3D) => {
      const hsl = { h: 0, s: 0, l: 0 }
      const values = meshesOf(object)
        .filter((m) => m.material instanceof THREE.MeshStandardMaterial && m.material.userData.finish === 'gloss')
        .flatMap(({ geometry }) => Array.from({ length: geometry.attributes.color.count }, (_, i) => new THREE.Color().fromBufferAttribute(geometry.attributes.color, i).getHSL(hsl).s))
      return values.reduce((sum, value) => sum + value, 0) / values.length
    }
    expect(saturation(winter)).toBeLessThan(saturation(summer))
    expect(saturation(winter)).toBeGreaterThan(saturation(summer) * 0.6)
  })
})
