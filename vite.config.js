import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: {
    host: true,
    port: 5173,
    strictPort: true,
  },
  build: {
    // The game ships as one self-contained bundle (see build-standalone.mjs),
    // so a large single chunk is intentional.
    chunkSizeWarningLimit: 1200,
  },
});
