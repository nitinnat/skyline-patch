import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { server } from './handlers'

// Serves the authored trees from the files the game ships, but for those named in `missing`.
export const serveTrees = (...missing: string[]) =>
  server.use(
    http.get('*/models/trees/:file', ({ params }) =>
      missing.includes(String(params.file))
        ? new HttpResponse(null, { status: 404 })
        : HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/trees/${params.file}`)).buffer),
    ),
  )
