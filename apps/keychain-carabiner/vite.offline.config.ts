import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config';
import { OFFLINE_OVERRIDES } from '../../scripts/offline-config.mjs';

/** The keep-it-forever single-file build. See `scripts/offline.mjs`.
 *
 *  Everything the set needs at runtime is baked in: manifold's .wasm, the geometry worker, the
 *  symbols' outlines and the bundled SVG shapes, which the app `fetch`es out of
 *  `public/assets/shapes/`. `file://` can fetch none of that off disk. No font library: nothing
 *  here sets text. */
export default defineConfig((env) => mergeConfig(typeof base === 'function' ? base(env) : base, OFFLINE_OVERRIDES));
