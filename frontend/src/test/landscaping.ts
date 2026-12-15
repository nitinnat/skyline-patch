import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { server } from './handlers'
import { serveModels } from './models'

// Answers for the authored landscaping with the files the game ships.
export const landscapingFiles = () =>
  http.get('*/models/landscaping/:file', ({ params }) =>
    HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/landscaping/${params.file}`)).buffer),
  )

export function serveLandscaping() {
  serveModels('models/landscaping/')
  server.use(landscapingFiles())
}
