import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'

// Answers for the authored cat with the file the game ships.
export const catFiles = () =>
  http.get('*/models/cat/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/cat/${params.file}`)).buffer))
