import { defineConfig, mergeConfig } from 'vite';
import { fontsOnce, isLibraryFont } from '@vostok/fonts/vite';
import base from './vite.config';
import { OFFLINE_OVERRIDES } from '../../scripts/offline-config.mjs';

/** The keep-it-forever single-file build. See `scripts/offline.mjs`.
 *
 *  Laser Studio is the one app whose product IS the font library: the picker needs every one
 *  of the 242 faces, so `keepOnlyFonts` is not an option. `fontsOnce` keeps each face in the
 *  page once rather than twice (see `@vostok/fonts/vite`). Everything else (the manifold .wasm
 *  inside the worker, the kit's UI font, icons) stays inlined as the shared overrides say —
 *  the worker runs from a Blob and cannot fetch a path. */
export default defineConfig((env) =>
  mergeConfig(mergeConfig(typeof base === 'function' ? base(env) : base, OFFLINE_OVERRIDES), {
    plugins: [fontsOnce()],
    build: {
      // Inline everything except the font library (see above).
      assetsInlineLimit: (file: string) => !isLibraryFont(file),
    },
  }),
);
