import { defineConfig, mergeConfig } from 'vite';
import { fontsOnce, isLibraryFont } from '@vostok/fonts/vite';
import base from './vite.config';
import { OFFLINE_OVERRIDES } from '../../scripts/offline-config.mjs';

/** The keep-it-forever single-file build. See `scripts/offline.mjs`.
 *
 *  Everything the box maker needs at runtime is baked in: manifold's .wasm inside the geometry
 *  worker, the box-type pictures, the pattern library the pattern picker loads on its first open
 *  (a dynamic import, folded into the one bundle), the symbols and the whole font library its
 *  font chooser offers, kept once rather than twice (`fontsOnce`, as in the clicker). */
export default defineConfig((env) =>
  mergeConfig(mergeConfig(typeof base === 'function' ? base(env) : base, OFFLINE_OVERRIDES), {
    plugins: [fontsOnce()],
    build: {
      assetsInlineLimit: (file: string) => !isLibraryFont(file),
    },
  }),
);
