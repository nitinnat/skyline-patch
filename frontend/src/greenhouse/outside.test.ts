import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import { landscapePart, loadLandscapeModels } from '../farm/landscapeModels'
import { loadTreeModels, treeModels } from '../farm/treeModels'
import { serveLandscaping } from '../test/landscaping'
import { serveModels } from '../test/models'
import { serveTrees } from '../test/trees'
import type { Season } from '../world/season'
import { farmOutside } from './outside'

beforeEach(async () => {
  serveTrees()
  serveLandscaping()
  serveModels('models/trees/', 'models/landscaping/')
  await Promise.all([loadTreeModels(), loadLandscapeModels()])
})

const outside = (season: Season) => {
  const group = new THREE.Group()
  farmOutside(group, season)
  return group.children.filter((part) => part instanceof THREE.Mesh)
}
const named = (season: Season, prefix: string) => outside(season).filter(({ name }) => name.startsWith(prefix))

test('the farm through the glass stands the farm\'s own authored trees, bare broadleaves in winter and in leaf in summer', () => {
  const trees = (season: Season) => named(season, 'outside-broadleaf').concat(named(season, 'outside-conifer')).map(({ name }) => name)

  expect(trees('winter').filter((name) => name.startsWith('outside-broadleaf'))).not.toEqual([])
  expect(trees('winter').every((name) => name.endsWith('-bare') || name.endsWith('-evergreen'))).toBe(true)
  expect(trees('summer').filter((name) => name.endsWith('-bare'))).toEqual([])
  for (const tree of named('winter', 'outside-broadleaf'))
    expect(tree.geometry.attributes.position.count).toBe(treeModels()?.get(tree.name.replace('outside-', ''))?.attributes.position.count)
})

test('its hedge and shrubs are the landscaping\'s authored pieces, and nothing in it is built from code primitives', () => {
  const [hedge, box] = [landscapePart('hedge'), landscapePart('box')]
  const parts = outside('winter')

  expect(named('winter', 'outside-hedge').every(({ geometry }) => geometry.attributes.position.count === hedge.attributes.position.count)).toBe(true)
  expect(named('winter', 'outside-shrub').every(({ geometry }) => geometry.attributes.position.count === box.attributes.position.count)).toBe(true)
  expect(parts.map(({ geometry }) => geometry.type).filter((type) => /Icosahedron|Box|Sphere|Cylinder|Cone/.test(type))).toEqual([])
})

test('its grass wears the season and everything in it takes the farm\'s frost and snow', () => {
  const grass = (season: Season) => Array.from(named(season, 'outside-ground')[0].geometry.attributes.color.array.slice(0, 3))

  expect(grass('winter')).not.toEqual(grass('summer'))
  expect(outside('winter').every(({ material }) => [material].flat().every((paint) => paint.customProgramCacheKey().endsWith('-frost')))).toBe(true)
})
