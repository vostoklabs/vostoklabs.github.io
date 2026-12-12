import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config';
import { OFFLINE_OVERRIDES } from '../../scripts/offline-config.mjs';

/** The keep-it-forever single-file build. See `scripts/offline.mjs`.
 *
 *  Everything Pegboard Studio needs at runtime is baked in: manifold's .wasm inside the geometry
 *  worker and the kit's UI font. The pictures are drawn on the page, so there are none to carry.
 *  No font library: nothing here sets text. */
export default defineConfig((env) => mergeConfig(typeof base === 'function' ? base(env) : base, OFFLINE_OVERRIDES));
