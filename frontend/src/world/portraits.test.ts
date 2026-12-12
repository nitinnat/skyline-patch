import * as THREE from 'three'
import { expect, test, vi } from 'vitest'

// Each renderer made, with whether its context was given back. The first frame any of them draws fails.
const renderers: { freed: boolean }[] = []
vi.mock('three', async (actual) => ({
  ...(await actual<typeof THREE>()),
  WebGLRenderer: class {
    state = { freed: false }
    constructor() {
      renderers.push(this.state)
    }
    setSize() {}
    render() {
      throw new Error('The context was lost.')
    }
    dispose() {}
    forceContextLoss() {
      this.state.freed = true
    }
  },
}))
vi.mock('./visitorModels', () => ({
  acquireVisitor: () => ({ ready: Promise.resolve({ create: () => ({ body: new THREE.Group(), wings: [] }), dispose() {} }), release() {} }),
  poseVisitor() {},
}))

const { portraits } = await import('./portraits')

test('a render that fails gives its context back, so trying again never piles up live contexts', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})

  expect((await portraits()).size).toBe(0)
  expect((await portraits()).size).toBe(0)

  expect(renderers).toEqual([{ freed: true }, { freed: true }])
})
