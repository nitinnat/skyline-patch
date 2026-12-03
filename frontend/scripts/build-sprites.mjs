import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

const SHEET_WIDTH = 256

export function parseGrid(text, palette) {
  const rows = text.trimEnd().split('\n')
  const w = rows[0].length
  const rgba = new Uint8Array(w * rows.length * 4)
  rows.forEach((row, y) => {
    if (row.length !== w) throw new Error(`row ${y + 1} is ${row.length} wide, expected ${w}`)
    for (const [x, key] of [...row].entries()) {
      if (key === '.') continue
      const hex = palette[key]
      if (!hex) throw new Error(`unknown palette key "${key}" at row ${y + 1}, column ${x + 1}`)
      rgba.set([...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), 255], (y * w + x) * 4)
    }
  })
  return { w, h: rows.length, rgba }
}

function readPng(path) {
  const png = PNG.sync.read(readFileSync(path))
  return { w: png.width, h: png.height, rgba: Uint8Array.from(png.data) }
}

function blit(dest, destWidth, frame, x, y) {
  for (let row = 0; row < frame.h; row++)
    dest.set(frame.rgba.subarray(row * frame.w * 4, (row + 1) * frame.w * 4), ((y + row) * destWidth + x) * 4)
}

function compose(rows) {
  const { w: tileW, h: tileH } = rows[0][0]
  const w = tileW * rows[0].length
  const rgba = new Uint8Array(w * tileH * rows.length * 4)
  rows.forEach((row, r) => row.forEach((tile, c) => blit(rgba, w, tile, c * tileW, r * tileH)))
  return { w, h: tileH * rows.length, rgba }
}

export function loadFrame(source, artDir, palette) {
  if (source.grid) return parseGrid(readFileSync(join(artDir, source.grid), 'utf8'), palette)
  if (source.vendor) return readPng(join(artDir, source.vendor))
  return compose(source.compose.map((row) => row.map((file) => readPng(join(artDir, file)))))
}

export function packFrames(frames) {
  const atlas = { frames: {} }
  let x = 0
  let y = 0
  let shelf = 0
  for (const { name, w, h } of [...frames].sort((a, b) => b.h - a.h)) {
    if (x + w > SHEET_WIDTH) {
      x = 0
      y += shelf
      shelf = 0
    }
    atlas.frames[name] = { frame: { x, y, w, h } }
    x += w
    shelf = Math.max(shelf, h)
  }
  atlas.meta = { size: { w: SHEET_WIDTH, h: y + shelf } }
  const rgba = new Uint8Array(SHEET_WIDTH * (y + shelf) * 4)
  for (const frame of frames) {
    const at = atlas.frames[frame.name].frame
    blit(rgba, SHEET_WIDTH, frame, at.x, at.y)
  }
  return { width: SHEET_WIDTH, height: y + shelf, rgba, atlas }
}

export function buildSheet(artDir) {
  const read = (name) => JSON.parse(readFileSync(join(artDir, name), 'utf8'))
  const palette = read('palette.json')
  return packFrames(
    Object.entries(read('manifest.json')).map(([name, source]) => ({ name, ...loadFrame(source, artDir, palette) })),
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const sheet = buildSheet(join(root, 'art'))
  const png = new PNG({ width: sheet.width, height: sheet.height })
  png.data.set(sheet.rgba)
  writeFileSync(join(root, 'public/assets/sprites.png'), PNG.sync.write(png))
  writeFileSync(join(root, 'src/sprites/atlas.json'), JSON.stringify(sheet.atlas, null, 2) + '\n')
  console.log(`[build_sprites] frames=${Object.keys(sheet.atlas.frames).length} sheet=${sheet.width}x${sheet.height}`)
}
