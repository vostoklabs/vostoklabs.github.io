import { defineConfig, mergeConfig } from 'vite';
import { fontsOnce, isLibraryFont } from '@vostok/fonts/vite';
import base from './vite.config';
import { OFFLINE_OVERRIDES } from '../../scripts/offline-config.mjs';

/** The keep-it-forever single-file build. See `scripts/offline.mjs`.
 *
 *  Everything Love Gift Studio needs at runtime is baked in: manifold's .wasm and the clicker's
 *  switch and cap files inside the geometry worker, the pictures of the gifts, the symbols, and the
 *  whole font library its font chooser offers, kept once rather than twice (`fontsOnce`). */
export default defineConfig((env) =>
  mergeConfig(mergeConfig(typeof base === 'function' ? base(env) : base, OFFLINE_OVERRIDES), {
    plugins: [fontsOnce()],
    build: {
      assetsInlineLimit: (file: string) => !isLibraryFont(file),
    },
  }),
);
