import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { server } from './handlers'
import { serveModels } from './models'

// Answers for the Shop's authored pieces with the files the game ships.
export const decorFiles = () =>
  http.get('*/models/decor/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/decor/${params.file}`)).buffer))

export function serveDecor() {
  serveModels('models/decor/')
  server.use(decorFiles())
}
