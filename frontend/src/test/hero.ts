import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'

// Answers for the gardener with the files the game ships: the sculpted one and the parts of the one built in code.
export const heroFiles = () =>
  http.get('*/models/hero/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/hero/${params.file}`)).buffer))
