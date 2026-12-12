import { createLogger } from 'vite'
import { expect, test, vi } from 'vitest'
import { redactQueries, withoutQueries } from './redact'

test.each([
  ['GET /api/timezone?lat=40.0&lon=-100.0 did not reach the backend', 'GET /api/timezone did not reach the backend'],
  ['\u001b[31mhttp proxy error: /api/geocode?q=Plainview\u001b[39m\nError: connect', '\u001b[31mhttp proxy error: /api/geocode\u001b[39m\nError: connect'],
  ['/api/town?lat=40.0&lon=-100.0', '/api/town'],
  ['no url here?', 'no url here?'],
])('a logged URL keeps only its path (%j)', (message, logged) => {
  expect(withoutQueries(message)).toBe(logged)
})

test("Vite's proxy error is logged without the coordinates", () => {
  const output = vi.spyOn(console, 'error').mockImplementation(() => {})
  const logger = redactQueries(createLogger('info', { allowClearScreen: false }))

  logger.error('http proxy error: /api/timezone?lat=40.0&lon=-100.0\nError: connect ECONNREFUSED', { timestamp: true })

  const logged = output.mock.calls.flat().join(' ')
  output.mockRestore()
  expect(logged).toContain('/api/timezone')
  expect(logged).not.toMatch(/40\.0|100\.0/)
})
