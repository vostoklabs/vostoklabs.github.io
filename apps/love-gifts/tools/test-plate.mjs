// Dev only: node tools/test-plate.mjs <out.3mf> : one file for a test print of the
// fits: every joint, lid, hinge, socket and moving part, as it opens. The puzzle joint comes at all
// three fits, and the words on a piece say which. All in one filament, but
// for the song: a phone needs its two colours. Prints what is on each
// plate.
import { pathToFileURL } from 'node:url';
import { rmSync } from 'node:fs';
import { APP, CACHE, esbuild, face, gifts, join, kernel, writeFileSync } from './lib.mjs';
const ONE_COLOUR = '#c8102e';
const FITS = ['loose', 'normal', 'tight'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/** What to print: a gift, the values it opens with changed so, and the fits; Normal when none are named. */
const PLAN = [
  ['puzzle-heart', (f) => ({ size: 50, you: cap(f), them: cap(f) }), FITS],
  ['pocket-hug', () => ({})],
  ['heart-clicker', () => ({})],
  ['name-clicker', () => ({ name: 'M' })],
  ['fidget-heart', () => ({})],
  ['ring-box', () => ({})],
  ['keychain-box', () => ({})],
  ['heart-box', () => ({ size: 70, height: 25 })],
  ['bow-box', () => ({})],
  ['open-heart', () => ({ size: 75, height: 28 })],
  ['story-book', () => ({})],
  ['matchbox', () => ({})],
  ['gift-card', () => ({})],
  ['love-you-more', () => ({})],
  ['naughty-pass', () => ({})],
  ['little-sign', () => ({})],
  ['names-heart', () => ({ size: 80 })],
  ['our-song', () => ({ link: 'https://example.com/our-song' })],
];
const { GIFTS, buildGift, openingValues } = await gifts(PLAN.map(([id]) => id));
const file = join(CACHE, `plate-${process.pid}.mjs`);
await esbuild.build({ stdin: { contents: `export { layOut } from './src/plate'; export { fileParts } from './src/file'; export { buildThreeMF, estimatePrint } from '@vostok/export';`, resolveDir: APP, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: file, logLevel: 'error', loader: { '.css': 'empty' }, external: ['manifold-3d'], define: { 'import.meta.env': '{}', 'import.meta.glob': 'globalThis.__noGlob' }, banner: { js: 'globalThis.__noGlob=()=>({});' } });
const { layOut, fileParts, buildThreeMF, estimatePrint } = await import(pathToFileURL(file).href);
rmSync(file, { force: true });
const wasm = await kernel();
const sets = [];
const names = [];
const colours = [];
for (const [id, change, only] of PLAN) {
  const g = GIFTS.find((x) => x.id === id);
  const fits = g.settings.some((s) => s.kind === 'fit') ? (only ?? ['normal']) : [''];
  for (const fit of fits) {
    const given = change(fit || 'normal');
    for (const key of Object.keys(given)) if (!['size', 'height'].includes(key) && !g.words.some((w) => w.key === key)) throw new Error(`${id} has no field ${key}: ${g.words.map((w) => w.key)}`);
    const v = { ...openingValues(g), ...given, ...(fit ? { fit } : {}), ...(g.contrast ? {} : Object.fromEntries(g.slots.map((s) => [s.key, ONE_COLOUR]))) };
    const b = buildGift({ wasm, face, symbol: () => null }, g, v);
    if (b.problems.length) throw new Error(`${id} ${fit}: ${b.problems.join(' ')}`);
    sets.push({ ...b, pieces: b.pieces.map((p) => ({ ...p, name: [g.name, fit && cap(fit), p.name].filter(Boolean).join(' · ') })) });
    for (const p of b.pieces) { names.push(`${g.name}${fit ? ` · ${cap(fit)}` : ''}`); colours.push(v); }
  }
}
const A1 = [256, 256];
const colour = (slot, piece) => String(colours[piece][slot]);
const laid = layOut(sets, A1, colour);
if (laid.tooBig) throw new Error(`too big: ${laid.tooBig.name}`);
const parts = fileParts({ sets }, laid, colour);
writeFileSync(process.argv[2], buildThreeMF(parts, { title: 'Love gifts, fit test', generator: 'love-gifts', application: 'Vostok Labs Love Gift Studio', plateSize: A1 }));
const volume = ({ positions: p, indices: t }) => { let v = 0; for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3]; v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6; } return v; };
for (let n = 0; n < laid.plates; n++) {
  const on = parts.filter((p) => (p.plate ?? 1) === n + 1).map((p) => { const z = [...p.positions].filter((_, i) => i % 3 === 2); return { colour: p.color.join(), volume: volume(p), zMin: z.reduce((a, b) => Math.min(a, b)), zMax: z.reduce((a, b) => Math.max(a, b)) }; });
  const e = estimatePrint(on);
  console.log(`Plate ${n + 1} (about ${(e.seconds[1] / 3600).toFixed(1)} h, ${Math.round(e.grams)} g): ${[...new Set(names.filter((_, i) => laid.at[i].plate === n))].join(', ')}`);
}
