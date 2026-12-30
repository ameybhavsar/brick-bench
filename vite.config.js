import { defineConfig } from 'vite'

export default defineConfig({
  // Relative asset paths, so the build works from a sub-path such as
  // https://<user>.github.io/brick-bench/ as well as from a domain root.
  base: './',
  server: { port: 5183, strictPort: true },
  build: { chunkSizeWarningLimit: 900 },
})
