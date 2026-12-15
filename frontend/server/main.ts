import { serve } from './static'

const { listening } = serve({ root: '/srv/dist', dir: '/secrets', backend: 'http://backend:8000', laptopPort: 5173, networkPort: 5174 })
await listening
console.info('[ingress] serving the built game')

// As the container's first process, Node ignores these unless they are handled.
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(0))
