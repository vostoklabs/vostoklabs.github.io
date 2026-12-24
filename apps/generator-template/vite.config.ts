import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // The build worker is a module: it can share code with the page and load wasm.
  worker: { format: 'es' },
});
