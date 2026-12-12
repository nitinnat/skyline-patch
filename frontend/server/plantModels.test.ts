import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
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
