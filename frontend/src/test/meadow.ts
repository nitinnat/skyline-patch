import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'

// Answers for the meadow's authored detail with the files the game ships.
export const meadowFiles = () =>
  http.get('*/models/meadow/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/meadow/${params.file}`)).buffer))
