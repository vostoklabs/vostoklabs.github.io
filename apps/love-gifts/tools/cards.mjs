// Dev only: node tools/cards.mjs [<id>,...] : the pictures the page shows, taken in the studio
// from the real geometry -> public/cards/<id>.webp, and <id>.<setting>.<option>.webp for every
// choice made from pictures (a shape, a pattern, a pick), those from straight above and without the
// key ring; a pattern's from where its setting says, only the part it is on. src/cards.json lists them with what each was taken from, so a test can tell when a gift
// has moved on without its picture.
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { loadSharp } from '../../../scripts/lib/sharp.mjs';
import { APP, ROOT, face, gifts, join, kernel, readFileSync, writeFileSync } from './lib.mjs';
import { GROUND, cardKey, cardViewOf, lookOf } from './look.mjs';
import { partsOf, render } from './render.mjs';
const sharp = loadSharp(ROOT);
const ids = (process.argv[2] ?? '').split(',').filter(Boolean);
const OUT = join(APP, 'public/cards');
mkdirSync(OUT, { recursive: true });
const LIST = join(APP, 'src/cards.json');
const list = ids.length && existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) : {};
const { GIFTS, buildGift, openingValues } = await gifts(ids);
const wasm = await kernel();
const shots = {};
for (const g of GIFTS) {
  // A choice it no longer has is not listed any more.
  for (const n of Object.keys(list)) if (n === g.id || n.startsWith(`${g.id}.`)) delete list[n];
  const take = (name, set, w, h, fill, tile = false, from = g.look, near = 1, [x, y] = [0.5, 0.5]) => {
    const v = { ...openingValues(g), ...set };
    const built = buildGift({ wasm, face }, g, v);
    if (!built.pieces.length) throw new Error(`${name}: ${built.problems.join(' ')}`);
    list[name] = cardKey(v, built);
    const view = cardViewOf(g, built);
    const cut = { left: Math.round(w * (x * near - 0.5)), top: Math.round(h * (y * near - 0.5)), width: w, height: h };
    shots[name] = { w: Math.round(w * near), h: Math.round(h * near), crop: cut, bg: GROUND[g.pair] ?? GROUND.classic, n: 90, fill, dir: from ?? (tile ? [0, -0.001, 1] : lookOf(built)), parts: partsOf(tile ? { ...built, props: [] } : built, v, view) };
  };
  take(g.id, {}, 560, 560, 0.78);
  for (const s of g.settings) {
    const key = s.kind === 'shape' ? s.kind : s.kind === 'pattern' || (s.kind === 'pick' && s.pictures) ? s.key : '';
    if (key) for (const o of s.options) take(`${g.id}.${key}.${o.id}`, { [key]: o.id }, 280, 210, 0.86, true, s.look, s.near, s.at);
  }
}
const TMP = join(process.env.SCRATCH ?? tmpdir(), `lg-cards-${process.pid}`);
mkdirSync(TMP, { recursive: true });
try {
  // A few at a time, so one browser never holds the studio for long.
  const names = Object.keys(shots);
  for (let i = 0; i < names.length; i += 24) {
    const failed = await render(Object.fromEntries(names.slice(i, i + 24).map((n) => [n, shots[n]])), (n) => join(TMP, `${n}.png`));
    if (failed.length) throw new Error(`no picture of ${failed.join(', ')}`);
  }
  let bytes = 0;
  await Promise.all(Object.keys(shots).map(async (n) => {
    const { size } = await sharp(join(TMP, `${n}.png`)).extract(shots[n].crop).webp({ quality: 82, effort: 6 }).toFile(join(OUT, `${n}.webp`));
    bytes += size;
  }));
  writeFileSync(LIST, JSON.stringify(Object.fromEntries(Object.entries(list).sort(([a], [b]) => a.localeCompare(b))), null, 1) + '\n');
  console.log(`${Object.keys(shots).length} pictures, ${(bytes / 1024).toFixed(0)} KB`);
  const unused = readdirSync(OUT).filter((f) => !(f.replace('.webp', '') in list));
  if (unused.length) console.log('no longer used:', unused.join(', '));
} finally {
  rmSync(TMP, { recursive: true, force: true });
}
