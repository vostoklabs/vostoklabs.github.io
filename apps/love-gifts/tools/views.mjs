// Dev only: node tools/views.mjs [id,id]  The views each gift offers and what its status line says,
// opened and with every switch and pick turned the other way.
import { esbuild, face, gifts, kernel, APP, CACHE, join } from './lib.mjs';
import { pathToFileURL } from 'node:url';
import { rmSync } from 'node:fs';
const { GIFTS, buildGift, openingValues } = await gifts(process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : []);
const f = join(CACHE, `views-${process.pid}.mjs`);
await esbuild.build({ stdin: { contents: "export { viewsOf } from './src/scene'; export { describe } from './src/status'; export { layOnPlates } from './src/plate';", resolveDir: APP, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: f, external: ['manifold-3d', 'opentype.js'], logLevel: 'error', loader: { '.css': 'empty', '.svg': 'text', '.woff2': 'empty' }, define: { 'import.meta.env': '{}', 'import.meta.glob': 'globalThis.__noGlob' }, banner: { js: 'globalThis.__noGlob=()=>({});' } });
const m = await import(pathToFileURL(f).href);
rmSync(f, { force: true });
const wasm = await kernel();
for (const g of GIFTS) {
  const flips = g.settings.flatMap((s) => (s.kind === 'switch' ? [{ [s.key]: !g.defaults[s.key] }] : s.kind === 'pick' ? s.options.slice(1).map((o) => ({ [s.key]: o.id })) : s.kind === 'ring' ? [{ ring: 'none' }] : []));
  for (const t of [{}, ...flips]) {
    const v = { ...openingValues(g), ...t };
    const b = { sets: [buildGift({ wasm, face }, g, v)] };
    const { laid } = m.layOnPlates(b.sets, [256, 256], (s) => String(v[s]));
    console.log(g.id, JSON.stringify(t), '|', m.viewsOf(g, b, laid).map((x) => x.label).join(' / '), '|', m.describe(g, [v], b, laid, {}, (s) => String(v[s])));
  }
}
