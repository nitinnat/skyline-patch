import { expect, test } from 'vitest'
import { DIETS, genusOf, hostsOf } from './hosts'
import { VISITORS } from './visitors'

test('a genus is read from a scientific name with its authors, varieties and cultivars, never from a common name', () => {
  expect(genusOf('Brassica oleracea var. sabellica')).toBe('Brassica')
  expect(genusOf("Brassica oleracea 'Lacinato'")).toBe('Brassica')
  expect(genusOf('Asclepias tuberosa L.')).toBe('Asclepias')
  expect(genusOf('  Acer rubrum ')).toBe('Acer')
  expect(genusOf('Acer')).toBe('Acer')
  expect(genusOf('× Chitalpa tashkentensis')).toBe('Chitalpa')
  expect(genusOf('kale')).toBeNull()
  expect(genusOf('BRASSICA')).toBeNull()
  expect(genusOf('')).toBeNull()
})

test('every butterfly and the sourced moths have their caterpillars’ hosts, each pairing with a source', () => {
  const butterflies = VISITORS.filter(({ body }) => body === 'butterfly').map(({ key }) => key)
  expect(butterflies.every((key) => DIETS[key])).toBe(true)
  for (const [key, diet] of Object.entries(DIETS)) {
    expect(['butterfly', 'moth']).toContain(VISITORS.find((visitor) => visitor.key === key)?.body)
    expect(diet?.hosts.length).toBeGreaterThan(0)
    for (const { genus, source } of diet?.hosts ?? []) {
      expect(genus).toMatch(/^[A-Z][a-z]+$/)
      expect(source).toMatch(/^https:\/\/[a-z.]+\.(edu|gov|org)\//)
    }
  }
  expect(DIETS.monarch?.hosts.map(({ genus }) => genus)).toEqual(['Asclepias'])
  expect(DIETS.cabbage_white?.hosts.map(({ genus }) => genus)).toContain('Brassica')
})

test('his plants in leaf host by genus; dormant plants and plants without a scientific name do not', () => {
  const at = { x: 1, y: 0.6, z: 2 }
  const hosts = hostsOf([
    { id: 1, name: 'Kale', scientific_name: 'Brassica oleracea var. sabellica', stage: 'growing', at },
    { id: 2, name: 'Cabbage', scientific_name: 'Brassica oleracea var. capitata', stage: 'seedling', at: { ...at, x: 4 } },
    { id: 3, name: 'Radish', scientific_name: 'Raphanus sativus', stage: 'dormant', at },
    { id: 4, name: 'Milkweed', scientific_name: null, stage: 'blooming', at },
  ])
  expect([...hosts.keys()]).toEqual(['Brassica'])
  expect(hosts.get('Brassica')).toEqual([
    { ...at, plant: 'Kale', plantId: 1 },
    { ...at, x: 4, plant: 'Cabbage', plantId: 2 },
  ])
})
