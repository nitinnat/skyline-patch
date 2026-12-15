import { vi } from 'vitest'
import { modelFiles } from '../world/modelFiles'

const ask = modelFiles.fetch
const missing = async () => new Response(null, { status: 404 })

// Until a test serves models, every model file is missing and nothing is asked of the network: a request a test
// never waits for would outlive the test's server and fail against the real one.
export function withoutModels() {
  vi.spyOn(modelFiles, 'fetch').mockImplementation(missing)
}

// For a test that serves model files from its own handlers: requests for the files under `folders` reach them again.
export function serveModels(...folders: string[]) {
  const served = folders.length ? folders : ['models/']
  vi.mocked(modelFiles.fetch).mockImplementation((path) => (served.some((folder) => path.startsWith(folder)) ? ask(path) : missing()))
}
