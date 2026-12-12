// Plain JavaScript, so the image build runs it with Node alone and the server imports the same tables.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

const TEXT = ['.html', '.js', '.css', '.json', '.svg', '.webmanifest']
// Meshopt packing still leaves a fifth to brotli. Every browser that reaches the game offers brotli, so the models
// get no gzip copy. Fonts and images are compressed already and get neither.
const MODELS = ['.glb', '.bin']

// In the order the server prefers them. A copy sits beside its file under the file's name plus the suffix.
export const ENCODINGS = [
  {
    coding: 'br',
    suffix: '.br',
    types: new Set([...TEXT, ...MODELS]),
    compress: (plain) =>
      brotliCompressSync(plain, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: plain.length },
      }),
  },
  { coding: 'gzip', suffix: '.gz', types: new Set(TEXT), compress: (plain) => gzipSync(plain, { level: 9 }) },
]

export const encodingsFor = (type) => ENCODINGS.filter(({ types }) => types.has(type))

// Run once after `vite build`, so the server never compresses anything. A copy no smaller than its file is not
// kept, and one left by an earlier run is replaced or removed.
export function precompress(root) {
  for (const entry of readdirSync(root, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue
    const file = `${entry.parentPath}/${entry.name}`
    for (const { suffix, compress } of encodingsFor(extname(entry.name))) {
      const plain = readFileSync(file)
      const copy = compress(plain)
      if (copy.length < plain.length) writeFileSync(file + suffix, copy)
      else rmSync(file + suffix, { force: true })
    }
  }
}
