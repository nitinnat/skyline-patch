import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
const page = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html')

const pngSize = (path: string) => {
  const png = readFileSync(`public${path}`)
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
}

test('the manifest opens the garden full screen from the home screen', () => {
  expect(manifest).toMatchObject({
    id: '/',
    name: 'Skyline Patch',
    short_name: 'Skyline',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: page.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
    background_color: '#bfe0f2',
  })
})

test('the manifest offers installable icons at the sizes they claim', () => {
  const icons: { src: string; sizes: string; purpose?: string }[] = manifest.icons
  expect(icons.map(({ sizes, purpose = 'any' }) => `${sizes} ${purpose}`)).toEqual(
    expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']),
  )
  for (const { src, sizes } of icons) expect(pngSize(src), src).toBe(sizes)
})

test('the page links the manifest and the home screen icon', () => {
  expect(page.querySelector('link[rel="manifest"]')?.getAttribute('href')).toBe('/manifest.webmanifest')
  expect(page.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute('content')).toBe('yes')
  expect(pngSize(page.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') ?? '')).toBe('180x180')
})

test('the page paints the loading splash before the app loads', () => {
  expect(page.querySelector('#root')?.textContent?.trim()).toBe('Loading...')
})

test('the page has no inline script or style, which the content security policy refuses', () => {
  expect(page.querySelectorAll('style, [style], script:not([src])')).toHaveLength(0)
  expect(page.querySelector('link[rel="stylesheet"]')?.getAttribute('href')).toBe('/src/boot.css')
})

test('the home screen shortcuts open Today and Weather from their own icons', () => {
  const shortcuts: { name: string; url: string; icons: { src: string; sizes: string }[] }[] = manifest.shortcuts
  expect(shortcuts.map(({ name, url }) => [name, url])).toEqual([
    ['Today', '/#today'],
    ['Weather', '/#weather'],
  ])
  for (const { url, icons } of shortcuts) {
    expect(url.startsWith(manifest.scope)).toBe(true)
    for (const { src, sizes } of icons) {
      expect(sizes).toBe('96x96')
      expect(pngSize(src), src).toBe(sizes)
    }
  }
})

test('the tab is named like the installed app', () => {
  expect(page.querySelector('title')?.textContent).toBe('Skyline Patch')
})
