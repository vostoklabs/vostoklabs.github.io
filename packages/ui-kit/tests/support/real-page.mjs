/*
  Run an app as it ships under node, for a test that drives its screen.

  Everything is real (the kit's controls, the fonts, the geometry) on the page in real-page.ts,
  except the WebGL viewer, which viewer.stand-in.ts takes the place of. From an app's tests/ folder:

    import { runInPage } from '../../../packages/ui-kit/tests/support/real-page.mjs';
    await runInPage(new URL('./mount.scenarios.ts', import.meta.url));

  The scenarios import `./real-page` things first and end with `finish()`, which sets the exit code.
  `replace`: more modules to swap, by the name they are imported under, each to a stand-in file.
*/
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const VIEWER = new URL('./viewer.stand-in.ts', import.meta.url);

export async function runInPage(entry, { replace = {} } = {}) {
  const file = fileURLToPath(entry);
  const cache = join(dirname(file), '..', 'node_modules', '.cache');
  mkdirSync(cache, { recursive: true });
  const outfile = join(cache, `${basename(file, '.ts')}.mjs`);
  const swaps = { '@vostok/viewer': VIEWER, ...replace };

  await build({
    entryPoints: [file],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'error',
    external: ['manifold-3d'],
    define: { 'import.meta.glob': '__viteGlob', 'import.meta.env': '{}' },
    plugins: [{
      name: 'stand-ins',
      setup(b) {
        b.onResolve({ filter: /\.css$/ }, (a) => ({ path: a.path, namespace: 'empty' }));
        b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: '', loader: 'js' }));
        b.onResolve({ filter: /.*/ }, (a) => (swaps[a.path] ? { path: fileURLToPath(swaps[a.path]) } : null));
      },
    }],
  });
  await import(pathToFileURL(outfile).href);
}
