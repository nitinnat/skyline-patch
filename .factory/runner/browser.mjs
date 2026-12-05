// open({ size, browser, path, dark, video }) opens the game started by `app-up` in a real browser and returns
// { page, context, problems, close }. close() resolves to the recorded video's path when `video` is a directory.
import { chromium, webkit } from 'playwright'

const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  laptop: { viewport: { width: 1440, height: 900 } },
}
// WebGL runs on SwiftShader: there is no GPU in the container.
const LAUNCH = {
  chromium: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  webkit: {},
}

export async function open({ size = 'phone', browser = 'chromium', path = '/', dark = false, video } = {}) {
  const instance = await { chromium, webkit }[browser].launch(LAUNCH[browser])
  const device = SIZES[size]
  const context = await instance.newContext({
    ...device,
    colorScheme: dark ? 'dark' : 'light',
    ...(video ? { recordVideo: { dir: video, size: device.viewport } } : {}),
  })
  // Synthetic PointerEvents have no active pointer, so setPointerCapture throws on them and a drag looks broken when it is not.
  await context.addInitScript(() => {
    for (const name of ['setPointerCapture', 'releasePointerCapture']) {
      const original = Element.prototype[name]
      Element.prototype[name] = function (id) {
        try {
          original.call(this, id)
        } catch {}
      }
    }
  })
  const page = await context.newPage()
  const problems = []
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
  page.on('console', (message) => message.type() === 'error' && problems.push(`console: ${message.text()}`))
  page.on('requestfailed', (request) => problems.push(`requestfailed: ${request.url()} ${request.failure()?.errorText}`))
  await page.goto(new URL(path, 'http://localhost:5173').href, { waitUntil: 'networkidle' })
  return {
    page,
    context,
    problems,
    close: async () => {
      const recording = page.video()
      await context.close()
      await instance.close()
      return recording ? recording.path() : undefined
    },
  }
}
