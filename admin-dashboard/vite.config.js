import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The dashboard runs on its own port, separate from the food website (5173, or the next free port).
// In development, /api calls go to the dashboard's own server (server/index.js).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5180,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://localhost:3002', changeOrigin: true },
    },
  },
})
