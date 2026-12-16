import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { server } from './handlers'
import { serveModels } from './models'

// Answers for the authored grounds' pieces with the files the game ships.
export const groundsFiles = () =>
  http.get('*/models/grounds/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/grounds/${params.file}`)).buffer))

export function serveGrounds() {
  serveModels('models/grounds/')
  server.use(groundsFiles())
}
