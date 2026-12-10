import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // Relative asset paths, so the build works under /travelplanner/ on GitHub Pages too.
  base: './',
  server: {
    // Vite 8 forwards the browser console to the terminal. Errors only: per-frame warnings once
    // filled the dev server log with 5 GB.
    forwardConsole: { logLevels: ['error'], unhandledErrors: true },
  },
})
