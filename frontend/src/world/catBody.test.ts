import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { buildCat } from './catBody'

test('a cat that goes frees the bone texture the renderer made for its skeleton', () => {
  const cat = buildCat()
  const mesh = cat.object.children.find((child) => child instanceof THREE.SkinnedMesh)
  const bones = mesh!.skeleton.computeBoneTexture().boneTexture
  const freed = vi.fn()
  bones!.addEventListener('dispose', freed)

  cat.dispose()

  expect(freed).toHaveBeenCalledOnce()
})
