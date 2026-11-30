import { builtinModules } from 'node:module'
import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    rollupOptions: {
      external: ['electron', 'electron/main', ...builtinModules.flatMap((m) => [m, `node:${m}`]), 'electron-updater'],
    },
  },
})
