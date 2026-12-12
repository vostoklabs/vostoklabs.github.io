import { defineConfig, mergeConfig } from 'vite';
import { fontsOnce, isLibraryFont } from '@vostok/fonts/vite';
import base from './vite.config';
import { OFFLINE_OVERRIDES } from '../../scripts/offline-config.mjs';

/** The keep-it-forever build. See `scripts/offline.mjs`.
 *
 *  Everything the clicker needs at runtime gets baked in: manifold's .wasm (already
 *  a data: URI by the time the worker is bundled), the geometry worker itself, the
 *  switch and block 3MF bodies, the keycap and default-clicker JSON, the whole font
 *  library its font chooser offers and the sample images. `file://` cannot fetch any of
 *  it from disk. The fonts are kept once rather than twice (`fontsOnce`, as in
 *  Laser Studio): the chooser's previews read `fonts.css` and the outlines read the files. */
export default defineConfig((env) =>
  mergeConfig(mergeConfig(typeof base === 'function' ? base(env) : base, OFFLINE_OVERRIDES), {
    plugins: [fontsOnce()],
    build: {
      assetsInlineLimit: (file: string) => !isLibraryFont(file),
    },
  }),
);
