import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { server } from './handlers'
import { serveModels } from './models'

// Answers for the authored pots with the file the game ships.
export const potFiles = () =>
  http.get('*/models/pots/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/pots/${params.file}`)).buffer))

export function servePots() {
  serveModels('models/pots/')
  server.use(potFiles())
}
