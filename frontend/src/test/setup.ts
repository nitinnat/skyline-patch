import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest'
import { server } from './handlers'

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
window.matchMedia = (query: string) =>
  Object.assign(new EventTarget(), {
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
  })
Element.prototype.scrollIntoView = () => {}
Element.prototype.animate = vi.fn().mockReturnValue({ cancel() {} })

let unhandled = 0

beforeAll(() =>
  server.listen({
    onUnhandledFrame({ defaults }) {
      unhandled += 1
      defaults.error()
    },
  }),
)
afterEach(() => {
  cleanup()
  server.resetHandlers()
  const count = unhandled
  unhandled = 0
  expect(count, 'requests with no MSW handler').toBe(0)
})
afterAll(() => server.close())
