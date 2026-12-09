import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { makerlabSeam, makerworldBuildId } from '@vostok/export/vite';

// The solids are built by manifold-3d in a worker. Its npm glue builds functions with
// `new Function()`, which a strict content policy refuses, so both the glue and its .wasm come
// from the shelf's rebuild in packages/manifold-noeval (the npm package still supplies the types).
const NOEVAL = resolve(__dirname, '../../packages/manifold-noeval');

export default defineConfig(({ mode }) => {
  // `--mode makerworld` is the app as it runs inside MakerLab: the host glue behind
  // `virtual:makerlab` (the shelf's seam; a stand-in that answers nothing in every other build),
  // its build id in the provenance mark, and a folder of its own, never `dist/`, which is what a
  // deploy publishes.
  const makerworld = mode === 'makerworld';
  return {
    // Relative, so the static build runs under any path it is served from.
    base: './',
    plugins: [makerlabSeam(makerworld, __dirname)],
    ...(makerworld ? { define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(makerworldBuildId(__dirname)) } } : {}),
    worker: { format: 'es' },
    // Nothing under tests/ or in the MakerLab build's folder may stop the dev server's watcher:
    // `pack:mw` rewrites dist-mw/ while a dev server runs.
    server: { watch: { ignored: ['**/tests/**', '**/dist-mw/**'] } },
    build: { target: 'es2022', ...(makerworld ? { outDir: 'dist-mw', assetsInlineLimit: 0 } : {}) },
    optimizeDeps: { exclude: ['manifold-3d'] },
    resolve: {
      alias: [
        // The subpath first, so `manifold-3d/manifold.wasm?url` finds the rebuilt .wasm.
        { find: /^manifold-3d\//, replacement: NOEVAL + '/' },
        { find: /^manifold-3d$/, replacement: NOEVAL + '/manifold.js' },
      ],
    },
  };
});
