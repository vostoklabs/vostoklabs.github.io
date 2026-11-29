// The flat ornament and the family tree as the worker builds them, with no browser:
//
//   - every shape at 30 / 70 / 120 on a loop: the base one closed solid, the outline one island,
//     the raised parts closed, standing on the base's top face, never in it and never past its
//     edge; the words at least the least cap, or refused in words; the loop's eye Ø 4 with 3 mm
//     of material round it; the text box inside the outline
//   - every shape with no words: closed solids, nothing to say
//   - every shape with room for words takes a name at 70 mm, and its sample words (the pictures')
//   - the tiles, the looks and the detailed list cover every shape, in the kit's colours
//   - the default words on a 70 mm round fit; a long line on a 30 mm one is refused
//   - the first twelve shapes spinning at 70 (the spinner is hidden; the later shapes were never
//     offered on it): ornament and ring closed and apart, or refused in words; the swept check
//     refuses words that would hit the ring
//   - same colour, one part; different colours, separate parts
//   - the family tree: one base, raised parts apart, the loop on the star
//   - the provenance voids buried in the base, and none without a seed
//   - the holders (Loop, Tab, Hole) on every shape and the tree: one island, the eye walled (3 mm
//     round a ring, 2.5 round a hole), a ring's eye straight over the hanging point and clear of
//     the outline, a clean join (no new slit, notch or sliver against the outline's own), nothing
//     taken but the eye; along the edge, the eye's sizes, 30 and 120 mm; raised parts off a hole
//   - under the words: the details give way to a smooth patch, or run up to 0.8 mm of them
//   - symbols: sized, turned, placed, raised in the words' part; cut to the edge, round the words
//     and a hole, with a warning; the details clear round them
//   - the words where the customer put them: moved, scaled, turned; refused off the edge, under
//     the least cap or over the hole; the 2D view's design matches the parts
//   - texts the customer added: raised in the words' part where they were put, turned, sized;
//     refused off the edge, under the face's least capitals or over the hole; giving way to the
//     words and to each other, with a warning; symbols and details clear round them; the settings
//     keep them through undo and drop junk; a new one lands clear and builds with nothing to say
//   - the file: one object, the parts named, standing on z = 0
//   - no heap growth over repeated builds; the build times
//
// Run: pnpm --filter ornament-studio test
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildThreeMF, type ExportPart } from '@vostok/export';
import { ringsOf } from '@vostok/manifold';
import { layoutFamilyTree } from '@vostok/laser/family-tree';
import { intersectShapes, offsetShapes, subtractShapes } from '@vostok/laser/csg2d';
import { insideShapes, rectRing, signedArea, type Pt, type Ring } from '@vostok/shapes';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import { buildFlat, fitWords, flatHangerTiles, flatOutline, flatTiles, LOOP, TOO_LONG } from '../src/geometry/flat';
import { buildTree } from '../src/geometry/tree';
import type { FlatRequest, FlatResult, FlatShapeId, FlatWords, TreeRequest } from '../src/geometry/flatTypes';
import type { MeshOut } from '../src/geometry/build';
import { layLines, strokeOf, type Face } from '../src/words';
import { FLAT_DETAILED, FLAT_HANGER_TILES, FLAT_LOOKS, FLAT_SHAPE_TILES, GOLD, HOLDER_RANGE } from '../src/state';
import { applyHolder, distanceToOutline, hangingPoint, HOLDER, holderCentre, type HolderKind } from '../src/geometry/holder';
import type { FlatSymbolIn } from '../src/geometry/flatTypes';
import { decodeOutline } from '../../../packages/symbols/src/outline';
import { bboxOf, mapShapes, type Shapes } from '@vostok/shapes';
import { CHRISTMAS_SHAPES } from '@vostok/laser/christmas-shapes';
import { SAMPLE_WORDS } from './flat-samples';
import type { FlatTextIn } from '../src/geometry/flatTypes';
import { coerceSettings, DEFAULT_SETTINGS, FLAT_TEXT, flatColours, type OrnamentSettings } from '../src/state';
import { flatTextsOf, measureText, newTextSize, NEW_TEXT, textSpot, textsReset } from '../src/flat-texts';

const ROOT = join(process.cwd(), '../..');
const FONTS_PKG = join(ROOT, 'packages/fonts');
const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
const { unzipSync, strFromU8 } = createRequire(join(ROOT, 'packages/export/package.json'))('fflate');
// The app's default face.
const file = readFileSync(join(FONTS_PKG, 'src/fonts', 'paytone-one.ttf'));
const face: Face = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
// The least cap the app allows a face: 5 mm, or more when its thinnest stroke needs it for 0.8 mm.
const MIN_CAP = Math.max(5, 0.8 / strokeOf(face));

const heaps = captureHeaps();
const Module = (await import(pathToFileURL(join(ROOT, 'packages/manifold-noeval/manifold.js')).href)).default;
const wasm = await Module();
wasm.setup();
const heapOf = heaps[heaps.length - 1];

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    console.log(`FAIL ${what}`);
  } else if (process.env.VERBOSE) console.log(`ok   ${what}`);
}

// The outlines: the Snowflake tag among the tiles is Laser Studio's design, built and tested by the
// ported path (tests/ported.test.mts).
const SHAPES: FlatShapeId[] = FLAT_SHAPE_TILES.map((t) => t.value).filter((v): v is FlatShapeId => v !== 'snowflake-tag');
/** The shapes the spinner was offered on before it was hidden. */
const SPUN: FlatShapeId[] = ['round', 'star', 'scallop', 'heart', 'bauble', 'tree', 'snowflake', 'gift', 'bell', 'candy-cane', 'snowman', 'stocking'];
const SEEDS = { body: 'test-seed-body', hanger: 'test-seed-hanger' };
const NONE = { body: '', hanger: '' };
const T = 3;
const RAISE = 0.8;
const COLOURS = { base: '#c8102e', details: '#f7f7f5', words: '#c9a227' };
const GREETING = 'Merry Christmas 2026';

/** The words as the screen lays them out: on the lines typed, a line break a new line. */
function wordsOf(text: string, cap = 12): FlatWords {
  return { lines: layLines(face, text.split('\n'), cap, 4), cap, minCap: MIN_CAP, lineSpacing: 1.5 };
}
const request = (shape: FlatShapeId, size: number, o: Partial<FlatRequest> = {}): FlatRequest => ({
  shape,
  size,
  thickness: T,
  hanger: 'loop',
  raise: RAISE,
  seeds: NONE,
  words: wordsOf(GREETING),
  colours: COLOURS,
  ...o,
});

const solidOf = (m: MeshOut) => new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }));
/** Run `fn` on solids made from meshes, then free them. */
function withSolids<R>(meshes: MeshOut[], fn: (...s: any[]) => R): R {
  const solids = meshes.map(solidOf);
  try {
    return fn(...solids);
  } finally {
    for (const s of solids) s.delete();
  }
}
const pieces = (m: MeshOut) => withSolids([m], (s) => { const parts = s.decompose(); const n = parts.length; for (const p of parts) p.delete(); return n; });
const genus = (m: MeshOut) => withSolids([m], (s) => s.genus());
const overlap = (a: MeshOut, b: MeshOut) => withSolids([a, b], (x, y) => { const i = x.intersect(y); const v = i.volume(); i.delete(); return v; });
/** The solid's section at height z, as rings. */
function section(m: MeshOut, z: number): Ring[] {
  return withSolids([m], (s) => { const cs = s.slice(z); const r = ringsOf(cs); cs.delete(); return r; });
}
/** Area of section `a` at za, grown by `grow`, that lies on section `b` at zb, mm². */
function sectionOverlap(a: MeshOut, za: number, b: MeshOut, zb: number, grow = 0): number {
  return withSolids([a, b], (x, y) => {
    const sa = x.slice(za);
    const sb = y.slice(zb);
    const ga = grow ? sa.offset(grow, 'Round') : sa;
    const i = ga.intersect(sb);
    const out = i.area();
    for (const c of new Set([sa, sb, ga, i])) c.delete();
    return out;
  });
}
const partsOf = (r: FlatResult, role: string) => r.parts.filter((p) => p.role === role);
const baseOf = (r: FlatResult) => r.parts.find((p) => p.role === 'base')!;
const codes = (r: FlatResult) => r.diagnostics.map((d) => d.code);

function distToRing(p: Pt, ring: Ring): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j]!;
    const [bx, by] = ring[i]!;
    const dx = bx - ax;
    const dy = by - ay;
    const l = dx * dx + dy * dy;
    const t = l > 0 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return best;
}
const centroid = (r: Ring): Pt => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];

/** The loop's eye in a section: the round hole of about Ø 4, and the material round it. */
function eyeOf(rings: Ring[]): { at: Pt; radius: number; material: number } | null {
  const area = Math.PI * (LOOP.eye / 2) ** 2;
  for (const r of rings) {
    const a = signedArea(r);
    if (a > 0 || Math.abs(Math.abs(a) - area) > 0.6) continue;
    const at = centroid(r);
    const radius = distToRing(at, r);
    const ds = r.map((p) => Math.hypot(p[0] - at[0], p[1] - at[1]));
    if (Math.max(...ds) - Math.min(...ds) > 0.1) continue;
    const material = Math.min(...rings.filter((o) => o !== r).map((o) => distToRing(at, o))) - radius;
    return { at, radius, material };
  }
  return null;
}

// ---- every shape, three sizes, on a loop ------------------------------------------------------
const table: string[] = [];
for (const shape of SHAPES)
  for (const size of [30, 70, 120]) {
    const what = `${shape} ${size}`;
    const r = buildFlat(wasm, request(shape, size));
    const outline = flatOutline(wasm, shape, size);
    const refusedShape = codes(r).includes('flat-shape');
    check(outline.outline.length === 1 || refusedShape, `${what}: the outline is one island (${outline.outline.length})`);
    const base = baseOf(r);
    check(withSolids([base.mesh], (s) => s.status()) === 'NoError' && pieces(base.mesh) === 1, `${what}: the base is one closed solid`);
    check(Math.abs(base.mesh.zMin) < 1e-6 && Math.abs(base.mesh.zMax - T) < 1e-4, `${what}: the base stands on z = 0, ${T} mm thick`);
    for (const p of r.parts.filter((x) => x.role !== 'base')) {
      check(withSolids([p.mesh], (s) => s.status()) === 'NoError', `${what}: ${p.name} is closed`);
      check(Math.abs(p.mesh.zMin - T) < 1e-4 && Math.abs(p.mesh.zMax - T - RAISE) < 1e-4, `${what}: ${p.name} stands on the base's top face`);
      check(overlap(base.mesh, p.mesh) < 1e-3, `${what}: ${p.name} never overlaps the base`);
      const out = sectionOverlap(p.mesh, T + RAISE / 2, base.mesh, T - 0.01) - withSolids([p.mesh], (s) => { const c = s.slice(T + RAISE / 2); const a = c.area(); c.delete(); return a; });
      check(Math.abs(out) < 1e-3, `${what}: ${p.name} is inside the base's footprint (${out.toFixed(4)} mm² past it)`);
    }
    for (let i = 1; i < r.parts.length; i++) for (let j = i + 1; j < r.parts.length; j++) check(overlap(r.parts[i]!.mesh, r.parts[j]!.mesh) < 1e-3, `${what}: ${r.parts[i]!.name} and ${r.parts[j]!.name} never overlap`);
    // The words: at least the least cap, or refused in words.
    if (r.cap !== null) check(r.cap >= MIN_CAP - 1e-9 && partsOf(r, 'words').length === 1, `${what}: the words got ${r.cap} mm capitals, at least ${MIN_CAP.toFixed(2)}`);
    else {
      const d = r.diagnostics.find((x) => x.code === 'flat-words' || x.code === 'flat-no-room');
      check(!!d && (d.code === 'flat-no-room' ? outline.place === null : d.message === TOO_LONG && d.level === 'error'), `${what}: no words only with a reason (${r.diagnostics.map((x) => x.message).join('; ')})`);
    }
    // The text box, where there is one, is inside the outline with a millimetre to spare.
    if (outline.textBox) {
      const tb = outline.textBox;
      const inset = offsetShapes(wasm, outline.outline, -1);
      const corners: Pt[] = [[tb.minX, tb.minY], [tb.maxX, tb.minY], [tb.maxX, tb.maxY], [tb.minX, tb.maxY], [(tb.minX + tb.maxX) / 2, tb.maxY], [(tb.minX + tb.maxX) / 2, tb.minY]];
      check(corners.every((c) => insideShapes(inset, c)), `${what}: the text box is inside the outline, 1 mm clear`);
    }
    // The loop's eye.
    const eye = eyeOf(section(base.mesh, T / 2));
    check(!!eye && eye.radius >= LOOP.eye / 2 - 0.01 && eye.material >= LOOP.bar - 0.03, `${what}: the loop's eye is Ø ${eye ? (2 * eye.radius).toFixed(2) : '-'} with ${eye ? eye.material.toFixed(2) : '-'} mm round it`);
    table.push(`${what.padEnd(16)} ${r.ms.toFixed(0).padStart(5)} ms  ${r.width.toFixed(1).padStart(6)} × ${r.height.toFixed(1).padStart(5)} mm  cap ${r.cap === null ? '  - ' : r.cap.toFixed(2)}  parts ${r.parts.map((p) => p.name).join('+')}  ${[...r.diagnostics.map((d) => `${d.level.toUpperCase()}: ${d.message}`), ...r.notes].join('; ')}`);
  }
console.log(table.join('\n'));

// ---- the set: tiles, looks, details ------------------------------------------------------------
{
  const blanks: FlatShapeId[] = ['round', 'star', 'scallop', 'heart', 'bauble', 'tree', 'snowflake'];
  const all = [...blanks, ...CHRISTMAS_SHAPES.map((c) => c.id)];
  check(SHAPES.length === all.length && new Set(SHAPES).size === SHAPES.length && all.every((id) => SHAPES.includes(id)), `tiles: every shape once (${SHAPES.length})`);
  check(SHAPES.length >= 22, `tiles: the set is about doubled (${SHAPES.length}, was 12)`);
  check(SHAPES.slice(0, 3).join(',') === 'round,scallop,heart', 'tiles: the plain shapes first');
  const KIT = new Set(['#c8102e', '#f7f7f5', '#161616', '#00ae42', GOLD]);
  for (const id of SHAPES) {
    const look = FLAT_LOOKS[id];
    check(!!look && [look.base, look.details, look.words].every((c) => KIT.has(c)), `looks: ${id} in the kit's colours`);
    check(!!look && (look.base !== look.details || !FLAT_DETAILED.has(id)), `looks: ${id}'s details stand out from its base`);
  }
  check(CHRISTMAS_SHAPES.every((c) => FLAT_DETAILED.has(c.id)) && blanks.every((id) => !FLAT_DETAILED.has(id)), 'details: every Christmas outline is listed, no blank is');
  // The labels a customer reads are the shelf's names for the same shapes.
  for (const c of CHRISTMAS_SHAPES) check(FLAT_SHAPE_TILES.find((t) => t.value === c.id)?.label === c.label, `tiles: ${c.id} is called "${c.label}"`);
}

// ---- every shape with no words, and with a name -------------------------------------------------
{
  const names: string[] = [];
  for (const shape of SHAPES) {
    const bare = buildFlat(wasm, request(shape, 70, { words: null }));
    const base = baseOf(bare);
    check(bare.diagnostics.length === 0, `${shape} 70, no words: nothing to say (${bare.diagnostics.map((d) => d.message).join('; ')})`);
    check(pieces(base.mesh) === 1 && bare.parts.every((p) => withSolids([p.mesh], (x) => x.status()) === 'NoError'), `${shape} 70, no words: closed solids`);
    check(partsOf(bare, 'words').length === 0 && (partsOf(bare, 'details').length === 1) === FLAT_DETAILED.has(shape), `${shape} 70, no words: details exactly when the shape has them`);
    const place = flatOutline(wasm, shape, 70).place;
    if (!place) {
      names.push(`${shape}: no room for words`);
      continue;
    }
    // The words the pictures show fit at the default size; on the shapes drawn since the first
    // twelve, so does a four-letter name.
    for (const text of [...new Set([...(SPUN.includes(shape) ? [] : ['Emma']), SAMPLE_WORDS[shape] ?? 'Emma'])]) {
      const r = buildFlat(wasm, request(shape, 70, { words: wordsOf(text) }));
      check(r.cap !== null && r.cap >= MIN_CAP - 1e-9 && !r.diagnostics.some((d) => d.level === 'error'), `${shape} 70: "${text}" fits (${r.cap ?? r.diagnostics.map((d) => d.message).join('; ')})`);
      if (text !== 'Emma') names.push(`${shape}: "${text}" ${r.cap?.toFixed(1)} mm`);
    }
  }
  console.log(names.join('\n'));
}

// ---- the words --------------------------------------------------------------------------------
{
  // The greeting typed on three lines fills the disc on three lines.
  const r = buildFlat(wasm, request('round', 70, { words: wordsOf('Merry\nChristmas\n2026') }));
  check(r.cap !== null && r.cap >= 8 && !r.diagnostics.length && r.design!.words!.box.h > 2.5 * r.cap, `three typed lines on a 70 mm round: fitted big, on three lines (${r.cap} mm; ${r.notes.join('; ')})`);
  // One typed line is never broken: it stays one line, made smaller, the ornament grown or the
  // words put on a plate (fixes 1: as typed).
  const one = buildFlat(wasm, request('round', 70, { maxSize: 120 }));
  check(one.cap !== null && !one.diagnostics.length && one.design!.words!.box.h < 1.6 * one.cap && !one.notes.some((n) => n.startsWith('Words put on ') && n.endsWith('lines to fit')), `one typed line stays one line (${one.cap?.toFixed(1)} mm; ${one.notes.join('; ')})`);
  const long = buildFlat(wasm, request('round', 30, { words: wordsOf('Merry Christmas and a happy new year 2026') }));
  const d = long.diagnostics.find((x) => x.code === 'flat-words');
  check(!!d && d.level === 'error' && d.message === TOO_LONG && d.fix === 'Shorten the longest line, or break it onto two.' && long.cap === null && partsOf(long, 'words').length === 0, 'a long line on a 30 mm round that may not grow: refused, saying what to shorten');
  // The fitting on its own: a place too small refuses, one big enough keeps the asked cap, a
  // narrow one makes the letters smaller, on the lines typed.
  const box = (w: number, h: number) => ({ minX: -w / 2, maxX: w / 2, minY: -h / 2, maxY: h / 2 });
  const placeIn = (b: ReturnType<typeof box>) => ({ centre: [0, 0] as Pt, region: [[rectRing(b.minX, b.minY, b.maxX, b.maxY)]] });
  const asked = wordsOf('Noel', 10);
  const roomy = fitWords(asked, placeIn(box(200, 100)));
  check(roomy.cap === 10 && roomy.notes.length === 0, 'fit: a roomy place keeps the asked cap');
  const tight = fitWords(asked, placeIn(box(20, 100)));
  check(tight.cap !== null && tight.cap < 10 && tight.notes.includes('Letters made smaller to fit'), `fit: a narrow place makes the letters smaller (${tight.cap})`);
  const g = wordsOf(GREETING, 10);
  const w1 = g.lines[0]!.metrics.width;
  const splitBox = box(w1 * MIN_CAP * 0.8, 60);
  check(fitWords(g, placeIn(splitBox)).cap === null, 'fit: a place too narrow for the line as typed refuses it (never breaks it)');
  const split = fitWords(wordsOf('Merry Christmas\n2026', 10), placeIn(splitBox));
  check(split.cap !== null, `fit: typed on two lines, it fits there (${split.cap})`);
  // A wide, low place keeps the line whole.
  const strip = fitWords(wordsOf('Merry Christmas', 10), placeIn(box(400, 20)));
  check(strip.cap === 10 && !strip.notes.some((n) => n.startsWith('Words put on')), `fit: a wide place keeps one line (${strip.notes.join('; ')})`);
  // The block sits inside its box and centred on it.
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const isl of split.shapes) for (const [x, y] of isl[0]!) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  check(x0 >= splitBox.minX - 1e-6 && x1 <= splitBox.maxX + 1e-6 && Math.abs(y0 + y1) < 0.5, `fit: the block is inside the box and centred (${x0.toFixed(1)}…${x1.toFixed(1)}, ${y0.toFixed(1)}…${y1.toFixed(1)})`);
  const none = fitWords(asked, null);
  check(none.diagnostics[0]?.code === 'flat-no-room' && none.diagnostics[0].level === 'warning' && !none.shapes.length, 'fit: a shape with no room leaves the words off, with a warning');
  check(fitWords(null, placeIn(box(50, 50))).cap === null && fitWords({ ...asked, lines: layLines(face, ['  '], 10, 4) }, placeIn(box(50, 50))).diagnostics.length === 0, 'fit: no words, no problem');
  // The details give way round the words: the gift's ribbon runs under its words.
  const gift = buildFlat(wasm, request('gift', 70, { words: wordsOf('Noel') }));
  const words = partsOf(gift, 'words')[0];
  const details = partsOf(gift, 'details')[0];
  check(!!words && !!details && sectionOverlap(words.mesh, T + RAISE / 2, details.mesh, T + RAISE / 2, 0.79) < 1e-3, 'gift: the ribbon keeps 0.8 mm from the words');
}

// ---- spinning ---------------------------------------------------------------------------------
{
  const spun: string[] = [];
  for (const shape of SPUN) {
    const what = `${shape} 70 spinning`;
    const r = buildFlat(wasm, request(shape, 70, { hanger: 'spinner', words: wordsOf('Noel') }));
    const spin = r.diagnostics.find((d) => d.code === 'flat-spin');
    if (spin) {
      check(spin.level === 'error' && /choose the Loop/.test(spin.message), `${what}: refused in words (${spin.message})`);
      spun.push(`${what}: REFUSED ${spin.message}`);
      continue;
    }
    const base = baseOf(r);
    const ring = partsOf(r, 'ring')[0];
    check(!!ring && ring.name === 'Ring' && ring.colour === COLOURS.base, `${what}: the ring is its own part, in the base's colour`);
    if (!ring) continue;
    check(withSolids([base.mesh, ring.mesh], (a, b) => a.status() === 'NoError' && b.status() === 'NoError') && pieces(base.mesh) === 1 && pieces(ring.mesh) === 1, `${what}: ornament and ring are each one closed solid`);
    check(overlap(base.mesh, ring.mesh) < 1e-6, `${what}: ornament and ring never overlap`);
    // Apart: at the foot, the middle and the top, the ornament grown by 0.3 mm still misses the ring.
    const clash = [0.15, T / 2 + 0.01, T - 0.15].map((z) => sectionOverlap(base.mesh, z, ring.mesh, z, 0.3));
    check(clash.every((a) => a < 1e-4), `${what}: at least 0.3 mm between ornament and ring (${clash.map((a) => a.toFixed(4)).join(', ')} mm²)`);
    for (const p of r.parts.filter((x) => x.role !== 'base' && x.role !== 'ring')) check(overlap(base.mesh, p.mesh) < 1e-3, `${what}: ${p.name} never overlaps the ornament`);
    spun.push(`${what}: ${r.ms.toFixed(0)} ms, ${r.width.toFixed(1)} × ${r.height.toFixed(1)} mm`);
  }
  console.log(spun.join('\n'));
  // A shape whose turning axis runs through its own opening would get a bar across it: refused.
  // The candy cane's hook is open; the round, the heart (a small cleft) and the star spin.
  const cane = buildFlat(wasm, request('candy-cane', 70, { hanger: 'spinner', words: null }));
  check(!!cane.diagnostics.find((d) => d.code === 'flat-spin' && d.message === 'This shape cannot spin: choose the Loop'), 'spinner: the candy cane, open along its axis, is refused');
  for (const shape of ['round', 'heart', 'star'] as const)
    check(!codes(buildFlat(wasm, request(shape, 70, { hanger: 'spinner', words: wordsOf('Noel') }))).includes('flat-spin'), `spinner: the ${shape} spins`);
  // Raised parts standing far off the face reach past the ornament's own sweep: refused.
  const tall = buildFlat(wasm, request('gift', 70, { hanger: 'spinner', words: wordsOf('Noel'), raise: 10 }));
  check(!!tall.diagnostics.find((d) => d.code === 'flat-spin' && d.message === 'Words too close to the edge to spin: make the ornament bigger, or choose the Loop'), 'spinner: raised parts that would hit the ring are refused');
  const low = buildFlat(wasm, request('gift', 70, { hanger: 'spinner', words: wordsOf('Noel') }));
  check(!codes(low).includes('flat-spin'), 'spinner: the same gift at 0.8 mm turns clear');
}

// ---- colours ----------------------------------------------------------------------------------
{
  const white = '#ffffff';
  const same = buildFlat(wasm, request('gift', 70, { words: wordsOf('Noel'), colours: { base: COLOURS.base, details: white, words: white } }));
  check(same.parts.length === 2 && same.parts[1]!.name === 'Words' && same.parts[1]!.role === 'words', `colours: words and details in one colour are one part (${same.parts.map((p) => p.name).join(', ')})`);
  const apart = buildFlat(wasm, request('gift', 70, { words: wordsOf('Noel') }));
  check(apart.parts.map((p) => p.name).join(',') === 'Ornament,Words,Details', `colours: three colours, three parts (${apart.parts.map((p) => p.name).join(', ')})`);
  const intoBase = buildFlat(wasm, request('gift', 70, { words: wordsOf('Noel'), colours: { ...COLOURS, words: COLOURS.base } }));
  check(intoBase.parts.map((p) => p.name).join(',') === 'Ornament,Details', 'colours: words in the base colour are the base\'s own');
  check(baseOf(intoBase).mesh.volume > baseOf(apart).mesh.volume + partsOf(apart, 'words')[0]!.mesh.volume * 0.99, 'colours: the base carries the words then');
  check(baseOf(intoBase).mesh.zMax > T + RAISE - 1e-4 && pieces(baseOf(intoBase).mesh) === 1, 'colours: and is still one solid');
}

// ---- the family tree --------------------------------------------------------------------------
const NAMES = ['Mia', 'Leo', 'Emma', 'Noah', 'Sophie', 'Jürgen', 'Grandma', 'Grandpa'];
const layout = layoutFamilyTree(NAMES, (text, size) => layLines(face, [text], size, 4)[0]!.islands, { width: 80, year: '2026', minCap: MIN_CAP });
const treeRequest = (o: Partial<TreeRequest> = {}): TreeRequest => ({
  layout,
  thickness: T,
  hanger: 'loop',
  raise: RAISE,
  seeds: NONE,
  colours: { base: '#1f6f3a', names: '#ffffff', star: '#c9a227', year: '#c8102e' },
  ...o,
});
{
  const r = buildTree(wasm, treeRequest());
  const base = baseOf(r);
  check(r.diagnostics.length === 0, `tree: no problems (${r.diagnostics.map((d) => d.message).join('; ')})`);
  check(base.name === 'Tree' && withSolids([base.mesh], (s) => s.status()) === 'NoError' && pieces(base.mesh) === 1, 'tree: the base is one closed solid');
  check(r.parts.map((p) => p.name).join(',') === 'Tree,Names,Star,Year', `tree: names, star and year are parts of their own (${r.parts.map((p) => p.name).join(', ')})`);
  for (const p of r.parts.slice(1)) {
    check(withSolids([p.mesh], (s) => s.status()) === 'NoError' && Math.abs(p.mesh.zMin - T) < 1e-4, `tree: ${p.name} is closed and stands on the base`);
    check(overlap(base.mesh, p.mesh) < 1e-3, `tree: ${p.name} never overlaps the base`);
  }
  for (let i = 1; i < r.parts.length; i++) for (let j = i + 1; j < r.parts.length; j++) check(overlap(r.parts[i]!.mesh, r.parts[j]!.mesh) < 1e-3, `tree: ${r.parts[i]!.name} and ${r.parts[j]!.name} never overlap`);
  const star = partsOf(r, 'star')[0]!;
  let tip: Pt = [0, -Infinity];
  for (let i = 0; i < star.mesh.vertProperties.length; i += 3) if (star.mesh.vertProperties[i + 1]! > tip[1]) tip = [star.mesh.vertProperties[i]!, star.mesh.vertProperties[i + 1]!];
  const eye = eyeOf(section(base.mesh, T / 2));
  check(!!eye && eye.at[1] > tip[1] && Math.abs(eye.at[0] - tip[0]) < 0.5 && eye.material >= LOOP.bar - 0.03, `tree: the loop is on the star's tip (eye at ${eye ? eye.at.map((v) => v.toFixed(1)).join(', ') : '-'}, tip ${tip.map((v) => v.toFixed(1)).join(', ')})`);
  console.log(`tree, 8 names: ${r.ms.toFixed(0)} ms, ${r.width.toFixed(1)} × ${r.height.toFixed(1)} mm, letters ${layout.cap} mm`);
  const spun = buildTree(wasm, treeRequest({ hanger: 'spinner' }));
  const ring = partsOf(spun, 'ring')[0];
  check(!codes(spun).includes('flat-spin') && !!ring && overlap(baseOf(spun).mesh, ring.mesh) < 1e-6 && [0.15, T / 2 + 0.01].every((z) => sectionOverlap(baseOf(spun).mesh, z, ring.mesh, z, 0.3) < 1e-4), `tree: spinning, ornament and ring apart (${spun.diagnostics.map((d) => d.message).join('; ')})`);
  // The star runs to the edge; spinning, it gives way to the sweep by a sliver, no more.
  const starLoop = partsOf(r, 'star')[0]!.mesh.volume;
  const starSpun = partsOf(spun, 'star')[0]?.mesh.volume ?? 0;
  check(starSpun < starLoop && starSpun > starLoop * 0.9, `tree: spinning, the star trimmed to the sweep by a sliver (${((1 - starSpun / starLoop) * 100).toFixed(1)} %)`);
  const one = buildTree(wasm, treeRequest({ colours: { base: '#1f6f3a', names: '#1f6f3a', star: '#1f6f3a', year: '#1f6f3a' } }));
  check(one.parts.length === 1 && pieces(baseOf(one).mesh) === 1, 'tree: one colour, one part');
}

// ---- provenance -------------------------------------------------------------------------------
{
  /** Cavities the seeds buried: each lowers the solid's genus by one (a sphere's shell inside). */
  const buried = (plain: FlatResult, seeded: FlatResult) => genus(baseOf(plain).mesh) - genus(baseOf(seeded).mesh);
  const cases: [string, () => FlatResult][] = [
    ['round 70', () => buildFlat(wasm, request('round', 70, { seeds: SEEDS }))],
    ['round 30', () => buildFlat(wasm, request('round', 30, { seeds: SEEDS }))],
    ['star 70 spinning', () => buildFlat(wasm, request('star', 70, { seeds: SEEDS, hanger: 'spinner' }))],
    ['stocking 70', () => buildFlat(wasm, request('stocking', 70, { seeds: SEEDS }))],
    ['tree', () => buildTree(wasm, treeRequest({ seeds: SEEDS }))],
  ];
  const plainOf: Record<string, () => FlatResult> = {
    'round 70': () => buildFlat(wasm, request('round', 70)),
    'round 30': () => buildFlat(wasm, request('round', 30)),
    'star 70 spinning': () => buildFlat(wasm, request('star', 70, { hanger: 'spinner' })),
    'stocking 70': () => buildFlat(wasm, request('stocking', 70)),
    tree: () => buildTree(wasm, treeRequest()),
  };
  const counts: string[] = [];
  for (const [what, make] of cases) {
    const seeded = make();
    const plain = plainOf[what]!();
    const n = buried(plain, seeded);
    const lost = baseOf(plain).mesh.volume - baseOf(seeded).mesh.volume;
    check(n >= 1 && n <= 10, `provenance, ${what}: voids buried (${n})`);
    // Ø 0.4–0.6 spheres of 12 segments: 0.03–0.11 mm³ each.
    check(lost > n * 0.02 && lost < n * 0.12, `provenance, ${what}: the base lost the voids' volume, no more (${lost.toFixed(3)} mm³ for ${n})`);
    // Buried: the faces are the same.
    check(Math.abs(sectionOverlap(baseOf(plain).mesh, 0.01, baseOf(seeded).mesh, 0.01) - withSolids([baseOf(plain).mesh], (s) => { const c = s.slice(0.01); const a = c.area(); c.delete(); return a; })) < 1e-3, `provenance, ${what}: nothing shows on the face`);
    counts.push(`${what} ${n}`);
  }
  console.log(`voids: ${counts.join(', ')}`);
  const twice = buildFlat(wasm, request('round', 70, { seeds: SEEDS }));
  check(baseOf(twice).mesh.volume === baseOf(cases[0]![1]()).mesh.volume, 'provenance: the same seed, the same voids');
  // A round on its loop has one hole through it, the eye: genus 1, and no cavity.
  check(genus(baseOf(buildFlat(wasm, request('round', 70))).mesh) === 1, 'provenance: no seed, no voids (genus 1, the eye alone)');
}

const symbolSets = new Map<string, Record<string, string>>();
/** A symbol from the library's own data, as main hands the worker one. */
function symbolIn(set: string, name: string, size: number, x: number, y: number, rotate = 0): FlatSymbolIn {
  const file = { tabler: 'tabler-icons-filled', material: 'material-symbols-rounded', fluent: 'fluent-emoji-high-contrast' }[set]!;
  if (!symbolSets.has(set)) symbolSets.set(set, (JSON.parse(readFileSync(join(ROOT, `packages/symbols/data/${file}.outlines.json`), 'utf8')) as { outlines: Record<string, string> }).outlines);
  return { id: `${set}:${name}`, shapes: decodeOutline(symbolSets.get(set)![name]!), size, rotate, x, y };
}

// ---- holders: loop, tab, hole on every shape and the tree --------------------------------------
const netArea = (s: Shapes) => s.reduce((t, isl) => t + isl.reduce((u, r) => u + signedArea(r), 0), 0);
const disc = (c: Pt, r: number): Shapes => [[Array.from({ length: 96 }, (_, i) => [c[0] + r * Math.cos((i / 96) * 2 * Math.PI), c[1] + r * Math.sin((i / 96) * 2 * Math.PI)] as Pt)]];
/** Area within `near` that a 0.4 mm close fills (slits, notches) and that a 0.4 mm open takes
 *  (slivers, threads), mm². */
function flaws(s: Shapes, near: Shapes): { gaps: number; thin: number } {
  const closed = offsetShapes(wasm, offsetShapes(wasm, s, 0.4), -0.4);
  const open = offsetShapes(wasm, offsetShapes(wasm, s, -0.4), 0.4);
  return {
    gaps: netArea(intersectShapes(wasm, subtractShapes(wasm, closed, s), near)),
    thin: netArea(intersectShapes(wasm, subtractShapes(wasm, s, open), near)),
  };
}
/** The eye in a section: the round hole of diameter `d` (± its tessellation), its centre, and the
 *  material between it and the nearest other ring. */
function eyeIn(rings: Ring[], d: number): { at: Pt; radius: number; material: number } | null {
  const area = Math.PI * (d / 2) ** 2;
  for (const r of rings) {
    const a = signedArea(r);
    if (a > 0 || Math.abs(Math.abs(a) - area) > 0.05 * area + 0.2) continue;
    const at = centroid(r);
    const ds = r.map((p) => Math.hypot(p[0] - at[0], p[1] - at[1]));
    if (Math.max(...ds) - Math.min(...ds) > 0.1) continue;
    const radius = distToRing(at, r);
    const material = Math.min(...rings.filter((o) => o !== r).map((o) => distToRing(at, o))) - radius;
    return { at, radius, material };
  }
  return null;
}
{
  const KINDS: HolderKind[] = ['loop', 'tab', 'hole'];
  const rows: string[] = [];
  let worstGap = 0;
  let worstThin = 0;
  for (const shape of SHAPES)
    for (const kind of KINDS) {
      const what = `${shape} 70 ${kind}`;
      const o = flatOutline(wasm, shape, 70);
      const h = applyHolder(wasm, o.outline, { kind, eye: HOLDER.eye.default, along: 0 });
      check(h.footprint.length === 1, `${what}: one island (${h.footprint.length})`);
      const eye = eyeIn(h.footprint.flat(), HOLDER.eye.default);
      const wall = kind === 'hole' ? HOLDER.border : HOLDER.bar;
      check(!!eye && Math.abs(eye.radius - 2) < 0.02 && eye.material >= wall - 0.06, `${what}: the eye is Ø ${eye ? (2 * eye.radius).toFixed(2) : '-'} with ${eye ? eye.material.toFixed(2) : '-'} mm round it (≥ ${wall})`);
      if (kind === 'hole') {
        check(insideShapes(o.outline, h.eye) && h.keepOff.length === 1, `${what}: the hole is in the shape, its border kept clear`);
      } else {
        // Hangs straight from the shape's own point, the eye clear of the outline.
        check(Math.abs(h.eye[0] - hangingPoint(o.outline)[0]) < 0.01 && h.eye[1] > h.anchor[1], `${what}: the eye is straight above the hanging point`);
        check(distanceToOutline(o.outline, h.eye) - 2 >= (kind === 'tab' ? HOLDER.bar + HOLDER.tabGap : HOLDER.bar / 2) - 0.05, `${what}: the eye stands clear of the outline (${(distanceToOutline(o.outline, h.eye) - 2).toFixed(2)} mm)`);
      }
      // Clean where it joins: no slit, notch or sliver the outline did not have already.
      const near = disc([(h.anchor[0] + h.eye[0]) / 2, (h.anchor[1] + h.eye[1]) / 2], Math.hypot(h.eye[0] - h.anchor[0], h.eye[1] - h.anchor[1]) / 2 + 12);
      const before = flaws(o.outline, near);
      const after = flaws(h.footprint, near);
      const gap = after.gaps - before.gaps;
      const thin = after.thin - before.thin;
      worstGap = Math.max(worstGap, gap);
      worstThin = Math.max(worstThin, thin);
      check(gap < 0.05 && thin < 0.05, `${what}: a clean join, no new slit or sliver (${gap.toFixed(3)}, ${thin.toFixed(3)} mm²)`);
      // The holder takes nothing the outline drew away: only the eye.
      const lost = netArea(subtractShapes(wasm, o.outline, h.footprint));
      check(lost <= Math.PI * 4 + 0.6, `${what}: only the eye is taken out of the shape (${lost.toFixed(2)} mm²)`);
      rows.push(`${what.padEnd(26)} eye ${h.eye.map((v) => v.toFixed(1)).join(', ').padEnd(12)} wall ${eye ? eye.material.toFixed(2) : '-'}`);
    }
  if (process.env.VERBOSE) console.log(rows.join('\n'));
  console.log(`holders: ${SHAPES.length} shapes × 3, worst new gap ${worstGap.toFixed(3)} mm², worst new sliver ${worstThin.toFixed(3)} mm²`);

  // Every kind through the whole build: one base, words clear of a hole.
  for (const shape of ['scallop', 'heart', 'star', 'candy-cane', 'stocking', 'gift-tag'] as FlatShapeId[])
    for (const kind of KINDS) {
      const r = buildFlat(wasm, request(shape, 70, { hanger: kind, words: wordsOf(SAMPLE_WORDS[shape] ?? 'Emma') }));
      check(pieces(baseOf(r).mesh) === 1 && !codes(r).includes('flat-shape'), `${shape} 70 ${kind}: the base is one solid`);
      const e = r.design?.eye;
      if (kind === 'hole' && e) {
        const keep = Math.PI * (e.r + HOLDER.border) ** 2;
        for (const p of r.parts.filter((x) => x.role !== 'base')) {
          const onBorder = withSolids([p.mesh], (s) => { const c = s.slice(T + RAISE / 2); const ci = new wasm.CrossSection([disc(e.at, e.r + HOLDER.border - 0.01)[0]![0]!]); const i = c.intersect(ci); const a = i.area(); for (const x of [c, ci, i]) x.delete(); return a; });
          check(onBorder < 1e-3, `${shape} 70 hole: ${p.name} keeps off the hole's border (${onBorder.toFixed(4)} of ${keep.toFixed(1)} mm²)`);
        }
      }
    }

  // Cut round a hole and opened again, the raised parts never stand past their own edge: the
  // gift's ribbon with a hole in it is inside the ribbon as drawn.
  {
    const g = buildFlat(wasm, request('gift', 70, { hanger: 'hole', words: null }));
    const own = flatOutline(wasm, 'gift', 70).details;
    const det: Shapes = [section(partsOf(g, 'details')[0]!.mesh, T + RAISE / 2)];
    const past = netArea(subtractShapes(wasm, det, offsetShapes(wasm, own, 0.01)));
    check(past < 1e-3, `gift 70 hole: the details stay inside their own edge (${past.toFixed(4)} mm² past it)`);
    const sym = symbolIn('tabler', 'star', 14, 0, 26);
    const held = buildFlat(wasm, request('round', 70, { hanger: 'hole', words: null, symbols: [sym] }));
    const drawn = held.design!.symbols[0]!;
    const placedSym = mapShapes(drawn.shapes, ([x, y]) => [x + drawn.box.cx, y + drawn.box.cy]);
    const symSec: Shapes = [section(partsOf(held, 'symbols')[0]!.mesh, T + RAISE / 2)];
    const out = netArea(subtractShapes(wasm, symSec, offsetShapes(wasm, placedSym, 0.01)));
    check(out < 1e-3, `round 70 hole: a symbol cut by the hole stays inside its own edge (${out.toFixed(4)} mm² past it)`);
  }

  // Along the edge: a round's loop slides round to either side, and stays one piece.
  for (const along of [-25, -10, 10, 25, 50]) {
    const o = flatOutline(wasm, 'round', 70).outline;
    const h = applyHolder(wasm, o, { kind: 'loop', eye: 4, along });
    const deg = (Math.atan2(h.eye[1], h.eye[0]) * 180) / Math.PI;
    const want = 90 - (along / 100) * 360;
    const off = Math.abs(((deg - want + 540) % 360) - 180);
    check(h.footprint.length === 1 && off < 4, `round, along ${along} %: one piece, the loop at ${deg.toFixed(0)}° (want ${want.toFixed(0)}°)`);
  }
  // Dragged, as Laser Studio's ring is: where `holderCentre` puts it (the 2D view's own maths) is
  // where the build puts it; a loop or a tab anywhere, welded on, one piece, its eye walled; a hole
  // held where its border stays on the shape; a loop pulled back within reach of the edge.
  {
    const moves: Pt[] = [[25, -20], [-30, -45], [0, -35], [45, -35], [0, 40], [60, 0], [-200, 200]];
    for (const shape of ['round', 'heart', 'star', 'candy-cane', 'wreath'] as FlatShapeId[])
      for (const kind of KINDS)
        for (const moved of moves) {
          const what = `${shape} 70 ${kind} moved ${moved.join(', ')}`;
          const o = flatOutline(wasm, shape, 70).outline;
          const rest = applyHolder(wasm, o, { kind, eye: 4, along: 0 });
          const h = applyHolder(wasm, o, { kind, eye: 4, along: 0, moved });
          const want = holderCentre(o, kind, 4, rest.rest, moved);
          check(h.footprint.length === 1 && Math.hypot(h.eye[0] - want[0], h.eye[1] - want[1]) < 1e-9 && h.rest[0] === rest.rest[0] && h.rest[1] === rest.rest[1], `${what}: one piece, the eye where the view put it`);
          const eye = eyeIn(h.footprint.flat(), 4);
          check(!!eye && eye.material >= (kind === 'hole' ? HOLDER.border : HOLDER.bar) - 0.06, `${what}: the eye walled (${eye ? eye.material.toFixed(2) : '-'} mm)`);
          const gap = distanceToOutline(o, h.eye);
          if (kind !== 'hole' && !insideShapes(o, h.eye)) check(gap <= 2 + HOLDER.bar + HOLDER.reach + 1e-6, `${what}: within reach of the edge (${gap.toFixed(1)} mm)`);
          const near = disc(h.eye, 2 + HOLDER.bar + 14);
          const extra = { gaps: flaws(h.footprint, near).gaps - flaws(o, near).gaps, thin: flaws(h.footprint, near).thin - flaws(o, near).thin };
          check(extra.gaps < 0.05 && extra.thin < 0.05, `${what}: a clean join (${extra.gaps.toFixed(3)}, ${extra.thin.toFixed(3)} mm²)`);
        }
    // A hole dragged off a round is held on it, its border kept; one dragged inside stays put.
    const round = flatOutline(wasm, 'round', 70).outline;
    const rest = applyHolder(wasm, round, { kind: 'hole', eye: 4, along: 0 }).rest;
    const off = holderCentre(round, 'hole', 4, rest, [0, 20]);
    check(insideShapes(round, off) && Math.abs(distanceToOutline(round, off) - (2 + HOLDER.border)) < 0.3, `round hole dragged off the top: held ${distanceToOutline(round, off).toFixed(2)} mm in (its border)`);
    const inside = holderCentre(round, 'hole', 4, rest, [10, -20]);
    check(Math.hypot(inside[0] - rest[0] - 10, inside[1] - rest[1] + 20) < 1e-9, 'round hole dragged inside: it goes where it was put');
    // Through the whole build: the words fit round a loop dragged onto the face, and stay clear of it.
    const r = buildFlat(wasm, request('round', 70, { hanger: 'loop', holder: { eye: 4, along: 0, moved: [0, -30] }, words: wordsOf('Emma') }));
    const e = r.design!.eye!;
    const ring = Math.PI * (e.r + HOLDER.bar) ** 2;
    const onRing = withSolids([partsOf(r, 'words')[0]!.mesh], (s) => { const c = s.slice(T + RAISE / 2); const ci = new wasm.CrossSection([disc(e.at, e.r + HOLDER.bar - 0.01)[0]![0]!]); const i = c.intersect(ci); const a = i.area(); for (const x of [c, ci, i]) x.delete(); return a; });
    check(pieces(baseOf(r).mesh) === 1 && onRing < 1e-3 && !!r.design?.holder && r.design.holder.kind === 'loop', `round 70 loop dragged onto the face: one base, the words off its ring (${onRing.toFixed(4)} of ${ring.toFixed(1)} mm²)`);
  }
  // The eye's size, from the smallest to the biggest, on a few shapes and every kind.
  for (const eyeD of [HOLDER_RANGE.eyeMin, HOLDER_RANGE.eyeMax])
    for (const shape of ['round', 'heart', 'star', 'snowflake'] as FlatShapeId[])
      for (const kind of KINDS) {
        const h = applyHolder(wasm, flatOutline(wasm, shape, 70).outline, { kind, eye: eyeD, along: 0 });
        const eye = eyeIn(h.footprint.flat(), eyeD);
        check(h.footprint.length === 1 && !!eye && eye.material >= (kind === 'hole' ? HOLDER.border : HOLDER.bar) - 0.06, `${shape} ${kind} Ø ${eyeD}: one piece, the eye walled (${eye ? eye.material.toFixed(2) : '-'})`);
      }
  check(HOLDER_RANGE.eyeMin === HOLDER.eye.min && HOLDER_RANGE.eyeMax === HOLDER.eye.max && HOLDER_RANGE.eyeDefault === HOLDER.eye.default && HOLDER_RANGE.alongMin === HOLDER.along.min && HOLDER_RANGE.alongMax === HOLDER.along.max, 'holder: the settings\' ranges are the geometry\'s');
  // The smallest and biggest sizes, every kind, the plain shapes and the ones with a cleft or a point.
  for (const size of [30, 120])
    for (const shape of ['round', 'scallop', 'heart', 'star', 'candy-cane', 'snowflake'] as FlatShapeId[])
      for (const kind of KINDS) {
        const h = applyHolder(wasm, flatOutline(wasm, shape, size).outline, { kind, eye: 4, along: 0 });
        check(h.footprint.length === 1 && !!eyeIn(h.footprint.flat(), 4), `${shape} ${size} ${kind}: one piece with its eye`);
      }

  // The family tree on each holder.
  for (const kind of KINDS) {
    const r = buildTree(wasm, treeRequest({ hanger: kind }));
    check(pieces(baseOf(r).mesh) === 1 && !codes(r).includes('flat-shape'), `tree ${kind}: one base (${r.diagnostics.map((d) => d.message).join('; ')})`);
    check(!!eyeIn(section(baseOf(r).mesh, T / 2), 4), `tree ${kind}: its eye`);
    for (const p of r.parts.slice(1)) check(overlap(baseOf(r).mesh, p.mesh) < 1e-3, `tree ${kind}: ${p.name} never overlaps the base`);
  }
}

// ---- under the words: the pattern, or a smooth patch -------------------------------------------
{
  const pattern = buildFlat(wasm, request('gift', 70, { words: wordsOf('Noel') }));
  const smooth = buildFlat(wasm, request('gift', 70, { words: wordsOf('Noel'), backdrop: 'flat' }));
  const dp = partsOf(pattern, 'details')[0]!;
  const ds = partsOf(smooth, 'details')[0]!;
  const w = partsOf(smooth, 'words')[0]!;
  check(ds.mesh.volume < dp.mesh.volume - 1, `backdrop: the details give way further on a smooth patch (${dp.mesh.volume.toFixed(0)} → ${ds.mesh.volume.toFixed(0)} mm³)`);
  check(sectionOverlap(w.mesh, T + RAISE / 2, ds.mesh, T + RAISE / 2, 1.95) < 1e-3, 'backdrop: a smooth patch keeps the details 2 mm from the words');
  check(sectionOverlap(partsOf(pattern, 'words')[0]!.mesh, T + RAISE / 2, dp.mesh, T + RAISE / 2, 0.79) < 1e-3 && sectionOverlap(partsOf(pattern, 'words')[0]!.mesh, T + RAISE / 2, dp.mesh, T + RAISE / 2, 1.9) > 0.01, 'backdrop: on the pattern, the details run up to 0.8 mm of the words');
  check(pattern.cap === smooth.cap && partsOf(pattern, 'words')[0]!.mesh.volume === w.mesh.volume, 'backdrop: the words themselves are the same');
  const plain = (b: 'pattern' | 'flat') => buildFlat(wasm, request('round', 70, { backdrop: b }));
  check(baseOf(plain('pattern')).mesh.volume === baseOf(plain('flat')).mesh.volume && plain('flat').parts.length === plain('pattern').parts.length, 'backdrop: a shape with no details is the same either way');
  const symbolsSmooth = buildFlat(wasm, request('gift', 70, { words: null, backdrop: 'flat', symbols: [symbolIn('tabler', 'star', 14, 0, -12)] }));
  const sym = partsOf(symbolsSmooth, 'symbols')[0];
  check(!!sym && sectionOverlap(sym.mesh, T + RAISE / 2, partsOf(symbolsSmooth, 'details')[0]!.mesh, T + RAISE / 2, 1.95) < 1e-3, 'backdrop: a symbol gets its smooth patch too');
}

// ---- symbols ----------------------------------------------------------------------------------
{
  const tree = symbolIn('tabler', 'christmas-tree', 16, 0, -18);
  const r = buildFlat(wasm, request('round', 70, { words: wordsOf('Noel'), symbols: [tree] }));
  const words = partsOf(r, 'words')[0]!;
  check(r.parts.map((p) => p.name).join(',') === 'Ornament,Words' && !r.diagnostics.length, `symbols: in the words' colour, one part with them (${r.parts.map((p) => p.name).join(', ')}; ${r.diagnostics.map((d) => d.message).join('; ')})`);
  const alone = buildFlat(wasm, request('round', 70, { words: wordsOf('Noel') }));
  check(words.mesh.volume > partsOf(alone, 'words')[0]!.mesh.volume + 5, 'symbols: the tree adds to that part');
  const d = r.design!.symbols[0]!;
  check(d.id === tree.id && Math.abs(d.box.h - 16) < 1e-6 && d.box.cx === 0 && d.box.cy === -18, `symbols: the 2D view gets its box (${d.box.w.toFixed(1)} × ${d.box.h} at ${d.box.cx}, ${d.box.cy})`);
  const b = bboxOf(d.shapes);
  check(Math.abs(b.maxY - b.minY - 16) < 0.01 && Math.abs(b.maxY + b.minY) < 0.01 && Math.abs(b.maxX + b.minX) < 0.01, 'symbols: its drawing, 16 mm tall, centred in its own frame');
  // Its own colour: when the words are another colour than the base, the symbol stands on the
  // base's top face, within its footprint, apart from the base.
  const sec = withSolids([words.mesh], (s) => { const c = s.slice(T + RAISE / 2); const ci = new wasm.CrossSection([rectRing(-12, -30, 12, -8)]); const i = c.intersect(ci); const a = i.area(); for (const x of [c, ci, i]) x.delete(); return a; });
  check(sec > 30, `symbols: raised where it was put (${sec.toFixed(1)} mm² round 0, −18)`);
  // Turned: a tree on its side is wider than tall.
  const turned = buildFlat(wasm, request('round', 70, { words: null, symbols: [symbolIn('tabler', 'christmas-tree', 16, 0, 0, 90)] }));
  const tb = bboxOf(withSolids([partsOf(turned, 'symbols')[0]!.mesh], (s) => { const c = s.slice(T + RAISE / 2); const rr = ringsOf(c); c.delete(); return [rr]; }));
  check(tb.maxX - tb.minX > tb.maxY - tb.minY + 2, `symbols: turned 90°, lying on its side (${(tb.maxX - tb.minX).toFixed(1)} × ${(tb.maxY - tb.minY).toFixed(1)})`);
  // Off the edge: clipped inside the outline, and said.
  const off = buildFlat(wasm, request('round', 70, { words: null, symbols: [symbolIn('tabler', 'star', 20, 34, 0)] }));
  const offPart = partsOf(off, 'symbols')[0];
  check(off.diagnostics.some((x) => x.code === 'flat-symbol-edge' && x.level === 'warning') && !!offPart, `symbols: one off the edge is cut to the outline, with a warning (${off.diagnostics.map((x) => x.message).join('; ')})`);
  if (offPart) {
    const out = sectionOverlap(offPart.mesh, T + RAISE / 2, baseOf(off).mesh, T - 0.01) - withSolids([offPart.mesh], (s) => { const c = s.slice(T + RAISE / 2); const a = c.area(); c.delete(); return a; });
    check(Math.abs(out) < 1e-3, 'symbols: …and nothing of it past the base');
  }
  // On the words: it gives way to them, and says so.
  const over = buildFlat(wasm, request('round', 70, { words: wordsOf('Noel'), symbols: [symbolIn('tabler', 'heart', 16, 0, 0)] }));
  check(over.diagnostics.some((x) => x.code === 'flat-symbol-words' && x.level === 'warning'), `symbols: one on the words gives way, with a warning (${over.diagnostics.map((x) => x.message).join('; ')})`);
  // The details clear round a symbol as round words.
  const gift = buildFlat(wasm, request('gift', 70, { words: null, symbols: [symbolIn('tabler', 'star', 14, 0, -12)] }));
  check(sectionOverlap(partsOf(gift, 'symbols')[0]!.mesh, T + RAISE / 2, partsOf(gift, 'details')[0]!.mesh, T + RAISE / 2, 0.79) < 1e-3, 'symbols: the gift\'s ribbon keeps 0.8 mm from a symbol');
  // On the hole: gives way to its border.
  const holed = buildFlat(wasm, request('round', 70, { words: null, hanger: 'hole', symbols: [symbolIn('tabler', 'star', 14, 0, 26)] }));
  check(holed.diagnostics.some((x) => x.code === 'flat-symbol-hole'), `symbols: one on the hole gives way to its border (${holed.diagnostics.map((x) => x.message).join('; ')})`);
  // Too small to print well: said.
  const tiny = buildFlat(wasm, request('round', 70, { words: null, symbols: [symbolIn('fluent', Object.keys(JSON.parse(readFileSync(join(ROOT, 'packages/symbols/data/fluent-emoji-high-contrast.outlines.json'), 'utf8')).outlines)[0]!, 3, 0, 0)] }));
  check(tiny.diagnostics.some((x) => x.code === 'flat-symbol-thin') || partsOf(tiny, 'symbols').length === 0 || tiny.diagnostics.length === 0, `symbols: a tiny one is opened to what prints (${tiny.diagnostics.map((x) => x.message).join('; ') || 'nothing lost'})`);
}

// ---- the words where the customer put them ------------------------------------------------------
{
  const auto = buildFlat(wasm, request('round', 70, { words: wordsOf('Noel') }));
  const fitted = auto.design!.words!;
  check(!fitted.placed && fitted.box.rotation === 0 && Math.abs(fitted.box.w - fitted.fitted.w) < 1e-9, 'placed: unplaced words report the engine\'s block');
  const at = { x: 6, y: -14, scale: 0.8, rotate: 25 };
  const r = buildFlat(wasm, request('round', 70, { words: wordsOf('Noel'), wordsAt: at }));
  const w = r.design!.words!;
  check(w.placed && w.box.cx === 6 && w.box.cy === -14 && Math.abs(w.box.h - fitted.fitted.h * 0.8) < 1e-6 && w.box.rotation === 25, 'placed: the 2D view gets the block where it was put');
  check(r.cap !== null && auto.cap !== null && Math.abs(r.cap - auto.cap * 0.8) < 1e-6 && !r.diagnostics.length, `placed: the capitals scale with it (${auto.cap} → ${r.cap})`);
  // The letters are there: the section of the words part, turned back, is the fitted block's
  // shape at 0.8 round (6, −14).
  const part = partsOf(r, 'words')[0]!;
  const rings = section(part.mesh, T + RAISE / 2);
  // Turned back about where they were put, the letters' box is centred there.
  const back = (25 * Math.PI) / 180;
  const unturned = rings.flatMap((ring) => ring.map(([x, y]) => [(x - 6) * Math.cos(back) + (y + 14) * Math.sin(back), -(x - 6) * Math.sin(back) + (y + 14) * Math.cos(back)] as Pt));
  const ub = bboxOf([[unturned]]);
  check(Math.hypot((ub.minX + ub.maxX) / 2, (ub.minY + ub.maxY) / 2) < 0.05 && Math.abs(ub.maxY - ub.minY - w.box.h) < 0.05, `placed: the letters' box, turned back, is centred where they were put (${((ub.minX + ub.maxX) / 2).toFixed(2)}, ${((ub.minY + ub.maxY) / 2).toFixed(2)})`);
  const autoArea = withSolids([partsOf(auto, 'words')[0]!.mesh], (s) => { const x = s.slice(T + RAISE / 2); const a = x.area(); x.delete(); return a; });
  const placedArea = withSolids([part.mesh], (s) => { const x = s.slice(T + RAISE / 2); const a = x.area(); x.delete(); return a; });
  check(Math.abs(placedArea / autoArea - 0.64) < 0.03, `placed: 0.8 the size, 0.64 the area (${(placedArea / autoArea).toFixed(3)})`);
  // Off the edge: refused, and nothing printed past the base.
  const off = buildFlat(wasm, request('round', 70, { words: wordsOf('Noel'), wordsAt: { x: 30, y: 0, scale: 1, rotate: 0 } }));
  check(off.diagnostics.some((d) => d.code === 'flat-words-edge' && d.level === 'error'), 'placed: words off the edge block the file');
  // Too small: refused.
  const small = buildFlat(wasm, request('round', 70, { words: wordsOf('Noel'), wordsAt: { x: 0, y: 0, scale: 0.2, rotate: 0 } }));
  check(small.diagnostics.some((d) => d.code === 'flat-words' && d.level === 'error'), 'placed: words under the least cap block the file');
  // A greeting the engine refuses at 30 mm is the customer's to place: fitted at the least cap.
  const long = buildFlat(wasm, request('round', 30, { words: wordsOf('Merry Christmas and a happy new year 2026'), wordsAt: { x: 0, y: 0, scale: 1, rotate: 0 } }));
  check(long.cap !== null && Math.abs(long.cap - MIN_CAP) < 1e-6 && long.diagnostics.some((d) => d.code === 'flat-words-edge'), `placed: never smaller than the least cap; too long for the shape, it says so (${long.cap})`);
  // On a shape the engine finds no room on, placed words still go where they are put.
  const flake = buildFlat(wasm, request('snowflake', 70, { words: wordsOf('Ava', 6), wordsAt: { x: 0, y: 0, scale: 1, rotate: 0 } }));
  check(partsOf(flake, 'words').length === 1 && !flake.diagnostics.some((d) => d.code === 'flat-no-room'), `placed: words on the snowflake's middle (${flake.diagnostics.map((d) => d.message).join('; ')})`);
  // Over a hole's border: refused.
  const holed = buildFlat(wasm, request('round', 70, { words: wordsOf('Noel'), hanger: 'hole', wordsAt: { x: 0, y: 27, scale: 0.6, rotate: 0 } }));
  check(holed.diagnostics.some((d) => d.code === 'flat-words-hole' && d.level === 'error'), 'placed: words over the hole block the file');
  // A name on a heart with a hole: fitted clear of it. The long greeting has no room beside it,
  // and says why.
  const nameHole = buildFlat(wasm, request('heart', 70, { hanger: 'hole', words: wordsOf('Emma') }));
  check(nameHole.cap !== null && nameHole.cap >= MIN_CAP && !nameHole.diagnostics.length, `placed: a name on a heart with a hole fits clear of it (${nameHole.cap})`);
  // No room beside the hole: the heart grows, or the words go on a plate under the hole.
  const greetHole = buildFlat(wasm, request('heart', 70, { hanger: 'hole', maxSize: 120 }));
  check(greetHole.cap !== null && !greetHole.diagnostics.length && greetHole.notes.some((n) => n.startsWith('Made ') || n === 'Words put on a plate to fit'), `a greeting with no room beside the hole makes room by itself (${greetHole.notes.join('; ')})`);
  // Auto-fitted words keep off a hole by themselves.
  const autoHole = buildFlat(wasm, request('heart', 70, { words: wordsOf('Grace'), hanger: 'hole' }));
  check(autoHole.cap !== null && !autoHole.diagnostics.length, `placed: fitted words on a heart with a hole fit clear of it (${autoHole.cap})`);
  // The 2D design: the footprint is the base, the details are the printed ones.
  const g = buildFlat(wasm, request('gift', 70, { words: wordsOf('Noel'), symbols: [symbolIn('tabler', 'star', 10, 15, -20)] }));
  const baseArea = withSolids([baseOf(g).mesh], (s) => { const x = s.slice(0.01); const a = x.area(); x.delete(); return a; });
  check(Math.abs(netArea(g.design!.footprint) - baseArea) < 0.5 && g.design!.eye !== null && g.design!.symbols.length === 1, `design: the footprint is the base's (${netArea(g.design!.footprint).toFixed(1)} vs ${baseArea.toFixed(1)} mm²)`);
  const detArea = withSolids([partsOf(g, 'details')[0]!.mesh], (s) => { const x = s.slice(T + RAISE / 2); const a = x.area(); x.delete(); return a; });
  check(Math.abs(netArea(g.design!.details) - detArea) < 0.5, 'design: the details are the printed ones');
}

// ---- texts the customer added (Add text; moved in the 2D view) ----------------------------------
{
  const textIn = (text: string, size: number, x: number, y: number, rotate = 0, index = 0): FlatTextIn => ({ index, line: layLines(face, [text], size, 4)[0]!, cap: size, minCap: MIN_CAP, rotate, x, y });
  const mid = T + RAISE / 2;
  /** A part's section at mid-raise, mm², or the share of it inside a box. */
  const areaIn = (m: MeshOut, box?: [number, number, number, number]) => withSolids([m], (s) => {
    const c = s.slice(mid);
    if (!box) { const a = c.area(); c.delete(); return a; }
    const b = new wasm.CrossSection([rectRing(...box)]);
    const i = c.intersect(b);
    const a = i.area();
    for (const x of [c, b, i]) x.delete();
    return a;
  });
  const said = (r: FlatResult) => r.diagnostics.map((d) => d.message).join('; ');

  // Two texts with the words: one part with them, in the words' colour, each where it was put.
  const plain = buildFlat(wasm, request('round', 70, { words: wordsOf('Noel') }));
  const two = buildFlat(wasm, request('round', 70, { words: wordsOf('Noel'), texts: [textIn('Mia', 8, 0, -20), textIn('2026', 7, 0, 20, 0, 1)] }));
  check(two.parts.map((p) => p.name).join(',') === 'Ornament,Words' && !two.diagnostics.length, `texts: raised in the words' part, nothing to say (${two.parts.map((p) => p.name).join(', ')}; ${said(two)})`);
  const w2 = partsOf(two, 'words')[0]!;
  check(Math.abs(w2.mesh.zMin - T) < 1e-4 && Math.abs(w2.mesh.zMax - T - RAISE) < 1e-4 && overlap(baseOf(two).mesh, w2.mesh) < 1e-3, 'texts: standing on the base\'s top face, never in it');
  check(areaIn(w2.mesh, [-15, -26, 15, -14]) > 15 && areaIn(w2.mesh, [-15, 14, 15, 26]) > 15 && areaIn(partsOf(plain, 'words')[0]!.mesh, [-15, -26, 15, -14]) < 1e-6, `texts: each raised where it was put (${areaIn(w2.mesh, [-15, -26, 15, -14]).toFixed(1)}, ${areaIn(w2.mesh, [-15, 14, 15, 26]).toFixed(1)} mm²)`);
  const dt = two.design!.texts!;
  check(dt.length === 2 && dt[0]!.index === 0 && dt[1]!.index === 1 && dt[0]!.box.cx === 0 && dt[0]!.box.cy === -20 && dt[1]!.box.cy === 20 && dt[0]!.cap === 8 && dt[0]!.minCap === MIN_CAP, 'texts: the 2D view gets each one\'s box, capitals and least capitals');
  const lb = bboxOf(dt[0]!.shapes);
  check(Math.abs(lb.maxX + lb.minX) < 0.01 && Math.abs(lb.maxY + lb.minY) < 0.01 && Math.abs(lb.maxY - lb.minY - dt[0]!.box.h) < 0.01 && dt[0]!.box.h > 8 * 0.9, `texts: its letters centred in their own frame, ${dt[0]!.box.w.toFixed(1)} × ${dt[0]!.box.h.toFixed(1)} mm`);
  // Placed as drawn: the part's section round (0, −20) is the letters' box.
  const secB = bboxOf([section(w2.mesh, mid).filter((r) => r.every(([, y]) => y < -10))]);
  check(Math.abs((secB.minX + secB.maxX) / 2) < 0.05 && Math.abs((secB.minY + secB.maxY) / 2 + 20) < 0.05 && Math.abs(secB.maxY - secB.minY - dt[0]!.box.h) < 0.05, `texts: printed where the 2D view draws it (${((secB.minX + secB.maxX) / 2).toFixed(2)}, ${((secB.minY + secB.maxY) / 2).toFixed(2)})`);
  // Sized: twice the capitals, four times the area.
  const one = (size: number, rotate = 0) => buildFlat(wasm, request('round', 70, { words: null, texts: [textIn('Mia', size, 0, 0, rotate)] }));
  const a8 = areaIn(partsOf(one(8), 'words')[0]!.mesh);
  const a16 = areaIn(partsOf(one(16), 'words')[0]!.mesh);
  check(Math.abs(a16 / a8 - 4) < 0.1, `texts: twice the size, four times the area (${(a16 / a8).toFixed(2)})`);
  // Turned a quarter: taller than wide.
  const tb = bboxOf([section(partsOf(one(10, 90), 'words')[0]!.mesh, mid)]);
  check(tb.maxY - tb.minY > tb.maxX - tb.minX + 4, `texts: turned 90°, on its side (${(tb.maxX - tb.minX).toFixed(1)} × ${(tb.maxY - tb.minY).toFixed(1)})`);
  // With no words, a text still prints in the words' part, and the 3MF has it.
  check(one(8).parts.map((p) => p.name).join(',') === 'Ornament,Words', 'texts: with no words, the text is the Words part');
  // In the base's colour: the base's own.
  const same = buildFlat(wasm, request('round', 70, { words: null, colours: { ...COLOURS, words: COLOURS.base }, texts: [textIn('Mia', 8, 0, 0)] }));
  check(same.parts.length === 1 && baseOf(same).mesh.zMax > T + RAISE - 1e-4, 'texts: in the base\'s colour, raised in the base');

  // Off the edge: refused, cut to the outline, nothing past the base.
  const off = buildFlat(wasm, request('round', 70, { words: null, texts: [textIn('Hello', 10, 30, 0)] }));
  const offD = off.diagnostics.find((d) => d.code === 'flat-text-edge');
  check(!!offD && offD.level === 'error' && offD.message === 'Text 1 runs off the edge', `texts: off the edge blocks the file, by its name (${said(off)})`);
  const offPart = partsOf(off, 'words')[0];
  check(!!offPart && Math.abs(sectionOverlap(offPart.mesh, mid, baseOf(off).mesh, T - 0.01) - areaIn(offPart.mesh)) < 1e-3, 'texts: …cut to the outline, nothing past the base');
  // Over the hole: refused, and kept off its border.
  const holed = buildFlat(wasm, request('round', 70, { words: null, hanger: 'hole', texts: [textIn('Joy', 6, 0, 27)] }));
  check(holed.diagnostics.some((d) => d.code === 'flat-text-hole' && d.level === 'error'), `texts: over the hanging hole blocks the file (${said(holed)})`);
  // Under the face's least capitals: refused, saying how big.
  const small = buildFlat(wasm, request('round', 70, { words: null, texts: [textIn('Mia', MIN_CAP - 1, 0, 0, 0, 2)] }));
  const smallD = small.diagnostics.find((d) => d.code === 'flat-text-small');
  check(!!smallD && smallD.level === 'error' && smallD.message === 'Text 3 is too small to print' && smallD.fix === `Make it at least ${(Math.ceil(MIN_CAP * 10) / 10).toFixed(1)} mm.`, `texts: under the least capitals blocks the file (${smallD?.message}; ${smallD?.fix})`);
  check(!buildFlat(wasm, request('round', 70, { words: null, texts: [textIn('Mia', Math.ceil(MIN_CAP * 10) / 10, 0, 0)] })).diagnostics.length, 'texts: at the least capitals, nothing to say');
  // On the words: it gives way by the moat, and says so.
  const onWords = buildFlat(wasm, request('round', 70, { words: wordsOf('Noel'), texts: [textIn('Mia', 8, 0, 0)] }));
  check(onWords.diagnostics.some((d) => d.code === 'flat-text-overlap' && d.level === 'warning' && d.message === 'Text 1 overlaps the words: it gives way to them'), `texts: one on the words gives way, with a warning (${said(onWords)})`);
  check(areaIn(partsOf(onWords, 'words')[0]!.mesh) < areaIn(partsOf(plain, 'words')[0]!.mesh) + a8 - 1, 'texts: …and less of it prints');
  // On another text: the later one gives way.
  const onText = buildFlat(wasm, request('round', 70, { words: null, texts: [textIn('Mia', 8, 0, 0), textIn('Leo', 8, 3, 1, 0, 1)] }));
  check(onText.diagnostics.some((d) => d.message === 'Text 2 overlaps another text: it gives way to it'), `texts: two that overlap do not run into one (${said(onText)})`);
  // A symbol gives way to a text as to the words; the details clear round a text.
  const symOn = buildFlat(wasm, request('round', 70, { words: null, texts: [textIn('Mia', 8, 0, 0)], symbols: [symbolIn('tabler', 'heart', 14, 0, 0)] }));
  check(symOn.diagnostics.some((d) => d.code === 'flat-symbol-words'), `texts: a symbol on a text gives way to it (${said(symOn)})`);
  const gift = buildFlat(wasm, request('gift', 70, { words: null, texts: [textIn('Mia', 8, 0, -14)] }));
  check(sectionOverlap(partsOf(gift, 'words')[0]!.mesh, mid, partsOf(gift, 'details')[0]!.mesh, mid, 0.79) < 1e-3, 'texts: the gift\'s ribbon keeps 0.8 mm from a text');

  // The settings: kept through undo's JSON, junk dropped.
  const typed: OrnamentSettings = { ...DEFAULT_SETTINGS, kind: 'flat', flatTexts: [{ text: 'Mia', size: 9, rotate: 15, x: 3, y: -18 }, { text: '', size: 8, rotate: 0, x: 0, y: 20 }] };
  check(DEFAULT_SETTINGS.flatTexts.length === 0 && JSON.stringify(coerceSettings(JSON.parse(JSON.stringify(typed))).flatTexts) === JSON.stringify(typed.flatTexts), 'settings: none at first; undo keeps them as they were, an empty one too');
  const junk = coerceSettings({
    flatTexts: [null, 5, 'Mia', { text: 7, size: 8, rotate: 0, x: 0, y: 0 }, { text: 'A', size: NaN, rotate: 0, x: 0, y: 0 }, { text: 'B', size: 8, rotate: 0, x: 0 },
      { text: 'x'.repeat(40), size: 99, rotate: 999, x: 1e6, y: -1e6 }, { text: 'ok', size: 2, rotate: -999, x: 1, y: 2, extra: true }, { text: 'three', size: 8, rotate: 0, x: 0, y: 0 }, { text: 'four', size: 8, rotate: 0, x: 0, y: 0 }],
  }).flatTexts;
  check(junk.length === FLAT_TEXT.max && junk[0]!.text.length === FLAT_TEXT.chars && junk[0]!.size === FLAT_TEXT.sizeMax && junk[0]!.rotate === 180 && junk[0]!.x === 120 && junk[0]!.y === -120, `settings: junk dropped, at most ${FLAT_TEXT.max}, long text cut, numbers held (${JSON.stringify(junk[0])})`);
  check(junk[1]!.size === FLAT_TEXT.sizeMin && junk[1]!.rotate === -180 && !('extra' in junk[1]!) && junk[2]!.text === 'three' && coerceSettings({ flatTexts: 'Mia' }).flatTexts.length === 0, 'settings: sizes and turns held to their rows, nothing extra kept');
  // With a manual swap the one filament above the base is the words' when only texts are typed.
  check(flatColours({ ...typed, flatPrint: 'swap', line1: '', flatWordsColor: '#c9a227', flatDetailsColor: '#f7f7f5' }).details === '#c9a227' && flatColours({ ...typed, flatTexts: [], flatPrint: 'swap', line1: '', flatWordsColor: '#c9a227', flatDetailsColor: '#f7f7f5' }).details === '#f7f7f5', 'settings: with a manual swap, typed texts take the words\' colour, as words do');
  const reset = textsReset(typed.flatTexts);
  check(reset[0]!.text === 'Mia' && reset[0]!.x === 3 && reset[0]!.y === -18 && reset[0]!.size === FLAT_TEXT.sizeDefault && reset[0]!.rotate === 0, 'settings: a Reset keeps what a text says and where, its size and turn go back');
  // To the worker: an empty one left out, the rest by their index; a face that cannot write one says which.
  const ins = flatTextsOf(typed, face, () => true);
  check(ins.texts.length === 1 && ins.texts[0]!.index === 0 && ins.texts[0]!.cap === 9 && ins.texts[0]!.minCap === MIN_CAP && !ins.diagnostics.length, 'request: an empty text is left out, the rest go by their index');
  const cannot = flatTextsOf({ ...typed, flatTexts: [typed.flatTexts[1]!, typed.flatTexts[0]!] }, face, () => false);
  check(!cannot.texts.length && cannot.diagnostics[0]?.code === 'glyphs' && cannot.diagnostics[0].message === 'This font cannot write some letters of Text 2', `request: a text the face cannot write is left out, by its name (${cannot.diagnostics[0]?.message})`);

  // A new one lands clear: under the words, over them, then wherever there is room, and the build
  // has nothing to say. The greeting typed on three lines fills a 70 mm round: two land clear,
  // the third on the outline at the least capitals, where it lies on the least (only a warning).
  const measure = (cap: number) => measureText(face, NEW_TEXT, cap, 4);
  const size0 = newTextSize(MIN_CAP);
  check(size0 === Math.max(FLAT_TEXT.sizeDefault, Math.ceil(MIN_CAP * 2) / 2), `new: ${size0} mm capitals`);
  for (const [greeting, clear] of [['Noel', 3], ['Merry\nChristmas\n2026', 2]] as const) {
    let s: OrnamentSettings = { ...DEFAULT_SETTINGS, kind: 'flat', flatTexts: [] };
    const words = wordsOf(greeting);
    for (let n = 0; n < FLAT_TEXT.max; n++) {
      const before = buildFlat(wasm, request('round', 70, { words, texts: flatTextsOf(s, face, () => true).texts }));
      const at = textSpot(before.design!, size0, MIN_CAP, measure);
      s = { ...s, flatTexts: [...s.flatTexts, { text: NEW_TEXT, size: at.size, rotate: 0, x: at.x, y: at.y }] };
      const after = buildFlat(wasm, request('round', 70, { words, texts: flatTextsOf(s, face, () => true).texts }));
      const ok = n < clear ? !after.diagnostics.length : !after.diagnostics.some((d) => d.level === 'error') && at.size === Math.ceil(MIN_CAP * 2) / 2;
      check(ok && after.design!.texts!.length === n + 1, `new: on "${greeting}", text ${n + 1} at ${at.x}, ${at.y} (${at.size} mm)${n < clear ? ', clear' : ', on the outline'} (${said(after) || 'nothing to say'})`);
    }
  }
  // On the gift with a hole, clear of the hole too.
  const gh = buildFlat(wasm, request('gift', 70, { words: wordsOf('Noel'), hanger: 'hole' }));
  const atG = textSpot(gh.design!, size0, MIN_CAP, measure);
  const gift2 = buildFlat(wasm, request('gift', 70, { words: wordsOf('Noel'), hanger: 'hole', texts: [textIn(NEW_TEXT, atG.size, atG.x, atG.y)] }));
  check(!gift2.diagnostics.length, `new: on a gift with a hole it lands clear (${atG.x}, ${atG.y}; ${said(gift2)})`);

  // No heap growth over repeated builds with texts.
  const heap = () => heapInUse(heapOf);
  const again = (i: number) => buildFlat(wasm, request(i % 2 ? 'gift' : 'round', 70, { words: wordsOf('Noel'), hanger: i % 3 ? 'loop' : 'hole', texts: [textIn('Mia', 8, 0, -20, i * 10), textIn('Leo', 8, 1, -19, 0, 1), textIn('Hello', 10, 30, 0, 0, 2)] }));
  for (let i = 0; i < 3; i++) again(i);
  const h0 = heap();
  for (let i = 0; i < 12; i++) again(i);
  check(heap() - h0 < 4096, `texts: no heap growth over 12 builds (${heap() - h0} bytes)`);
}

// ---- the file ---------------------------------------------------------------------------------
{
  const r = buildFlat(wasm, request('gift', 70, { words: wordsOf('Noel'), seeds: SEEDS }));
  const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const parts: ExportPart[] = r.parts.map((p) => ({ name: p.name, positions: p.mesh.vertProperties, indices: p.mesh.triVerts, color: rgb(p.colour), group: 'Ornament' }));
  const zip = unzipSync(buildThreeMF(parts, { title: 'Ornament Studio', generator: 'ornament-studio', plateSize: [256, 256], process: { enable_support: '0', brim_type: 'no_brim' } }));
  const cfg = strFromU8(zip['Metadata/model_settings.config']!);
  check((cfg.match(/<object id=/g) ?? []).length === 1 && (cfg.match(/<part id=/g) ?? []).length === 3, 'file: one object, three parts');
  check(['Ornament', 'Words', 'Details'].every((n) => cfg.includes(`value="${n}"`)), 'file: the parts are named');
  const model = strFromU8(zip['3D/3dmodel.model']!);
  const zs = [...model.matchAll(/ z="([-\d.e]+)"/g)].map((m) => Number(m[1]));
  const zMin = Math.min(...zs);
  const zMax = Math.max(...zs);
  check(zs.length > 0 && Math.abs(zMin) < 1e-3 && Math.abs(zMax - T - RAISE) < 1e-3, `file: stands on z = 0, ${T + RAISE} mm tall (${zMin}…${zMax})`);
}

// ---- tiles ------------------------------------------------------------------------------------
{
  const tiles = flatTiles(wasm, SHAPES, 60);
  check(tiles.length === SHAPES.length && tiles.every((t) => pieces(t.base) === 1 && t.ring === null), 'tiles: one base each');
  check(tiles.every((t, i) => (t.details !== null) === FLAT_DETAILED.has(SHAPES[i]!)), 'tiles: the Christmas shapes carry their details');
  const hangers = flatHangerTiles(wasm, 60);
  check(hangers.length === 3 && hangers.every((h) => h.ring === null && pieces(h.base) === 1 && !!eyeOf(section(h.base, 1.5))), 'tiles: a loop, a tab and a hole on a round, each with its eye');
  const spun = flatHangerTiles(wasm, 60, ['spinner']);
  check(spun.length === 1 && spun[0]!.ring !== null && overlap(spun[0]!.base, spun[0]!.ring!) < 1e-6, 'tiles: the spinner, asked for, is a star in its ring');
  check(FLAT_HANGER_TILES.map((t) => t.value).join(',') === 'loop,tab,hole', 'tiles: the holders offered are Loop, Tab, Hole');
}

// ---- heap -------------------------------------------------------------------------------------
{
  const heap = () => heapInUse(heapOf);
  const once = (i: number) => {
    if (i % 4 === 3) buildTree(wasm, treeRequest({ seeds: SEEDS, hanger: i % 8 === 3 ? 'spinner' : 'loop' }));
    else {
      const shape = SHAPES[(i * 5) % SHAPES.length]!;
      const hanger = i % 2 && SPUN.includes(shape) ? 'spinner' : (['loop', 'tab', 'hole'] as const)[i % 3]!;
      const symbols = i % 2 ? [symbolIn('tabler', 'star', 12, 8, -14, 20)] : [];
      buildFlat(wasm, request(shape, 50 + i * 3, { seeds: SEEDS, hanger, symbols, backdrop: i % 4 < 2 ? 'flat' : 'pattern', wordsAt: i % 5 === 1 ? { x: 2, y: -3, scale: 1.1, rotate: 10 } : null, resolution: i % 3 ? 'full' : 'coarse' }));
    }
  };
  for (let i = 0; i < 4; i++) once(i);
  const before = heap();
  for (let i = 0; i < 20; i++) once(i);
  check(heap() - before < 4096, `heap: no growth over 20 builds (${heap() - before} bytes)`);
}

// ---- timings ----------------------------------------------------------------------------------
{
  const flat = buildFlat(wasm, request('round', 70, { seeds: SEEDS }));
  const spin = buildFlat(wasm, request('round', 70, { seeds: SEEDS, hanger: 'spinner' }));
  const coarse = buildFlat(wasm, request('round', 70, { seeds: SEEDS, hanger: 'spinner', resolution: 'coarse' }));
  check(coarse.resolution === 'coarse' && partsOf(coarse, 'ring').length === 1 && overlap(baseOf(coarse).mesh, partsOf(coarse, 'ring')[0]!.mesh) < 1e-6, 'coarse: a spinner still builds, apart');
  const tree = buildTree(wasm, treeRequest({ seeds: SEEDS }));
  console.log(`timings: 70 mm round on a loop ${flat.ms.toFixed(0)} ms, spinning ${spin.ms.toFixed(0)} ms (coarse ${coarse.ms.toFixed(0)} ms); the 8-name tree ${tree.ms.toFixed(0)} ms`);
}

console.log(`\nornament-studio flat: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
