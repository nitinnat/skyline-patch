import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'

// Answers for the Shop's authored Cottage pieces with the files the game ships.
export const furnitureFiles = () =>
  http.get('*/models/furniture/:file', ({ params }) =>
    HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/furniture/${params.file}`)).buffer),
  )
