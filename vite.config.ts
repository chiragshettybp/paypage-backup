import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: false,
    host: 'localhost',
    hmr: true,
  },
  optimizeDeps: {
    // Re-run dependency pre-bundling automatically when lockfile/deps change.
    force: false,
  },
})