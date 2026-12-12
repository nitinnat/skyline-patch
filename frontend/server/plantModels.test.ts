import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { listPlantModels } from './plantModels'

test('lists every model in the folder and its species and form folders, and nothing else', () => {
  const dir = mkdtempSync(join(tmpdir(), 'plants-'))
  mkdirSync(join(dir, 'lemon'))
  mkdirSync(join(dir, 'forms', 'fern'), { recursive: true })
  for (const file of ['lemon/growing.glb', 'lemon/blooming-fruit.glb', 'forms/fern/growing.glb', 'forms/README.md']) writeFileSync(join(dir, file), '')

  expect(listPlantModels(dir)).toEqual(['forms/fern/growing', 'lemon/blooming-fruit', 'lemon/growing'])
})

test('leaves out what the static server never serves: dotfiles, dot folders and links', () => {
  const dir = mkdtempSync(join(tmpdir(), 'plants-'))
  const outside = mkdtempSync(join(tmpdir(), 'elsewhere-'))
  mkdirSync(join(dir, 'lemon'))
  mkdirSync(join(dir, '.drafts'))
  for (const file of ['lemon/growing.glb', 'lemon/.hidden.glb', '.drafts/growing.glb']) writeFileSync(join(dir, file), '')
  writeFileSync(join(outside, 'growing.glb'), '')
  symlinkSync(join(outside, 'growing.glb'), join(dir, 'lemon', 'linked.glb'))
  symlinkSync(outside, join(dir, 'linked'))

  expect(listPlantModels(dir)).toEqual(['lemon/growing'])
})
