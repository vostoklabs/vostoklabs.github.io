// Glue-in letters split to lie flat (`glueSplit`, `glueFits`, `gluePieces`), on plain shapes laid on
// a Classic 50, where the body curves most: a bar too long to lie flat under one face is cut once,
// across, in its middle; a ring is cut through both its sides; a short bar is left whole; a bar no
// three cuts can make flat is refused, before the build and by it alike, and is still a piece to
// show; the pieces of a split bar lie flat, a cut's gap apart, every one big enough to handle.
//
// The fonts' letters are the app's suite (apps/ornament-studio/tests/glue.test.mts).
//
// Run: node packages/turned/tests/run.mjs glue
import { pathToFileURL, fileURLToPath } from 'node:url';
import { bodyOutline } from '../src/body';
import { GLUE, glueFits, gluePieces, glueSplit } from '../src/glue';
import { wrapLayout, type Ring, type WrapLayout } from '../src/wrap';

const root = fileURLToPath(new URL('../../..', import.meta.url)).split('\\').join('/');
const Module = (await import(pathToFileURL(`${root}packages/manifold-noeval/manifold.js`).href)).default;
const wasm = await Module();
wasm.setup();

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
const f2 = (x: number) => x.toFixed(2);

const outline = bodyOutline({ style: 'classic', size: 50 });

/** A rectangle w × h mm, centred on x = 0, standing on the baseline: outer ring counter-clockwise. */
const bar = (w: number, h: number): Ring => [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]];
/** A circle of radius r round (0, c), n points, counter-clockwise (or clockwise, a hole). */
const circle = (r: number, c: number, hole = false, n = 96): Ring => {
  const ring: Ring = Array.from({ length: n }, (_, k) => [r * Math.cos((2 * Math.PI * k) / n), c + r * Math.sin((2 * Math.PI * k) / n)] as [number, number]);
  return hole ? ring.reverse() : ring;
};
/** One line holding one island, laid out at its own size (cap = its height, 5 mm at least: the
 *  least the wrap core lays out). */
function layOut(island: Ring[]): WrapLayout {
  let x0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of island[0]!) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const cap = Math.max(5, y1);
  return wrapLayout(outline, { lines: [{ width: (x1 - x0) / cap, ascent: y1 / cap, descent: 0 }], cap });
}
const areaOf = (rings: Ring[]) =>
  rings.reduce((s, r) => s + r.reduce((a, [x, y], i) => a + (x * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * y) / 2, 0), 0);

// A bar 30 × 5 mm: one face would stand ~4.5 mm off its ends. One cut, across, in the middle.
{
  const island = [bar(30, 5)];
  const layout = layOut(island);
  check('bar: laid out as asked', !layout.refused && Math.abs(layout.cap - 5) < 1e-9, `cap ${layout.cap} ${layout.refused ?? ''}`);
  const line = layout.lines[0]!;
  const cuts = glueSplit(outline, line, island);
  check('bar: split by one cut', cuts?.length === 1, JSON.stringify(cuts));
  const c = cuts?.[0];
  check('bar: the cut runs across the line (the shortest), in the middle', !!c && c.axis === 0 && Math.abs(c.at) < 0.5, c ? `axis ${c.axis} at ${f2(c.at)}` : '');
  check('bar: the cut spans the bar and a little past it', !!c && c.spans.length === 1 && c.spans[0]![0] < 0 && c.spans[0]![1] > 5 && c.spans[0]![1] < 5.2, JSON.stringify(c?.spans));
  check('bar: glueFits says it glues in', glueFits(outline, layout, [[island]]));
  const plan = gluePieces(wasm, outline, layout, [[island]], { raise: 0.8 });
  check('bar: the build splits it: two pieces, none refused', plan.pieces.length === 2 && plan.refused.length === 0 && plan.split === 1, `${plan.pieces.length} pieces, refused ${JSON.stringify(plan.refused)}, split ${plan.split}`);
  check(`bar: every piece within ${GLUE.sagMax} mm`, plan.pieces.every((p) => p.sag <= GLUE.sagMax), plan.pieces.map((p) => f2(p.sag)).join(', '));
  const [a, b] = plan.pieces;
  check('bar: left piece first (reading order)', !!a && !!b && a.at[0] < b.at[0]);
  const gap = a && b ? b.box[0] - a.box[2] : NaN;
  check(`bar: the pieces ${GLUE.cut} mm apart`, Math.abs(gap - GLUE.cut) < 0.02, f2(gap));
  const kept = plan.pieces.reduce((s, p) => s + areaOf(p.rings), 0);
  check('bar: the pieces keep the bar but the gap (and the gap\'s rounded corners)', kept < 150 - 5 * GLUE.cut + 1e-6 && kept > 150 - 5 * GLUE.cut - 0.5, f2(kept));
  check('bar: each piece its own face (frames differ)', !!a && !!b && Math.abs(a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2] - 1) > 1e-4);
}

// A short bar lies flat whole: no cuts, one piece, the same as before splitting existed.
{
  const island = [bar(8, 5)];
  const layout = layOut(island);
  check('short bar: no cuts', glueSplit(outline, layout.lines[0]!, island)?.length === 0);
  const plan = gluePieces(wasm, outline, layout, [[island]], { raise: 0.8 });
  check('short bar: one piece, whole', plan.pieces.length === 1 && plan.split === 0 && plan.refused.length === 0 && plan.pieces[0]!.rings[0]!.length === 4);
}

// A ring 20 mm across (an O): no one cut will do; the first goes through both its sides, and the
// halves are cut again, three cuts in all.
{
  const island = [circle(10, 10), circle(7, 10, true)];
  const layout = layOut(island);
  const line = layout.lines[0]!;
  const cuts = glueSplit(outline, line, island);
  check('ring: split by three cuts', cuts?.length === 3, JSON.stringify(cuts?.map((c) => [c.axis, f2(c.at)])));
  check('ring: the first cut goes through both sides', !!cuts && cuts[0]!.spans.length === 2, JSON.stringify(cuts?.[0]?.spans));
  const plan = gluePieces(wasm, outline, layout, [[island]], { raise: 0.8 });
  check('ring: every piece flat, none refused', plan.refused.length === 0 && plan.pieces.every((p) => p.sag <= GLUE.sagMax), plan.pieces.map((p) => f2(p.sag)).join(', '));
  check('ring: no piece with a hole (the hole is cut open)', plan.pieces.every((p) => p.rings.length === 1));
  check('ring: glueFits agrees', glueFits(outline, layout, [[island]]));
}

// A bar 100 × 5 mm cannot be made flat by three cuts: refused before the build and by it, and
// still a piece, flagged, so it can be shown in its place.
{
  const island = [bar(100, 5)];
  const layout = layOut(island);
  check('long bar: laid out', !layout.refused, layout.refused ?? '');
  const line = layout.lines[0]!;
  const t0 = performance.now();
  check('long bar: no split will do', glueSplit(outline, line, island) === null);
  check('long bar: glueFits says no', !glueFits(outline, layout, [[island]]));
  const ms = performance.now() - t0;
  const plan = gluePieces(wasm, outline, layout, [[island]], { raise: 0.8 });
  check('long bar: the build refuses it as big', plan.refused.some((r) => r.why === 'big'));
  check('long bar: still a piece, whole and flagged', plan.pieces.length === 1 && plan.pieces[0]!.refused === 'big' && plan.split === 0);
  console.log(`long bar: found unsplittable in ${ms.toFixed(0)} ms`);
}

// A tiny dot is refused as too small, and is still a piece, flagged.
{
  const island = [circle(0.4, 0.4)];
  const layout = layOut(island);
  const plan = gluePieces(wasm, outline, layout, [[island]], { raise: 0.8 });
  check('dot: refused as small, kept flagged', plan.refused.some((r) => r.why === 'small') && plan.pieces.length === 1 && plan.pieces[0]!.refused === 'small');
}

console.log(`\nglue: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log('  FAIL ' + f);
  process.exit(1);
}
