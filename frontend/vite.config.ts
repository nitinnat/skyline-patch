import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { createLogger } from 'vite'
import { defineConfig } from 'vitest/config'
import { ingress } from './server/ingress'
import { plantModels } from './server/plantModels'
import { redactQueries } from './server/redact'

// Beside this file, wherever the build is started from.
const PLANT_MODELS = fileURLToPath(new URL('public/models/plants', import.meta.url))

export default defineConfig({
  // Not VITE_-prefixed, which would hand the path to the browser in import.meta.env.
  cacheDir: process.env.FRONTEND_CACHE_DIR,
  customLogger: redactQueries(createLogger()),
  plugins: [react(), tailwindcss(), ingress({ laptopPort: 5173, networkPort: 5174, dir: '/secrets' }), plantModels(PLANT_MODELS)],
  build: {
    // three.js is one large chunk that only the 3D views load, and the app shell is over the default limit too.
    chunkSizeWarningLimit: 750,
  },
  server: {
    allowedHosts: ['.local'],
    // The object form keeps the browser's Host header, which the backend checks against its allowlist and Origin.
    proxy: {
      '/api': { target: 'http://backend:8000' },
      '/media': { target: 'http://backend:8000' },
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'app', include: ['src/**/*.test.{ts,tsx}'], environment: 'jsdom', setupFiles: './src/test/setup.ts' },
      },
      { extends: true, test: { name: 'server', include: ['server/**/*.test.ts'], environment: 'node' } },
    ],
  },
})
