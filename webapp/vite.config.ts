import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: path.resolve(import.meta.dirname, '../src/mmimm/static'),
    emptyOutDir: true,
  },
  server: {
    proxy: { '/api': process.env.WEBAPP_BACKEND_URL ?? 'http://localhost:8000' },
  },
})
