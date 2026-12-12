import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config.js';
import { OFFLINE_OVERRIDES } from '../../scripts/offline-config.mjs';

/** The keep-it-forever single-file build. See `scripts/offline.mjs`.
 *
 *  Everything the keycap needs at runtime is baked in: manifold's .wasm, every cap mesh under
 *  `public/keycaps/`, the icons, the shine-through guide and the font library its font chooser
 *  offers. No worker: the carve runs on the page. The faces go in once as they are: the app
 *  declares them with `installFontFaces` from the same files the outlines read, and never
 *  imports `fonts.css`, so the shared overrides inline each face a single time. */
export default defineConfig((env) => mergeConfig(typeof base === 'function' ? base(env) : base, OFFLINE_OVERRIDES));
