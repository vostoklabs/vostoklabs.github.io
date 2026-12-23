// Dev only: node tools/check.mjs [id,id] [--quick] [--only=textSymbols]  Builds each gift with its defaults, its `tests`
// and values made up to be hard (longest words, every setting at each end), slices each one, and
// says what would not print. Ends with an error when anything is wrong.
import { esbuild, face, gifts, kernel, symbols, APP, CACHE, join } from './lib.mjs';
import { pathToFileURL } from 'node:url';
import { rmSync } from 'node:fs';
const ids = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : [];
const { GIFTS, buildGift } = await gifts(ids);
const f = join(CACHE, `check-${process.pid}.mjs`);
await esbuild.build({ entryPoints: [join(APP, 'src/kit/check.ts')], bundle: true, platform: 'node', format: 'esm', outfile: f, external: ['manifold-3d', 'opentype.js'], logLevel: 'error', define: { 'import.meta.env': '{}', 'import.meta.glob': 'globalThis.__noGlob' }, banner: { js: 'globalThis.__noGlob=()=>({});' } });
const { checkModel, hardValues, HARD_SYMBOLS } = await import(pathToFileURL(f).href);
rmSync(f, { force: true });
const wasm = await kernel();
const symbol = await symbols(HARD_SYMBOLS);
const quick = process.argv.includes('--quick');
let slow = [0, ''];
let wrong = 0;
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
for (const g of GIFTS) for (const [i, t] of [{}, ...(g.tests ?? []), ...(quick ? [] : hardValues(g))].entries()) {
  if (only && !(only in t)) continue;
  const at = Date.now();
  let bad = [];
  let built;
  let spent = 0;
  try { built = buildGift({ wasm, face, symbol }, g, t, (m, k) => { spent = Date.now() - at; bad = checkModel(g, m, k, g.limits); }); } catch (e) { bad = [`threw: ${e?.stack ?? e}`]; }
  const label = i ? JSON.stringify(t) : 'default';
  wrong += bad.length;
  const tri = built ? built.pieces.reduce((a, p) => a + p.bodies.reduce((s, b) => s + b.indices.length / 3, 0), 0) : 0;
  if (spent > slow[0]) slow = [spent, `${g.id} ${label}`];
  console.log(`${bad.length ? 'WRONG' : built?.problems.length ? 'stops' : 'ok   '} ${g.id} ${label} ${spent} ms ${Math.round(tri / 1000)}k triangles${built?.problems.length ? ' | stops: ' + built.problems.join('; ') : ''}`);
  for (const b of bad) console.log('      -', b);
}
console.log(wrong ? `${wrong} things wrong` : 'everything prints', '| slowest build', slow.join(' ms '));
process.exitCode = wrong ? 1 : 0;
