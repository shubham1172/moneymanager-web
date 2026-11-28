import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // Recharts makes up most of the main bundle; sql.js is loaded lazily on first import.
    chunkSizeWarningLimit: 1000,
  },
})
