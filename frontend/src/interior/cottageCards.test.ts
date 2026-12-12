import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { furnitureFiles } from '../test/furniture'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { FURNITURE, pieceParts } from './roomModels'

// Each picture's model and the camera it was drawn through, placed as the renderer places them.
const shots: { model: THREE.Object3D; camera: THREE.PerspectiveCamera }[] = []
vi.mock('three', async (actual) => ({
  ...(await actual<typeof THREE>()),
  WebGLRenderer: class {
    domElement = { toDataURL: () => `picture-${shots.length}` }
    getContext = () => ({ isContextLost: () => false })
    setSize() {}
    render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
      scene.updateMatrixWorld()
      camera.updateMatrixWorld()
      shots.push({ model: scene.children[scene.children.length - 1], camera })
    }
    dispose() {}
  },
}))

// Where each corner of the model's parts falls in the picture, from -1 to 1 across and up it.
function framed({ model, camera }: (typeof shots)[number]) {
  const corners: THREE.Vector3[] = []
  model.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    const position = part.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) corners.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld).project(camera))
  })
  return corners
}

test.each([...FURNITURE])("the Shop's Cottage card of the %s pictures its authored model whole", async (key) => {
  serveModels('models/furniture/')
  server.use(furnitureFiles())
  const { thumbOf } = await import('./pieceThumbs')
  const parts = new Set(pieceParts(key)?.values())

  expect(thumbOf('furniture', key)).toBe(`picture-${shots.length}`)
  const shot = shots[shots.length - 1]
  const drawn: THREE.BufferGeometry[] = []
  shot.model.traverse((part) => part instanceof THREE.Mesh && drawn.push(part.geometry))

  expect(drawn.length).toBeGreaterThan(0)
  expect(drawn.every((geometry) => parts.has(geometry))).toBe(true)
  for (const { x, y } of framed(shot)) {
    expect(Math.abs(x)).toBeLessThanOrEqual(1)
    expect(Math.abs(y)).toBeLessThanOrEqual(1)
  }
})
