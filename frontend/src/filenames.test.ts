import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  )
}

test('no two source files differ only by letter case, which breaks the app on a case-insensitive disk', () => {
  const seen = new Map<string, string>()
  const clashes = files('src').flatMap((path) => {
    const module = path.replace(/\.(test\.)?tsx?$/, '').toLowerCase()
    const other = seen.get(module)
    seen.set(module, path)
    return other && other.replace(/\.(test\.)?tsx?$/, '') !== path.replace(/\.(test\.)?tsx?$/, '') ? [[other, path]] : []
  })

  expect(clashes).toEqual([])
})
