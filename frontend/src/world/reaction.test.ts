import * as THREE from 'three'
import { afterEach, expect, test, vi } from 'vitest'
import type { CareAction } from '../api/types'
import { now, runMotion } from './motion'
import { finishMaterial } from './plants/kit'
import { playReaction, reactionFor } from './reaction'

afterEach(() => {
  runMotion(now() + 10)
  vi.restoreAllMocks()
})

const after = (seconds: number) => runMotion(now() + seconds)

const reduce = () =>
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) =>
    Object.assign(new EventTarget(), { matches: true, media: query, onchange: null, addListener() {}, removeListener() {} }),
  )

function potWithPlant() {
  const pot = new THREE.Group()
  pot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.25, 0.3), new THREE.MeshStandardMaterial()))
  const plant = new THREE.Group()
  plant.userData.plantId = 7
  plant.position.y = 0.3
  const leaves = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6).translate(0, 0.3, 0), finishMaterial('waxy'))
  const bud = new THREE.Mesh(new THREE.SphereGeometry(0.1), finishMaterial('petal', { sway: false }))
  plant.add(leaves, bud)
  pot.add(plant)
  return { pot, leaves, bud }
}

const glints = (root: THREE.Object3D) => root.children.flatMap((o) => o.children).filter((o) => o instanceof THREE.Points)

function resources(root: THREE.Object3D) {
  const found = new Set<THREE.BufferGeometry | THREE.Material>()
  root.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.Points) found.add(o.geometry).add(o.material)
  })
  return found
}

test.each<[CareAction, ReturnType<typeof reactionFor>]>([
  ['watered', { motion: 'bounce', sheen: true, glint: 'drops' }],
  ['soil_wet', { motion: 'nod' }],
  ['sheltered', { glint: 'pulse' }],
  ['unsheltered', { motion: 'stretch', glint: 'motes' }],
  ['looked_ok', { glint: 'sparkle' }],
  ['looked_off', {}],
])('%s care gets its own reaction', (care, reaction) => {
  expect(reactionFor(care, false)).toEqual(reaction)
})

test('with reduced motion every reaction is only the sheen', () => {
  for (const care of ['watered', 'soil_wet', 'sheltered', 'unsheltered', 'looked_ok'] as const)
    expect(reactionFor(care, true)).toEqual({ sheen: true })
  expect(reactionFor('looked_off', true)).toEqual({})
})

test.each<CareAction>(['watered', 'soil_wet', 'sheltered', 'unsheltered', 'looked_ok'])(
  'a finished %s reaction frees everything it made and leaves the plant as it was',
  (care) => {
    const { pot, leaves, bud } = potWithPlant()
    const before = resources(pot)
    playReaction(() => pot, care)
    after(0.3)
    const made = [...resources(pot)].filter((resource) => !before.has(resource))
    expect(made.length).toBeGreaterThan(0)
    const freed = new Set()
    for (const resource of made) resource.addEventListener('dispose', () => freed.add(resource))

    after(3)

    expect(resources(pot)).toEqual(before)
    expect(freed.size).toBe(made.length)
    expect(leaves.material).toBe(finishMaterial('waxy'))
    expect(bud.material).toBe(finishMaterial('petal', { sway: false }))
  },
)

test('a watered plant bounces up, sways harder and shines, then settles', () => {
  const { pot, leaves } = potWithPlant()
  playReaction(() => pot, 'watered')
  after(0.2)
  expect(leaves.material).not.toBe(finishMaterial('waxy'))
  expect(leaves.material.emissiveIntensity).toBeGreaterThan(0.04)
  expect(leaves.material.roughness).toBeLessThan(finishMaterial('waxy').roughness)
  expect(glints(pot)).toHaveLength(1)
})

test('a plant whose soil was still wet nods without any shine', () => {
  const { pot, leaves } = potWithPlant()
  playReaction(() => pot, 'soil_wet')
  after(0.2)
  expect(leaves.material).not.toBe(finishMaterial('waxy'))
  expect(leaves.material.emissiveIntensity).toBe(0)
  expect(glints(pot)).toHaveLength(0)
})

test('looking in and finding it fine shows one sparkle and leaves the plant materials alone', () => {
  const { pot, leaves } = potWithPlant()
  playReaction(() => pot, 'looked_ok')
  after(0.4)
  const [sparkle] = glints(pot)
  expect(sparkle.geometry.attributes.position.count).toBe(1)
  expect(leaves.material).toBe(finishMaterial('waxy'))
})

test('something off gets no reaction', () => {
  const { pot } = potWithPlant()
  const before = resources(pot)
  playReaction(() => pot, 'looked_off')
  after(0.3)
  expect(resources(pot)).toEqual(before)
})

test('with reduced motion only the sheen plays, with no glints', () => {
  reduce()
  const { pot, leaves } = potWithPlant()
  playReaction(() => pot, 'watered')
  after(0.2)
  expect(leaves.material.emissiveIntensity).toBeGreaterThan(0.04)
  expect(glints(pot)).toHaveLength(0)
})

test('the reaction moves to a pot model rebuilt while it plays and still cleans up', () => {
  const first = potWithPlant()
  let current = first.pot
  playReaction(() => current, 'unsheltered')
  after(0.2)
  const rebuilt = potWithPlant()
  const before = resources(rebuilt.pot)
  current = rebuilt.pot
  after(0.4)
  expect(glints(rebuilt.pot)).toHaveLength(1)
  expect(glints(first.pot)).toHaveLength(0)
  after(3)
  expect(resources(rebuilt.pot)).toEqual(before)
})
