import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // three.js is one chunk of about 700 kB that only the 3D views load; the app shell is about 600 kB.
    chunkSizeWarningLimit: 750,
  },
  server: {
    proxy: {
      '/api': 'http://backend:8000',
      '/media': 'http://backend:8000',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
})
