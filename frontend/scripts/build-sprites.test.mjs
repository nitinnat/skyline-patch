// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { afterAll, expect, test } from 'vitest'
import atlas from '../src/sprites/atlas.json'
import { REQUIRED_FRAMES } from '../src/sprites/required.ts'
import { buildSheet, loadFrame, packFrames, parseGrid } from './build-sprites.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const artDir = join(root, 'art')
const palette = JSON.parse(readFileSync(join(artDir, 'palette.json'), 'utf8'))
const sheet = buildSheet(artDir)
const tmp = mkdtempSync(join(tmpdir(), 'sprites-'))
const RED = [255, 0, 0, 255]
const BLUE = [0, 0, 255, 255]
const CLEAR = [0, 0, 0, 0]
const BIG = { cottage: [80, 64], shop: [80, 64], shed: [48, 48] }

afterAll(() => rmSync(tmp, { recursive: true }))

function writePng(name, w, h, pixel) {
  const png = new PNG({ width: w, height: h })
  for (let i = 0; i < w * h; i++) png.data.set(pixel, i * 4)
  writeFileSync(join(tmp, name), PNG.sync.write(png))
}

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

function overlappingPairs(frames) {
  const entries = Object.entries(frames)
  return entries.flatMap(([a, { frame: fa }], i) =>
    entries.slice(i + 1).flatMap(([b, { frame: fb }]) => (overlaps(fa, fb) ? [`${a}/${b}`] : [])),
  )
}

function pixels(name) {
  const { x, y, w, h } = sheet.atlas.frames[name].frame
  return Array.from({ length: w * h }, (_, i) => {
    const at = ((y + Math.floor(i / w)) * sheet.width + x + (i % w)) * 4
    return { x: i % w, y: Math.floor(i / w), rgba: [...sheet.rgba.slice(at, at + 4)] }
  })
}

const opaque = (name) => pixels(name).filter((p) => p.rgba[3] === 255)

test('parseGrid maps palette keys to pixels', () => {
  const g = parseGrid('a.\n.a', { a: '#ff0000' })
  expect([g.w, g.h]).toEqual([2, 2])
  expect([...g.rgba.slice(0, 8)]).toEqual([255, 0, 0, 255, 0, 0, 0, 0])
})

test('parseGrid ignores the newline that ends a file', () => {
  expect(parseGrid('a.\n.a\n', { a: '#ff0000' }).h).toBe(2)
})

test('parseGrid rejects ragged rows and unknown keys', () => {
  expect(() => parseGrid('aa\na', { a: '#ff0000' })).toThrow(/row 2/)
  expect(() => parseGrid('ab', { a: '#ff0000' })).toThrow(/"b"/)
})

test('loadFrame reads a text grid from the art directory', () => {
  writeFileSync(join(tmp, 'dot.txt'), '.a\n')
  const frame = loadFrame({ grid: 'dot.txt' }, tmp, { a: '#0000ff' })
  expect([frame.w, frame.h, ...frame.rgba]).toEqual([2, 1, ...CLEAR, ...BLUE])
})

test('loadFrame reads a vendor png as it is', () => {
  writePng('red.png', 2, 3, RED)
  const frame = loadFrame({ vendor: 'red.png' }, tmp, {})
  expect([frame.w, frame.h]).toEqual([2, 3])
  expect([...frame.rgba]).toEqual(Array(6).fill(RED).flat())
})

test('loadFrame composes vendor tiles row by row', () => {
  writePng('red.png', 2, 2, RED)
  writePng('blue.png', 2, 2, BLUE)
  const frame = loadFrame({ compose: [['red.png', 'blue.png'], ['blue.png', 'red.png']] }, tmp, {})
  expect([frame.w, frame.h]).toEqual([4, 4])
  const row = (left, right) => [...left, ...left, ...right, ...right]
  expect([...frame.rgba]).toEqual([...row(RED, BLUE), ...row(RED, BLUE), ...row(BLUE, RED), ...row(BLUE, RED)])
})

test('packFrames places every frame inside the sheet without overlap', () => {
  const frame = (name, w, h) => ({ name, w, h, rgba: new Uint8Array(w * h * 4).fill(255) })
  const frames = [
    ...Array.from({ length: 20 }, (_, i) => frame(`small_${i}`, 16, 16)),
    frame('wide', 80, 64),
    frame('square', 48, 48),
  ]
  const packed = packFrames(frames)
  expect(Object.keys(packed.atlas.frames).sort()).toEqual(frames.map((f) => f.name).sort())
  expect(packed.rgba.length).toBe(packed.width * packed.height * 4)
  for (const { frame: f } of Object.values(packed.atlas.frames)) {
    expect(f.x + f.w).toBeLessThanOrEqual(packed.width)
    expect(f.y + f.h).toBeLessThanOrEqual(packed.height)
  }
  expect(overlappingPairs(packed.atlas.frames)).toEqual([])
  expect(packFrames(frames)).toEqual(packed)
})

test('packFrames copies each frame to its place in the sheet', () => {
  const packed = packFrames([
    { name: 'red', w: 1, h: 1, rgba: Uint8Array.from(RED) },
    { name: 'blue', w: 1, h: 2, rgba: Uint8Array.from([...BLUE, ...BLUE]) },
  ])
  const at = ({ x, y }) => [...packed.rgba.slice((y * packed.width + x) * 4, (y * packed.width + x) * 4 + 4)]
  expect(at(packed.atlas.frames.red.frame)).toEqual(RED)
  expect(at(packed.atlas.frames.blue.frame)).toEqual(BLUE)
})

test('the atlas records the size of the sheet', () => {
  expect(sheet.atlas.meta.size).toEqual({ w: sheet.width, h: sheet.height })
})

test('the palette holds at most 16 colours', () => {
  const colours = Object.values(palette)
  expect(colours.length).toBeLessThanOrEqual(16)
  expect(new Set(colours).size).toBe(colours.length)
  for (const [key, hex] of Object.entries(palette)) {
    expect(key).toMatch(/^[^.\s]$/)
    expect(hex).toMatch(/^#[0-9a-f]{6}$/)
  }
})

test('atlas holds every required frame at the right size', () => {
  for (const name of REQUIRED_FRAMES) expect(atlas.frames[name], name).toBeDefined()
  expect(atlas.frames.cottage.frame).toMatchObject({ w: 80, h: 64 })
  expect(atlas.frames.shop.frame).toMatchObject({ w: 80, h: 64 })
  expect(atlas.frames.shed.frame).toMatchObject({ w: 48, h: 48 })
  expect(atlas.frames.pot_m.frame).toMatchObject({ w: 16, h: 16 })
  for (const name of REQUIRED_FRAMES) {
    const [w, h] = BIG[name] ?? [16, 16]
    expect(atlas.frames[name].frame, name).toMatchObject({ w, h })
  }
})

test('the required list names 59 distinct frames', () => {
  expect(REQUIRED_FRAMES).toHaveLength(59)
  expect(new Set(REQUIRED_FRAMES).size).toBe(59)
})

test('no two frames overlap', () => {
  expect(overlappingPairs(atlas.frames)).toEqual([])
})

test('a rebuild matches the committed atlas and sheet', () => {
  expect(sheet.atlas).toEqual(atlas)
  expect(JSON.stringify(sheet.atlas, null, 2) + '\n').toBe(readFileSync(join(root, 'src/sprites/atlas.json'), 'utf8'))
  const png = PNG.sync.read(readFileSync(join(root, 'public/assets/sprites.png')))
  expect([png.width, png.height]).toEqual([sheet.width, sheet.height])
  expect(Buffer.compare(png.data, sheet.rgba)).toBe(0)
})

test('every frame has something drawn in it', () => {
  for (const name of REQUIRED_FRAMES) expect(opaque(name).length, name).toBeGreaterThan(0)
})

test('farm ground tiles are fully opaque', () => {
  for (const name of ['tile_grass', 'tile_path', 'tile_tree', 'tile_fence', 'tile_yard'])
    expect(opaque(name), name).toHaveLength(256)
})

test('markers stay inside the top right 8 by 8 pixels', () => {
  for (const name of REQUIRED_FRAMES.filter((n) => n.startsWith('mark_')))
    for (const p of opaque(name)) expect(p.x >= 8 && p.y < 8, `${name} ${p.x},${p.y}`).toBe(true)
})

test('the cover and every overlay sprite leave transparent pixels', () => {
  const overlays = REQUIRED_FRAMES.filter((n) => /^(cover|plant_|hero_|deco_|pot_)/.test(n))
  for (const name of overlays) expect(opaque(name).length, name).toBeLessThan(256)
})

test('the two walk frames of each direction differ', () => {
  const key = (name) => JSON.stringify(pixels(name).map((p) => p.rgba))
  for (const dir of ['down', 'up', 'left', 'right']) expect(key(`hero_${dir}_0`), dir).not.toBe(key(`hero_${dir}_1`))
})
