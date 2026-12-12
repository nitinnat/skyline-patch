import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest'
import { server } from './handlers'
import { withoutModels } from './models'

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
// Everything is in view unless a test says otherwise.
Object.defineProperty(globalThis, 'IntersectionObserver', {
  writable: true,
  value: class {
    constructor(private readonly seen: (entries: { target: Element; isIntersecting: boolean }[]) => void) {}
    observe(target: Element) {
      this.seen([{ target, isIntersecting: true }])
    }
    unobserve() {}
    disconnect() {}
  },
})
window.matchMedia = (query: string) =>
  Object.assign(new EventTarget(), {
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
  })
Element.prototype.scrollIntoView = () => {}
Object.defineProperty(document, 'fonts', { value: { load: async () => [], check: () => true } })
Element.prototype.animate = vi.fn().mockReturnValue({ cancel() {} })
// jsdom has no checkVisibility; this one reads the inline styles a test sets, on the node and its ancestors.
Element.prototype.checkVisibility = function (options) {
  for (let node: Element | null = this; node; node = node.parentElement) {
    const { display, opacity, visibility } = getComputedStyle(node)
    if (display === 'none' || (options?.opacityProperty && opacity === '0')) return false
    if (node === this && options?.visibilityProperty && visibility === 'hidden') return false
  }
  return true
}

let unhandled = 0

beforeAll(() =>
  server.listen({
    onUnhandledFrame({ defaults }) {
      unhandled += 1
      defaults.error()
    },
  }),
)
beforeEach(withoutModels)
afterEach(() => {
  cleanup()
  server.resetHandlers()
  const count = unhandled
  unhandled = 0
  expect(count, 'requests with no MSW handler').toBe(0)
})
afterAll(() => server.close())
