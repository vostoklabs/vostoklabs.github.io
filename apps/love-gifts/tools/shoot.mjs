// Dev only: node tools/shoot.mjs <id>[,<id>] [key=value ...] [--views=card,top,low,plate] [--tag=x]
// Pictures of the real geometry -> tools/out/<id>.jpg (a sheet, one row a gift).
//   card  as its card shows it        top    the same from straight above
//   low   the same from low down      behind from behind     under  from below     zoom  close up
//   plate as it prints                <view> any view it has (open, closed, together, back = turned over)
// Colours: pair=night. Every other key=value goes to the gift as a setting or its words (\\n breaks a line).
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { face, gifts, kernel, symbols, APP, join } from './lib.mjs';
import { GROUND, cardViewOf } from './look.mjs';
import { partsOf, render } from './render.mjs';
const [ids = '', ...rest] = process.argv.slice(2);
const flags = Object.fromEntries(rest.filter((x) => x.startsWith('--')).map((x) => x.slice(2).split('=')));
const vals = Object.fromEntries(rest.filter((x) => !x.startsWith('--')).map((x) => { const i = x.indexOf('='); const v = x.slice(i + 1); return [x.slice(0, i), /^(true|false)$/.test(v) ? v === 'true' : /^-?[\d.]+$/.test(v) ? +v : v.replace(/\\n/g, '\n')]; }));
const OUT = join(APP, 'tools', 'out');
mkdirSync(OUT, { recursive: true });
const { GIFTS, PAIRS, buildGift, openingValues } = await gifts(!ids || ids === 'all' ? [] : ids.split(','));
const one = { a: '#c8102e', b: '#c8102e', c: '#c8102e' };
const wasm = await kernel();
const symbol = await symbols(String(vals.symbol).includes(':') ? [vals.symbol] : []);
const shots = {};
const views = (flags.views ?? 'card,top,low,plate').split(',');
const tag = flags.tag ? `-${flags.tag}` : '';
for (const g of GIFTS) {
  const t = Date.now();
  const { pair, ...set } = vals;
  const v = { ...openingValues(g), ...(pair ? Object.fromEntries(g.slots.map((s, i) => [s.key, Object.values({ ...(PAIRS[pair] ?? one), id: 0, label: 0 }).filter(Boolean)[i]])) : {}), ...set };
  const built = buildGift({ wasm, face, symbol }, g, v);
  console.log(g.id, `${Date.now() - t} ms`, built.pieces.slice(0, 6).map((p) => `${p.id} ${p.max.map((m, i) => (m - p.min[i]).toFixed(1)).join('x')}`).join(' | '), [...built.problems.map((x) => `STOPS: ${x}`), built.size, built.note].filter(Boolean).join(' · '));
  const S = +(flags.size ?? 640);
  const base = { w: S, h: S, bg: flags.bg ?? GROUND[pair ?? g.pair] ?? '#f3dedd', n: +(flags.n ?? 60), fill: 0.84 };
  const look = flags.look ? flags.look.split(',').map(Number) : g.look ?? [-0.25, -1.1, 1.75];
  const card = cardViewOf(g, built);
  const at = (dir, view = card, more = {}) => ({ ...base, dir, parts: partsOf(built, v, view), ...more });
  const all = {
    card: () => at(look), top: () => at([0, -0.001, 1]), low: () => at([0.9, -1.2, 0.45]), behind: () => at([0.5, 1.2, 0.7]),
    under: () => at([0.2, -0.6, -1], card, { floor: false }), zoom: () => at(look, card, { fill: 1.9 }), plate: () => at([0, -0.9, 1.2], 'plate'),
  };
  for (const n of views) shots[`${g.id}${tag}.${n}`] = (all[n] ?? (() => at(look, n)))();
}
const t = Date.now();
await render(shots, (n) => join(OUT, `${n}.png`));
console.log(Object.keys(shots).length, 'pictures', Date.now() - t, 'ms');
if (flags.sheet !== '0') execFileSync('python', [join(APP, 'tools/sheet.py'), OUT, tag, views.join(','), ...GIFTS.map((g) => g.id)], { stdio: 'inherit' });
