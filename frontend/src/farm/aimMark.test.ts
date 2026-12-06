import * as THREE from 'three'
import { expect, test } from 'vitest'
import { AimMark } from './farmOverlay'

const meshes = (mark: AimMark) => mark.group.children.filter((child): child is THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> => child instanceof THREE.Mesh)

test('a spot that does not fit is framed bold red over a red wash, drawn over pots and decking', () => {
  const mark = new AimMark(0.04)
  mark.set({ x: 3, y: 4, w: 2, h: 1 }, false)

  expect(mark.group.visible).toBe(true)
  expect(mark.group.position.toArray()).toEqual([4, 0.04, 4.5])
  expect(mark.group.scale.toArray()).toEqual([2, 1, 1])
  const [wash, frame] = meshes(mark)
  expect(wash.visible).toBe(true)
  expect(frame.material.color.getHex()).toBe(0xff2a14)
  for (const mesh of [wash, frame]) {
    expect(mesh.material.depthTest).toBe(false)
    expect(mesh.renderOrder).toBeGreaterThan(5)
  }
})

test('a spot that fits is framed green round the piece standing in it, with no wash, and no spot hides the mark', () => {
  const mark = new AimMark(0.04)
  mark.set({ x: 0, y: 0, w: 1, h: 1 })
  const [wash, frame] = meshes(mark)
  expect(wash.visible).toBe(false)
  expect(frame.material.color.getHex()).toBe(0x8fdc5a)
  expect(frame.material.depthTest).toBe(true)

  mark.set(null)
  expect(mark.group.visible).toBe(false)
  mark.dispose()
})
