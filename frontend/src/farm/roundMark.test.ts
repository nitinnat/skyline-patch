import { expect, test, vi } from 'vitest'
import { RoundMark } from './roundMark'

test('the pot being asked about is ringed on the ground round its footprint, in one draw, and let go after', () => {
  const mark = new RoundMark()
  expect(mark.mesh.visible).toBe(false)

  mark.set({ x: 3, y: 4, w: 2, h: 1 })
  expect(mark.mesh.visible).toBe(true)
  expect(mark.mesh.position.x).toBe(4)
  expect(mark.mesh.position.z).toBe(4.5)
  expect(mark.mesh.scale.x).toBeGreaterThanOrEqual(2)
  expect(mark.mesh.scale.z).toBeGreaterThanOrEqual(1)
  expect(mark.mesh.children).toHaveLength(0)

  mark.set(null)
  expect(mark.mesh.visible).toBe(false)
})

test('the ring breathes while shown, holds still for reduced motion, and frees its geometry and material', () => {
  const mark = new RoundMark()
  mark.set({ x: 0, y: 0, w: 1, h: 1 })
  const rest = mark.mesh.scale.x
  mark.tick(0.4, false)
  expect(mark.mesh.scale.x).not.toBe(rest)
  mark.tick(0.4, true)
  expect(mark.mesh.scale.x).toBe(rest)

  const geometry = vi.spyOn(mark.mesh.geometry, 'dispose')
  const material = vi.spyOn(mark.mesh.material, 'dispose')
  mark.dispose()
  expect(geometry).toHaveBeenCalledOnce()
  expect(material).toHaveBeenCalledOnce()
})
