import * as THREE from 'three'
import { expect, test } from 'vitest'
import { overlapsOutline, screenOutline } from './outline'

const view = new DOMRect(0, 0, 1280, 800)

function cameraAt(position: [number, number, number], target: [number, number, number]) {
  const camera = new THREE.PerspectiveCamera(45, view.width / view.height, 0.1, 500)
  camera.position.set(...position)
  camera.lookAt(...target)
  camera.updateMatrixWorld()
  return camera
}

test('a yard seen in perspective is a trapezoid, so a tag in the grass beside its far fence is clear of it', () => {
  const outline = screenOutline({ x: -3, y: -3, w: 6, h: 6 }, 0, cameraAt([0, 10, 10], [0, 0, 0]), view)
  const left = Math.min(...outline.map(({ x }) => x))
  const top = Math.min(...outline.map(({ y }) => y))
  const middle = { x: outline.reduce((sum, { x }) => sum + x, 0) / outline.length, y: outline.reduce((sum, { y }) => sum + y, 0) / outline.length }

  expect(outline).toHaveLength(4)
  expect(overlapsOutline({ left: left + 1, right: left + 20, top: top + 1, bottom: top + 10 }, outline)).toBe(false)
  expect(overlapsOutline({ left: middle.x - 10, right: middle.x + 10, top: middle.y - 5, bottom: middle.y + 5 }, outline)).toBe(true)
})

test('a deep yard reaching behind the camera is cut at the near plane, not mirrored across the screen', () => {
  const outline = screenOutline({ x: -2, y: -20, w: 4, h: 24 }, 1.35, cameraAt([0, 3, 2], [0, 0, -10]), view)

  expect(overlapsOutline({ left: 8, right: 208, top: 8, bottom: 48 }, outline)).toBe(false)
  expect(overlapsOutline({ left: 1072, right: 1272, top: 8, bottom: 48 }, outline)).toBe(false)
  expect(overlapsOutline({ left: 540, right: 740, top: 740, bottom: 780 }, outline)).toBe(true)
})

test('a box overlaps an outline only when they share area', () => {
  const diamond = [
    { x: 100, y: 0 },
    { x: 200, y: 100 },
    { x: 100, y: 200 },
    { x: 0, y: 100 },
  ]

  expect(overlapsOutline({ left: 90, right: 110, top: 90, bottom: 110 }, diamond)).toBe(true)
  expect(overlapsOutline({ left: 150, right: 250, top: 100, bottom: 120 }, diamond)).toBe(true)
  expect(overlapsOutline({ left: 0, right: 40, top: 0, bottom: 40 }, diamond)).toBe(false)
  expect(overlapsOutline({ left: 210, right: 260, top: 90, bottom: 110 }, diamond)).toBe(false)
  expect(overlapsOutline({ left: 0, right: 40, top: 0, bottom: 40 }, diamond.slice(0, 2))).toBe(false)
})
