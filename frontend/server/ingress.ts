import { existsSync, readFileSync } from 'node:fs'
import { createServer as createHttpServer, type IncomingMessage } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import type { Plugin } from 'vite'

export const INGRESS_HEADER = 'x-garden-ingress'

export interface IngressOptions {
  // The listener published on the laptop's loopback only.
  laptopPort: number
  // The listener published to the home network, served over HTTPS when the certificate exists.
  networkPort: number
  // Where the backend writes the server certificate, its key and the laptop secret at start-up.
  dir: string
  // Plain HTTP on the network listener, for tests that check the stamping without certificates.
  plainNetwork?: boolean
}

// Docker Desktop hides client addresses, so the backend cannot tell the laptop from a phone. This plugin replaces
// the ingress header on every request, before Vite's proxy copies the request's headers: a request accepted by the
// laptop listener carries the backend's secret, and every other request, whatever it sent, is marked "lan".
export function stamp(request: IncomingMessage, laptopPort: number, secret: string | undefined) {
  request.headers[INGRESS_HEADER] =
    secret !== undefined && request.socket.localPort === laptopPort ? `local ${secret}` : 'lan'
}

export function ingress({ laptopPort, networkPort, dir, plainNetwork = false }: IngressOptions): Plugin {
  return {
    name: 'garden-ingress',
    apply: 'serve',
    configureServer(server) {
      const { httpServer } = server
      if (!httpServer) return
      const file = (name: string) => `${dir}/${name}`
      const secret = existsSync(file('ingress-secret')) ? readFileSync(file('ingress-secret'), 'utf8').trim() : undefined
      if (secret === undefined) server.config.logger.warn('[ingress] no laptop secret yet: every request is "lan"')
      server.middlewares.use((request, _response, next) => {
        stamp(request, laptopPort, secret)
        next()
      })
      const tls = existsSync(file('server.crt')) && existsSync(file('server.key'))
      if (!tls && !plainNetwork) {
        server.config.logger.warn('[ingress] no certificate yet: the network listener stays closed')
        return
      }
      const network = plainNetwork
        ? createHttpServer(server.middlewares)
        : createHttpsServer({ cert: readFileSync(file('server.crt')), key: readFileSync(file('server.key')) }, server.middlewares)
      network.on('upgrade', (request, socket, head) => httpServer.emit('upgrade', request, socket, head))
      httpServer.once('listening', () => network.listen(networkPort, '0.0.0.0'))
      httpServer.once('close', () => network.close())
    },
  }
}
