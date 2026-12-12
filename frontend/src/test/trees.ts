import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { server } from './handlers'
import { serveModels } from './models'

// Answers for the authored trees with the files the game ships.
export const treeFiles = () =>
  http.get('*/models/trees/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/trees/${params.file}`)).buffer))

export function serveTrees() {
  serveModels('models/trees/')
  server.use(treeFiles())
}
