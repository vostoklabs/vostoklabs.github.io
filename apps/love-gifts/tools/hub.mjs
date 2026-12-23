// Dev only: node tools/hub.mjs [<scene>,…] [--draft] [--sizes=<id>,…]
// The hub's pictures of this app: several gifts on one table, each built for real and at its true
// size beside the others. Writes the card's picture, the installed app's icons and the product
// page's gallery.
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { face, gifts, kernel, symbols, APP, ROOT, join } from './lib.mjs';
import { partsOf, render } from './render.mjs';

const args = process.argv.slice(2);
const draft = args.includes('--draft');
const sizes = args.find((a) => a.startsWith('--sizes='))?.slice(8).split(',');
const only = args.find((a) => !a.startsWith('--'))?.split(',');

// One gift on the table: [id, view, x, y, turn in degrees, colour pair, its own values].
const SCENES = JSON.parse(readFileSync(join(APP, 'tools/hub-scenes.json'), 'utf8'));

const names = Object.keys(SCENES).filter((n) => !only || only.includes(n));
const ids = sizes ?? [...new Set(names.flatMap((n) => SCENES[n].table.map(([id]) => id)))];
const { GIFTS, PAIRS, buildGift, openingValues } = await gifts(ids);
const wasm = await kernel();
const symbol = await symbols([]);

const at = (m, x, y, z) => (m ? [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]] : [x, y, z]);
const floats = (s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
/** The box round a gift's parts as a view shows them. */
function boxOf(parts) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    const f = floats(p.p);
    for (let i = 0; i < f.length; i += 3) at(p.m, f[i], f[i + 1], f[i + 2]).forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
  }
  return { lo, hi };
}
/** A gift's parts turned about its middle, set down on the table with that middle at x, y. */
function put([id, view, x, y, turn = 0, pair, set = {}]) {
  const g = GIFTS.find((q) => q.id === id);
  if (!g) throw new Error(`no gift ${id}`);
  const colours = pair ? Object.fromEntries(g.slots.map((s, i) => [s.key, [PAIRS[pair].a, PAIRS[pair].b, PAIRS[pair].c][i]])) : {};
  const v = { ...openingValues(g), ...colours, ...set };
  const built = buildGift({ wasm, face, symbol }, g, v);
  if (built.problems.length) throw new Error(`${id}: ${built.problems.join(' ')}`);
  const parts = partsOf(built, v, view);
  const { lo, hi } = boxOf(parts);
  const a = (turn * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const mx = (lo[0] + hi[0]) / 2;
  const my = (lo[1] + hi[1]) / 2;
  for (const p of parts) {
    const m = p.m ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
    const r = (k, o) => c * m[k] - s * m[4 + k] + o;
    const u = (k, o) => s * m[k] + c * m[4 + k] + o;
    p.m = [r(0, 0), r(1, 0), r(2, 0), r(3, x - c * mx + s * my), u(0, 0), u(1, 0), u(2, 0), u(3, y - s * mx - c * my), m[8], m[9], m[10], m[11] - lo[2]];
  }
  return { parts, size: hi.map((h, i) => +(h - lo[i]).toFixed(0)) };
}
if (sizes) {
  for (const g of GIFTS) for (const view of ['card', ...(g.views ?? []).map((q) => q.id)]) console.log(g.id, view, put([g.id, view, 0, 0]).size.join(' x '));
  process.exit(0);
}
const OUT = join(APP, 'tools', 'out');
mkdirSync(OUT, { recursive: true });
const shots = {};
for (const n of names) {
  const { table, dir, bg, fill = 0.9 } = SCENES[n];
  const h = draft ? 600 : 1500;
  shots[n] = { w: n === 'icon' ? h : (h * 4) / 3, h, bg, n: draft ? 50 : 120, fill, dir, parts: table.flatMap((t) => put(t).parts) };
}
const failed = await render(shots, (n) => join(OUT, `hub-${n}.png`), 280000);
if (failed.length) process.exit(1);
if (draft) process.exit(0);
const sharp = createRequire(join(ROOT, 'apps/hub/package.json'))('sharp');
const hub = join(ROOT, 'apps/hub/public');
mkdirSync(join(hub, 'media/love-gifts'), { recursive: true });
for (const n of names) {
  const file = join(OUT, `hub-${n}.png`);
  if (n === 'icon') {
    for (const size of [192, 512]) await sharp(file).resize(size, size).png({ compressionLevel: 9 }).toFile(join(hub, `app-icons/love-gifts-${size}.png`));
    continue;
  }
  const picture = sharp(file).resize(1200, 900);
  if (n === 'card') await picture.png({ compressionLevel: 9 }).toFile(join(hub, 'thumbs/love-gifts.png'));
  else await picture.jpeg({ quality: 88, mozjpeg: true }).toFile(join(hub, `media/love-gifts/${n}.jpg`));
}
