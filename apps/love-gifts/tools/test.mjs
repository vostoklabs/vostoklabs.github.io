// The tests, bundled for node with the font files stubbed out of the registry.
import { pathToFileURL } from 'node:url';
import { rmSync } from 'node:fs';
import { APP, CACHE, esbuild, join } from './lib.mjs';
// `node tools/test.mjs gifts`: one of them, `gifts 1/2` half of it. No name: both.
for (const name of process.argv[2] ? [process.argv[2]] : ['app', 'gifts']) {
const file = join(CACHE, `${name}-${process.pid}.test.mjs`);
await esbuild.build({
  entryPoints: [join(APP, `tests/${name}.test.mts`)], bundle: true, platform: 'node', format: 'esm', outfile: file, logLevel: 'error',
  external: ['manifold-3d'], loader: { '.css': 'empty' },
  define: { 'import.meta.env': '{}', 'import.meta.glob': 'globalThis.__noGlob' }, banner: { js: 'globalThis.__noGlob=()=>({});' },
  plugins: [{ name: 'lib', setup(b) { b.onResolve({ filter: /tools\/(lib|look)\.mjs$/ }, (a) => ({ path: pathToFileURL(join(APP, 'tools', a.path.split('/').pop())).href, external: true })); } }],
});
process.on('exit', () => rmSync(file, { force: true }));
await import(pathToFileURL(file).href);
}
