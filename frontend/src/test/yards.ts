import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { server } from './handlers'
import { serveModels } from './models'

// Answers for the authored balcony kit with the file the game ships.
export const yardFiles = () =>
  http.get('*/models/yards/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/yards/${params.file}`)).buffer))

export function serveYards() {
  serveModels('models/yards/')
  server.use(yardFiles())
}
