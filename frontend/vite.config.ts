import { createServer, type IncomingMessage } from 'node:http'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin, ProxyOptions } from 'vite'
import { defineConfig } from 'vitest/config'

// Phones on the home network come in on a listener of their own, published on every interface, while the main one
// is published on the laptop's loopback only. Docker Desktop hides client addresses, so the proxy tells the backend
// which listener each request used, overwriting anything the client sent, and the backend asks phones to pair.
const NETWORK_PORT = 5174

function networkListener(): Plugin {
  return {
    name: 'network-listener',
    apply: 'serve',
    configureServer(server) {
      const { httpServer } = server
      if (!httpServer) return
      const network = createServer(server.middlewares)
      network.on('upgrade', (request, socket, head) => httpServer.emit('upgrade', request, socket, head))
      httpServer.once('listening', () => network.listen(NETWORK_PORT, '0.0.0.0'))
      httpServer.once('close', () => network.close())
    },
  }
}

const backend: ProxyOptions = {
  target: 'http://backend:8000',
  configure: (proxy) =>
    proxy.on('proxyReq', (proxyRequest, request: IncomingMessage) =>
      proxyRequest.setHeader('x-garden-ingress', request.socket.localPort === NETWORK_PORT ? 'lan' : 'local'),
    ),
}

export default defineConfig({
  plugins: [react(), tailwindcss(), networkListener()],
  build: {
    // three.js is one large chunk that only the 3D views load, and the app shell is over the default limit too.
    chunkSizeWarningLimit: 750,
  },
  server: {
    allowedHosts: ['.local'],
    proxy: {
      '/api': backend,
      '/media': backend,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
})
