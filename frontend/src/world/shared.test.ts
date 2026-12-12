import * as THREE from 'three'
import { expect, test } from 'vitest'
import { Bounded, hold, letGo } from './shared'

function cache(bound: number) {
  const freed: string[] = []
  const bounded = new Bounded<{ name: string }>(bound, ({ name }) => freed.push(name))
  const get = (name: string) => bounded.get(name, () => ({ name }))
  return { bounded, freed, get }
}

function drawn(value: object) {
  const holder = new THREE.Object3D()
  hold(holder, value)
  return holder
}

test('past its bound, the least recently used entry is freed first', () => {
  const { bounded, freed, get } = cache(3)
  for (const name of ['a', 'b', 'c']) get(name)
  get('a')

  get('d')
  get('e')

  expect(freed).toEqual(['b', 'c'])
  expect(bounded.size).toBe(3)
})

test('an entry that is drawn is never freed, however many are drawn', () => {
  const { bounded, freed, get } = cache(2)
  const held = drawn(get('a'))
  const also = drawn(get('a'))

  for (const name of ['b', 'c', 'd', 'e']) drawn(get(name))
  letGo(held)
  drawn(get('f'))

  expect(freed).toEqual([])
  expect(bounded.size).toBe(6)

  letGo(also)
  get('g')
  get('h')

  expect(freed).toEqual(['a'])
})

test('letting go of a drawing twice releases it once', () => {
  const { freed, get } = cache(1)
  const first = drawn(get('a'))
  drawn(get('a'))

  letGo(first)
  letGo(first)
  get('b')

  expect(freed).toEqual([])
})

test('letting go of a group lets go of everything it holds, and an entry let go of counts as just used', () => {
  const { freed, get } = cache(3)
  const group = new THREE.Group().add(drawn(get('a')), drawn(get('b')))
  get('c')

  letGo(group)
  get('d')

  expect(freed).toEqual(['c'])
})

test('an entry is made again once it has been freed', () => {
  const { freed, get } = cache(1)
  const first = get('a')
  get('b')

  expect(freed).toEqual(['a'])
  expect(get('a')).not.toBe(first)
})
