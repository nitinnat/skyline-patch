import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { vi } from 'vitest'
import { textureDecoder } from '../world/modelFiles'
import { server } from './handlers'
import { serveModels } from './models'

// Answers for the authored trees with the files the game ships.
export const treeFiles = () =>
  http.get('*/models/trees/:file', ({ params }) => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/trees/${params.file}`)).buffer))

// The trees' atlas decoded as one white texel, as the test browser cannot decode images.
export function serveTrees() {
  serveModels('models/trees/')
  server.use(treeFiles())
  vi.spyOn(textureDecoder, 'decode').mockResolvedValue(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1))
}
