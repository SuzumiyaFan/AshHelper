import { defineConfig } from 'vite'
import { crx } from '@crxjs/vite-plugin'
import { resolve } from 'node:path'
import manifest from './manifest.json' assert { type: 'json' }

export default defineConfig({
  base: './',
  plugins: [crx({ manifest })],
  build: {
    rollupOptions: {
      input: {
        options: resolve(__dirname, 'src/options/options.html')
      }
    }
  }
})
