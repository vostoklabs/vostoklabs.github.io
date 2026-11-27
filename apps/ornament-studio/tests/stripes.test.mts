// The two-colour body held to its rules:
//   - split by the stripes, the body's two parts add back up to it, with nothing lost or doubled;
//   - each part is closed and the stripes are about half of the body below the shoulder;
//   - the stripes stop at the shoulder: the neck is all the body's colour;
//   - they turn as asked: a stripe's middle is `twist` further round at the shoulder than at the foot;
//   - a stripe about 9 mm wide at the widest point, 3 to 16 of them;
//   - no heap growth;
//   - through the app's own path: the first screen, the Icicle printed on its neck and the Lattice in
//     two closed colours on the plate, the preview striped too; none in One colour mode, in the body's
//     own colour or on the jingle bell; a bad saved look loads as Plain.
//
// Run from apps/ornament-studio:
//   npx esbuild tests/stripes.test.mts --bundle --platform=node --format=esm --external:manifold-3d --outfile=node_modules/.cache/stripes.test.mjs --log-level=error && node node_modules/.cache/stripes.test.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import { bodyMesh, bodyOutline, bodySolid, RELIEF_DEFAULTS, type BodyStyle } from '@vostok/turned';
import { splitStripes, stripeCount, stripeRegion, STRIPES } from '../src/geometry/stripes';
import { DEFAULT_SETTINGS, coerceSettings, type OrnamentSettings } from '../src/state';
import { prepare, requestOf } from '../src/prepare';
import { buildBauble, type BuildResult } from '../src/geometry/build';
import type { Face } from '../src/words';

/** What prints of the whole body, both colours: the sum the build shares out. */
const printedOf = (r: BuildResult) => r.body.printed + (r.stripes?.printed ?? 0);

const ROOT = join(process.cwd(), '../..');
const heaps = captureHeaps();
const Module = (await import(pathToFileURL(join(ROOT, 'packages/manifold-noeval/manifold.js')).href)).default;
const wasm = await Module();
wasm.setup();
const heap = heaps[heaps.length - 1];

let failures = 0;
let checks = 0;
const check = (ok: boolean, what: string) => {
  checks++;
  if (!ok) failures++;
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};

/** The stripes' share of a slice z0..z1 of a solid, by volume. */
function shareIn(stripes: any, plain: any, z0: number, z1: number): number {
  const slab = wasm.Manifold.cube([400, 400, z1 - z0]).translate([-200, -200, z0]);
  const a = stripes.intersect(slab);
  const b = plain.intersect(slab);
  const s = a.volume() / (a.volume() + b.volume());
  for (const m of [slab, a, b]) m.delete();
  return s;
}

/** How far, degrees, the region's stripes at height z lie from where a twist of `twist` over
 *  `height` puts them (the first one's middle at (90 / count)° at the foot, turning clockwise
 *  looking down): the least over the stripes of each one's middle against the nearest wanted. */
function twistError(region: any, z: number, count: number, twist: number, height: number): number {
  const cs = region.slice(z);
  const polys = cs.toPolygons();
  cs.delete();
  const period = 360 / count;
  const want = 90 / count - (twist * z) / height;
  let worst = 0;
  for (const ring of polys) {
    let x = 0;
    let y = 0;
    for (const p of ring) {
      x += p[0];
      y += p[1];
    }
    const a = (Math.atan2(y, x) * 180) / Math.PI;
    const d = ((((a - want) % period) + 1.5 * period) % period) - period / 2;
    worst = Math.max(worst, Math.abs(d));
  }
  return polys.length === count ? worst : Infinity;
}

const run = (style: BodyStyle, size: number) => {
  const outline = bodyOutline({ style, size });
  const mesh = bodyMesh(outline, 'coarse');
  const body = bodySolid(wasm, mesh);
  const count = stripeCount(outline.maxR);
  const region = stripeRegion(wasm, { count, twist: STRIPES.twist, height: outline.neckStart, radius: outline.maxR + 5 });
  const { plain, stripes } = splitStripes(body, region);
  const v = body.volume();
  const sum = plain.volume() + stripes.volume();
  check(Math.abs(sum - v) < 1e-3 * v, `${style} ${size}: the two parts add up to the body (${sum.toFixed(1)} of ${v.toFixed(1)} mm³)`);
  check(plain.status() === 'NoError' && stripes.status() === 'NoError' && !plain.isEmpty() && !stripes.isEmpty(), `${style} ${size}: both parts are closed solids`);
  const below = shareIn(stripes, plain, 3, outline.neckStart - 1);
  check(below > 0.4 && below < 0.6, `${style} ${size}: the stripes are about half the wall below the shoulder (${(100 * below).toFixed(0)} %)`);
  const neck = shareIn(stripes, plain, outline.neckStart + 0.5, outline.height);
  check(neck === 0, `${style} ${size}: the neck is the body's colour (${(100 * neck).toFixed(1)} % stripes)`);
  // Every stripe where the twist puts it, at the foot, half way and just under the shoulder.
  const off = Math.max(...[0.5, outline.neckStart / 2, outline.neckStart - 0.5].map((z) => twistError(region, z, count, STRIPES.twist, outline.neckStart)));
  check(off < 0.5, `${style} ${size}: the ${count} stripes turn ${STRIPES.twist}° from the foot to the shoulder (off by ${off.toFixed(2)}°)`);
  for (const m of [body, region, plain, stripes]) m.delete();
  return count;
};

const n70 = run('classic', 70);
check(Math.abs((2 * Math.PI * 35) / (2 * n70) - STRIPES.widthAtWaist) < 1.5, `a Classic 70 gets ${n70} stripes, each about ${STRIPES.widthAtWaist} mm wide`);
run('classic', 50);
run('tree', 70);
run('icicle', 90);
const n120 = run('classic', 120);
check(n120 <= STRIPES.countMax && stripeCount(5) === STRIPES.countMin, `stripes held to ${STRIPES.countMin}–${STRIPES.countMax} (120 mm: ${n120})`);

// No heap growth: the same build again leaves the heap where it was.
const before = heapInUse(heap);
run('classic', 70);
const after = heapInUse(heap);
check(after - before < 256 * 1024, `no heap growth (${((after - before) / 1024).toFixed(0)} KB)`);

// Through the app's own path (prepare → requestOf → buildBauble): the first screen in stripes, the
// Icicle that prints on its neck, a smooth Classic in one colour mode and the jingle bell.
const FONTS_PKG = join(ROOT, 'packages/fonts');
const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
const file = readFileSync(join(FONTS_PKG, 'src/fonts', `${DEFAULT_SETTINGS.font}.ttf`));
const face: Face = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const supports = (text: string) => [...text].every((ch) => /\s/.test(ch) || face.charToGlyph(ch).index !== 0);
const NO_SEEDS = { body: '', hanger: '' };
const built = (over: Partial<OrnamentSettings>, resolution: 'coarse' | 'full' = 'full') => {
  const s: OrnamentSettings = { ...DEFAULT_SETTINGS, bodyLook: 'stripes', ...over };
  const prep = prepare(s, face, supports);
  return { s, req: requestOf(s, prep, NO_SEEDS), r: buildBauble(wasm, { ...requestOf(s, prep, NO_SEEDS), resolution }) };
};
const one = (m: { vertProperties: Float32Array; triVerts: Uint32Array }) => {
  const solid = wasm.Manifold.ofMesh(new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }));
  const ok = solid.status() === 'NoError' && !solid.isEmpty();
  const parts = ok ? solid.decompose() : [];
  const n = parts.length;
  for (const p of parts) p.delete();
  solid.delete();
  return ok ? n : 0;
};
for (const [label, over] of [
  ['first screen (Classic 70, Ridges, words)', {}],
  ['Icicle 90 on its neck', { style: 'icicle', size: 90 } as Partial<OrnamentSettings>],
  ['Lattice', { pattern: 'cage', ...RELIEF_DEFAULTS.cage } as Partial<OrnamentSettings>],
] as const) {
  const { req, r } = built(over);
  const st = r.stripes;
  check(!!req.stripes && !!st, `${label}: asked for and built in two colours`);
  if (!st) continue;
  check(one(r.body) >= 1 && one(st) >= 1, `${label}: both colours are closed solids`);
  const share = st.volume / (st.volume + r.body.volume);
  check(share > 0.3 && share < 0.6, `${label}: the stripes are ${(100 * share).toFixed(0)} % of the body`);
  check(st.printed > 0 && Math.abs(st.printed / printedOf(r) - share) < 1e-6, `${label}: what prints is shared between the colours by volume`);
  check(st.zMin >= -1e-6 && r.body.zMin >= -1e-6 && Math.abs(Math.min(st.zMin, r.body.zMin)) < 1e-3, `${label}: both stand on the plate as they print`);
  const coarse = built(over, 'coarse').r;
  check(!!coarse.stripes && coarse.stripes.volume > 0 && coarse.body.volume > 0, `${label}: the preview shows the stripes too`);
}
check(!built({ printMode: 'one' }).req.stripes, 'One colour mode: no stripes');
check(!built({ stripeColor: DEFAULT_SETTINGS.bodyColor.toUpperCase() }).req.stripes, 'stripes in the body colour: no second part');
check(!built({ style: 'sleigh-bell' }).req.stripes, 'the jingle bell: no stripes (its pieces print apart)');
check(!built({ bodyLook: 'plain' }).r.stripes, 'Plain: one colour');
check(coerceSettings({ bodyLook: 'zebra' }).bodyLook === 'plain' && coerceSettings({ stripeColor: 'red' }).stripeColor === DEFAULT_SETTINGS.stripeColor, 'a bad look or colour loads as the default');

console.log(`stripes: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
