import type { Logger } from 'vite'

// Request URLs can hold the garden's coordinates or a town typed into the place search, so a logged URL keeps only
// its path, as the backend's access log does. A query ends at whitespace or a terminal colour code.
export const withoutQueries = (text: string) => text.replace(/(\/[^\s?\u001b]*)\?[^\s\u001b]*/g, '$1')

// Vite's dev proxy logs the full URL of a request that did not reach the backend.
export function redactQueries(logger: Logger): Logger {
  const { error, warn } = logger
  logger.error = (message, options) => error(withoutQueries(message), options)
  logger.warn = (message, options) => warn(withoutQueries(message), options)
  return logger
}
