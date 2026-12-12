import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

// What shrinks: the build's text, and the models, whose meshopt packing still leaves a fifth to brotli. Fonts and
// images are compressed already and are sent as they are.
export const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.webmanifest', '.glb', '.bin'])

// In the order the server prefers them. A copy sits beside its file under the file's name plus the suffix.
export const ENCODINGS = [
  {
    coding: 'br',
    suffix: '.br',
    compress: (plain: Buffer) =>
      brotliCompressSync(plain, {
        params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: plain.length },
      }),
  },
  { coding: 'gzip', suffix: '.gz', compress: (plain: Buffer) => gzipSync(plain, { level: 9 }) },
]

// Run once after `vite build`, so the server never compresses anything. A copy no smaller than its file is not kept.
export function precompress(root: string) {
  for (const entry of readdirSync(root, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !COMPRESSIBLE.has(extname(entry.name))) continue
    const file = `${entry.parentPath}/${entry.name}`
    const plain = readFileSync(file)
    for (const { suffix, compress } of ENCODINGS) {
      const copy = compress(plain)
      if (copy.length < plain.length) writeFileSync(file + suffix, copy)
    }
  }
}
