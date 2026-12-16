import * as THREE from 'three'
import { afterEach, expect, test, vi } from 'vitest'
import type { Piece, PressedFrame } from '../api/types'
import { bridge } from '../farm/bridge'
import type { Placed } from '../interior/furniture'
import { COTTAGE } from '../interior/cottage'
import { FRAME_KEY, FramePictures, layoutOf, pressedFrames, setFrames } from './framePictures'

vi.mock('../components/plantThumbs', () => ({ pressedThumb: async () => null }))

const FRAME: Piece = { key: FRAME_KEY, name: 'Pressed-flower frame', price: 0, level: 0, spot: 'wall', w: 1, h: 1, made: true }
const MIRROR: Piece = { key: 'round_mirror', name: 'Round mirror', price: 120, level: 8, spot: 'wall', w: 1, h: 1, made: false }
const flower = (id: number) => ({ id, name: 'Wildflowers', gathered_on: '2026-06-01', plant: null })
const frame = (id: number, furniture_id: number, count: number): PressedFrame => ({
  id,
  furniture_id,
  made_on: '2026-07-01',
  flowers: Array.from({ length: count }, (_, k) => flower(id * 10 + k)),
})
const hung = (id: number, piece = FRAME): Placed => ({ id, piece, at: { x: 0, y: 4, turns: 3 } })

const pictures: FramePictures[] = []
afterEach(() => pictures.splice(0).forEach((picture) => picture.dispose()))

test('each frame lays one, two or three pressings inside its window without overlap', () => {
  for (const count of [1, 2, 3]) {
    const cells = layoutOf(count)
    expect(cells).toHaveLength(count)
    for (const { x, y, size } of cells) {
      expect(Math.abs(x) + size / 2).toBeLessThanOrEqual(0.27 / 2)
      expect(Math.abs(y) + size / 2).toBeLessThanOrEqual(0.39 / 2)
    }
    cells.forEach((a, i) =>
      cells.slice(i + 1).forEach((b) => expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThanOrEqual((a.size + b.size) / 2 - 0.02)),
    )
  }
})

test('a picture of pressings lies over each hung frame that has them, and nothing over other pieces', () => {
  const framed = new FramePictures(COTTAGE)
  pictures.push(framed)

  framed.set([hung(5), hung(6), hung(7, MIRROR)], [frame(1, 5, 3), frame(2, 99, 1)])

  const panes: THREE.Mesh[] = []
  framed.group.traverse((part) => part instanceof THREE.Mesh && panes.push(part))
  expect(panes).toHaveLength(1)
  expect(panes[0].name).toBe('pressings')
  expect(panes[0].getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(1.6)
})

test('pictures are redrawn only when the frames hung change, and their textures are freed', () => {
  const framed = new FramePictures(COTTAGE)
  pictures.push(framed)
  framed.set([hung(5)], [frame(1, 5, 2)])
  const [pane] = framed.group.children[0].children
  const material = (pane as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material
  const freed = vi.spyOn(material, 'dispose')

  framed.set([hung(5)], [frame(1, 5, 2)])
  expect(freed).not.toHaveBeenCalled()
  framed.set([hung(5)], [])
  expect(freed).toHaveBeenCalled()
  expect(framed.group.children).toHaveLength(0)
})

test('the page keeps the frames for a room entered later and tells a room open now', () => {
  const told: PressedFrame[][] = []
  const off = bridge.on('set-frames', (frames) => told.push(frames))

  setFrames([frame(1, 5, 1)])
  off()

  expect(pressedFrames()).toEqual([frame(1, 5, 1)])
  expect(told).toEqual([[frame(1, 5, 1)]])
  setFrames([])
})
