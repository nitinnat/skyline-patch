import { existsSync, readFileSync, unwatchFile, watchFile } from 'node:fs'
import { createServer as createHttpServer, type IncomingMessage, type Server } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import type { Plugin } from 'vite'

export const INGRESS_HEADER = 'x-garden-ingress'
const CHECK_MS = 30_000

export interface IngressOptions {
  // The listener published on the laptop's loopback only.
  laptopPort: number
  // The listener published to the home network, served over HTTPS when the certificate exists.
  networkPort: number
  // Where the backend publishes the server certificate, its key and the laptop secret. The CA's key is not here.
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

const readSecret = (dir: string) =>
  existsSync(`${dir}/ingress-secret`) ? readFileSync(`${dir}/ingress-secret`, 'utf8').trim() : undefined

const readPair = (dir: string) => ({ cert: readFileSync(`${dir}/server.crt`), key: readFileSync(`${dir}/server.key`) })

// The backend renews the certificate while everything runs, publishing the key before the certificate, so a
// running server follows the certificate file and swaps in the new pair, keeping the old one if the swap fails.
export function follow(path: string, onChange: () => void, intervalMs = CHECK_MS) {
  watchFile(path, { interval: intervalMs }, (current, previous) => {
    if (current.mtimeMs !== previous.mtimeMs) onChange()
  })
  return () => unwatchFile(path)
}

export function ingress({ laptopPort, networkPort, dir, plainNetwork = false }: IngressOptions): Plugin {
  return {
    name: 'garden-ingress',
    apply: 'serve',
    configureServer(server) {
      const { httpServer } = server
      if (!httpServer) return
      const { logger } = server.config
      let secret = readSecret(dir)
      if (secret === undefined) logger.warn('[ingress] no laptop secret yet: every request is "lan"')
      httpServer.once(
        'close',
        follow(`${dir}/ingress-secret`, () => {
          secret = readSecret(dir)
        }),
      )
      server.middlewares.use((request, _response, next) => {
        stamp(request, laptopPort, secret)
        next()
      })
      const listen = (network: Server) => {
        network.on('upgrade', (request, socket, head) => httpServer.emit('upgrade', request, socket, head))
        httpServer.once('listening', () => network.listen(networkPort, '0.0.0.0'))
        httpServer.once('close', () => network.close())
      }
      if (plainNetwork) return listen(createHttpServer(server.middlewares))
      if (!existsSync(`${dir}/server.crt`) || !existsSync(`${dir}/server.key`)) {
        logger.warn('[ingress] no certificate yet: the network listener stays closed')
        return
      }
      const network = createHttpsServer(readPair(dir), server.middlewares)
      httpServer.once(
        'close',
        follow(`${dir}/server.crt`, () => {
          try {
            network.setSecureContext(readPair(dir))
            logger.info('[ingress] now serving the renewed certificate')
          } catch (error) {
            logger.warn(`[ingress] kept the previous certificate: ${String(error)}`)
          }
        }),
      )
      listen(network)
    },
  }
}
