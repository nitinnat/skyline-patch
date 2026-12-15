import * as THREE from 'three'
import { beforeEach, expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { heroFiles } from '../test/hero'
import { serveModels } from '../test/models'

const stage = vi.hoisted(() => ({ scene: undefined as THREE.Scene | undefined, tick: (_dt: number) => {} }))
vi.mock('../world', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../world')>()
  return {
    ...actual,
    createStage: () => {
      stage.scene = new THREE.Scene()
      return {
        scene: stage.scene,
        camera: new THREE.PerspectiveCamera(35, 1, 0.05, 400),
        frame() {},
        onTick: (tick: (dt: number) => void) => {
          stage.tick = tick
          return () => {}
        },
        invalidate() {},
        dispose() {},
      }
    },
  }
})
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })

beforeEach(() => {
  serveModels('models/hero/')
  server.use(heroFiles())
})

const { buildHero } = await import('../world')
const { frame, mountHero, reach } = await import('./heroView')

test.each([
  ['the Setup card', 160 / 224],
  ['a wide panel', 16 / 10],
])('the whole of every wave fits in %s, in every outfit', async (_where, aspect) => {
  const camera = new THREE.PerspectiveCamera(35, aspect, 0.05, 400)
  const at = new THREE.Vector3()
  for (const outfit of ['everyday', 'weekend', 'gardening'] as const) {
    const hero = await buildHero({ outfit, beard: true })
    hero.object.rotation.y = 0.35
    const standing = new THREE.Box3().setFromObject(hero.object)
    const box = reach(hero)
    expect(box.max.y, 'the raised hand is framed, not only his standing height').toBeGreaterThan(standing.max.y + 0.1)
    frame(camera, box)
    camera.updateMatrixWorld(true)

    hero.play('wave')
    const seen = new THREE.Box2()
    for (let k = 0; k < 40; k++) {
      hero.update(0.05)
      hero.object.updateMatrixWorld(true)
      hero.object.traverse((part) => {
        if (!(part instanceof THREE.SkinnedMesh)) return
        for (let i = 0; i < part.geometry.attributes.position.count; i += 7) {
          part.getVertexPosition(i, at).applyMatrix4(part.matrixWorld).project(camera)
          seen.expandByPoint(new THREE.Vector2(at.x, at.y))
        }
      })
    }
    expect(seen.max.y, 'his hand stays under the top edge').toBeLessThan(0.97)
    expect(seen.min.y).toBeGreaterThan(-0.97)
    expect(Math.max(-seen.min.x, seen.max.x)).toBeLessThan(0.97)
    expect(seen.max.y - seen.min.y, 'and he still fills the picture').toBeGreaterThan(1.4)
  }
})

test('closing the preview takes him out of its scene, which frees his skeleton', async () => {
  const view = mountHero(document.createElement('div'), { latitude: 40, longitude: -90 })
  await view?.show({ outfit: 'everyday', beard: true })
  const skinned: THREE.SkinnedMesh[] = []
  stage.scene?.traverse((part) => part instanceof THREE.SkinnedMesh && skinned.push(part))
  expect(skinned).toHaveLength(1)
  const freed = vi.fn()
  skinned[0].skeleton.computeBoneTexture().boneTexture?.addEventListener('dispose', freed)

  view?.dispose()

  expect(freed).toHaveBeenCalledOnce()
  expect(stage.scene?.getObjectByProperty('isSkinnedMesh', true)).toBeUndefined()
})
