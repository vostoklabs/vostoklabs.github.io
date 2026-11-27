// Feedback fixes 1, F4: the flat ornament's words always work. Through the app's own path
// (settings → prepareFlat → flatRequestOf → buildFlat, and the ported path for the snowflake tag),
// with no browser:
//
//   - every flat shape opens on its own sample words and builds clean at the default size: nothing
//     to say, the words in the shape's own place (a plate only where the shape has none)
//   - every shape × a short word, "Alexandrina" and two typed lines, on each holder: built with no
//     error and no warning, the letters at least the face's least, the ornament one piece with its
//     eye walled, the words on its top face inside its footprint, on the lines typed; the engine's
//     size within the slider's range, and said when it grew; a plate joined to the shape when the
//     words went on one
//   - the order: shrink first, then grow, then the plate; a refusal only when nothing fits, saying
//     what to shorten
//   - the snowflake tag takes a short name and "Alexandrina"
//   - the hole goes through the knob on top (the tree's ball, the snowflake's top bead), never in
//     the body, on every outline and every eye
//
// Run: esbuild … && node (as the app's "test" script does), or
//   node tests/browser/run-mts.mjs tests/flat-fit.test.mts
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { insideShapes, signedArea, type Pt, type Ring, type Shapes } from '@vostok/shapes';
import { intersectShapes, offsetShapes, subtractShapes } from '@vostok/laser/csg2d';
import { ringsOf } from '@vostok/manifold';
import { buildFlat, flatOutline, TOO_LONG } from '../src/geometry/flat';
import { applyHolder, hangingPoint, HOLDER, distanceToOutline, type HolderKind } from '../src/geometry/holder';
import type { FlatResult, FlatShapeId } from '../src/geometry/flatTypes';
import type { MeshOut } from '../src/geometry/build';
import { flatRequestOf, prepareFlat } from '../src/prepareFlat';
import { minCapOf } from '../src/prepare';
import { coerceSettings, DEFAULT_SETTINGS, FLAT_RANGE, FLAT_SHAPE_TILES, KIND_FONTS, PORTED_SAMPLES, type OrnamentSettings } from '../src/state';
import { FLAT_SAMPLES } from '../src/flat-samples';
import type { Face } from '../src/words';
import { preparePorted } from '../src/ported/prepare';

const ROOT = join(process.cwd(), '../..');
const FONTS_PKG = join(ROOT, 'packages/fonts');
const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
const faces = new Map<string, Face>();
function faceOf(id: string): Face {
  if (!faces.has(id)) {
    const b = readFileSync(join(FONTS_PKG, 'src/fonts', `${id}.ttf`));
    faces.set(id, opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
  }
  return faces.get(id)!;
}
const Module = (await import(pathToFileURL(join(ROOT, 'packages/manifold-noeval/manifold.js')).href)).default;
const wasm = await Module();
wasm.setup();

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    console.log(`FAIL ${what}`);
  } else if (process.env.VERBOSE) console.log(`ok   ${what}`);
}

const NONE = { body: '', hanger: '' };
const SHAPES: FlatShapeId[] = FLAT_SHAPE_TILES.map((t) => t.value).filter((v): v is FlatShapeId => v !== 'snowflake-tag');
/** The three the drive types: a short word, a long name, two lines. */
const WORDS = ['Max', 'Alexandrina', 'Merry\nChristmas'];
const ONLY = (process.env.SHAPES ?? '').split(',').filter(Boolean);

/** The flat ornament as the app opens it (in the flat kind's own face), with `o` over it. */
function settingsOf(o: Partial<OrnamentSettings>): OrnamentSettings {
  return coerceSettings({ ...JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), kind: 'flat', font: KIND_FONTS.flat, ...o }) as OrnamentSettings;
}
function build(o: Partial<OrnamentSettings>): { s: OrnamentSettings; r: FlatResult; minCap: number } {
  const s = settingsOf(o);
  const face = faceOf(s.font);
  const prep = prepareFlat(s, face, () => true);
  const r = buildFlat(wasm, flatRequestOf(s, prep, NONE));
  return { s, r: { ...r, diagnostics: [...prep.diagnostics, ...r.diagnostics], notes: [...prep.notes, ...r.notes] }, minCap: minCapOf(face) };
}

const solidOf = (m: MeshOut) => new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }));
function withSolid<R>(m: MeshOut, fn: (s: any) => R): R {
  const s = solidOf(m);
  try {
    return fn(s);
  } finally {
    s.delete();
  }
}
const pieces = (m: MeshOut) => withSolid(m, (s) => { const p = s.decompose(); const n = p.length; for (const x of p) x.delete(); return n; });
const sectionArea = (m: MeshOut, z: number) => withSolid(m, (s) => { const c = s.slice(z); const a = c.area(); c.delete(); return a; });
const section = (m: MeshOut, z: number): Ring[] => withSolid(m, (s) => { const c = s.slice(z); const r = ringsOf(c); c.delete(); return r; });
/** Area of the raised part's section at mid-raise standing past the base's top face, mm². */
function pastBase(raised: MeshOut, base: MeshOut, T: number, raise: number): number {
  const a = solidOf(raised);
  const b = solidOf(base);
  const sa = a.slice(T + raise / 2);
  const sb = b.slice(T - 0.01);
  const out = sa.subtract(sb);
  const v = out.area();
  for (const x of [a, b, sa, sb, out]) x.delete();
  return v;
}
const centroid = (r: Ring): Pt => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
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
/** The eye in a section: the round hole of diameter `d`, and the material round it. */
function eyeIn(rings: Ring[], d: number): { at: Pt; material: number } | null {
  const area = Math.PI * (d / 2) ** 2;
  for (const r of rings) {
    const a = signedArea(r);
    if (a > 0 || Math.abs(Math.abs(a) - area) > 0.05 * area + 0.2) continue;
    const at = centroid(r);
    const ds = r.map((p) => Math.hypot(p[0] - at[0], p[1] - at[1]));
    if (Math.max(...ds) - Math.min(...ds) > 0.1) continue;
    const radius = distToRing(at, r);
    return { at, material: Math.min(...rings.filter((o) => o !== r).map((o) => distToRing(at, o))) - radius };
  }
  return null;
}

/** Everything a customer's file must be, whatever they typed. */
function clean(what: string, s: OrnamentSettings, r: FlatResult, minCap: number, lines: number) {
  const T = s.thickness;
  const raise = s.raise;
  check(r.diagnostics.length === 0, `${what}: nothing to fix (${r.diagnostics.map((d) => `${d.level}: ${d.message}`).join('; ')})`);
  check(r.cap !== null && r.cap >= minCap - 1e-6, `${what}: letters ${r.cap?.toFixed(2) ?? '-'} mm, at least ${minCap.toFixed(2)}`);
  const base = r.parts.find((p) => p.role === 'base')!;
  check(withSolid(base.mesh, (x) => x.status()) === 'NoError' && pieces(base.mesh) === 1, `${what}: the ornament is one closed piece`);
  check(r.design!.footprint.length === 1, `${what}: its outline is one island (${r.design!.footprint.length})`);
  const eye = eyeIn(section(base.mesh, T / 2), s.holeSize);
  const wall = s.flatHanger === 'hole' ? HOLDER.border : HOLDER.bar;
  check(!!eye && eye.material >= wall - 0.06, `${what}: the eye is walled (${eye ? eye.material.toFixed(2) : 'no eye'} mm, at least ${wall})`);
  const words = r.parts.filter((p) => p.role === 'words');
  check(words.length === 1, `${what}: the words are a part`);
  for (const p of r.parts.filter((x) => x.role !== 'base')) {
    check(withSolid(p.mesh, (x) => x.status()) === 'NoError' && Math.abs(p.mesh.zMin - T) < 1e-4, `${what}: ${p.name} is closed and stands on the face`);
    check(pastBase(p.mesh, base.mesh, T, raise) < 1e-3, `${what}: ${p.name} is inside the ornament's footprint`);
  }
  // On the lines typed: two lines stand at least one line pitch taller than one.
  if (r.design?.words && r.cap !== null) {
    const tall = r.design.words.box.h;
    check(lines === 1 ? tall < 1.6 * r.cap : tall > (1 + 0.8 * (s.lineSpacing / 100)) * r.cap, `${what}: on ${lines} line${lines > 1 ? 's' : ''} (${tall.toFixed(1)} mm tall at ${r.cap.toFixed(1)} mm capitals)`);
  }
  const size = r.size ?? s.flatSize;
  check(size >= s.flatSize && size <= FLAT_RANGE.sizeMax, `${what}: built ${size} mm tall, within ${s.flatSize}–${FLAT_RANGE.sizeMax}`);
  check(size === s.flatSize || r.notes.includes(`Made ${size} mm tall to fit the words`), `${what}: a grown ornament says so (${r.notes.join('; ')})`);
}

// ---- every shape on its own sample words -------------------------------------------------------
{
  const NO_PLACE = new Set(SHAPES.filter((id) => !flatOutline(wasm, id, FLAT_RANGE.sizeDefault).place));
  const rows: string[] = [];
  for (const shape of SHAPES) {
    if (ONLY.length && !ONLY.includes(shape)) continue;
    const text = FLAT_SAMPLES[shape];
    const { s, r, minCap } = build({ flatShape: shape, line1: text });
    clean(`${shape} sample "${text.replace('\n', ' / ')}"`, s, r, minCap, text.split('\n').length);
    const plated = r.notes.includes('Words put on a plate to fit');
    check(r.size === s.flatSize && plated === NO_PLACE.has(shape), `${shape} sample: in its own place at ${s.flatSize} mm${NO_PLACE.has(shape) ? ' (on a plate: the shape has no place for words)' : ''} (${r.notes.join('; ') || 'as typed'})`);
    rows.push(`${shape.padEnd(13)} "${text.replace('\n', ' / ')}" ${r.cap?.toFixed(1)} mm ${r.notes.join('; ')}`);
  }
  check(SHAPES.every((id) => typeof FLAT_SAMPLES[id] === 'string' && FLAT_SAMPLES[id].trim().length > 0), 'samples: every outline has words of its own');
  console.log(rows.join('\n'));
}

// ---- every shape × three words × the holders ---------------------------------------------------
{
  const rows: string[] = [];
  let slowest = 0;
  for (const hanger of ['loop', 'hole'] as const)
    for (const shape of SHAPES) {
      if (ONLY.length && !ONLY.includes(shape)) continue;
      const row: string[] = [];
      for (const text of WORDS) {
        const t0 = performance.now();
        const { s, r, minCap } = build({ flatShape: shape, line1: text, flatHanger: hanger });
        slowest = Math.max(slowest, performance.now() - t0);
        clean(`${shape} ${hanger} "${text.replace('\n', ' / ')}"`, s, r, minCap, text.split('\n').length);
        const how = r.notes.includes('Words put on a plate to fit') ? 'plate' : r.size !== s.flatSize ? 'grown' : r.notes.includes('Letters made smaller to fit') ? 'smaller' : 'as asked';
        row.push(`${text.split('\n')[0]!.slice(0, 5)}: ${r.cap?.toFixed(1)} mm ${how}${r.size !== s.flatSize ? ` ${r.size} mm` : ''}`);
      }
      rows.push(`${shape.padEnd(13)} ${hanger.padEnd(5)} ${row.join(' | ')}`);
    }
  console.log(rows.join('\n'));
  console.log(`slowest build: ${slowest.toFixed(0)} ms`);
}

// ---- the order, and the refusal ----------------------------------------------------------------
{
  // Shrink first: a name that fits smaller keeps the size asked.
  const smaller = build({ flatShape: 'round', line1: 'Christopher' });
  check(smaller.r.size === 70 && smaller.r.notes.includes('Letters made smaller to fit') && smaller.r.cap! < 12, `order: shrink first (${smaller.r.cap?.toFixed(1)} mm at ${smaller.r.size} mm)`);
  // Then grow: the least whole millimetre at which the least capitals fit.
  const grown = build({ flatShape: 'gift', line1: 'Alexandrina' });
  check(grown.r.size! > 70 && grown.r.size! < 120 && Math.abs(grown.r.cap! - grown.minCap) < 0.25 && !grown.r.notes.includes('Words put on a plate to fit'), `order: then grow (${grown.r.size} mm, ${grown.r.cap?.toFixed(2)} mm letters)`);
  const oneLess = buildFlat(wasm, { ...flatRequestOf(grown.s, prepareFlat(grown.s, faceOf(grown.s.font), () => true), NONE), size: grown.r.size! - 1, maxSize: grown.r.size! - 1 });
  check(oneLess.cap === null || oneLess.notes.includes('Words put on a plate to fit'), `order: a millimetre smaller and they would not fit in place (${oneLess.notes.join('; ')})`);
  // Without room to grow (the slider at its top), a plate.
  const top = build({ flatShape: 'gift', line1: 'Alexandrina', flatSize: 120 });
  check(top.r.size === 120 && top.r.cap !== null && !top.r.diagnostics.length, `order: at the top size it fits (${top.r.notes.join('; ')})`);
  // A shape with no place: straight to the plate, at the size asked.
  const flake = build({ flatShape: 'snowflake', line1: 'Max' });
  check(flake.r.size === 70 && flake.r.notes.includes('Words put on a plate to fit') && flake.r.cap === 12, `order: no place, a plate at the size asked (${flake.r.cap} mm)`);
  // Nothing fits: one short line says what to shorten, and nothing is built for the words.
  const long = build({ flatShape: 'round', line1: 'Merry Christmas and a happy new year from all of us' });
  const d = long.r.diagnostics.find((x) => x.code === 'flat-words');
  check(!!d && d.level === 'error' && d.message === TOO_LONG && !!d.fix && long.r.parts.every((p) => p.role !== 'words'), `refused: only when nothing fits (${long.r.diagnostics.map((x) => x.message).join('; ')})`);
  // The plate keeps clear of a hole on top: the stocking's cuff with a hole in it.
  const sock = build({ flatShape: 'stocking', line1: 'Alexandrina', flatHanger: 'hole' });
  check(sock.r.notes.includes('Words put on a plate to fit') && sock.r.diagnostics.length === 0, `order: a plate under a hole (${sock.r.notes.join('; ')})`);
  // Placed words keep the engine's size and their plate.
  const placed = build({ flatShape: 'snowflake', line1: 'Max', flatWordsAt: { x: 0, y: -6, scale: 0.9, rotate: 10 } });
  check(placed.r.design!.footprint.length === 1 && placed.r.design!.words!.placed && !placed.r.diagnostics.length, `placed: words on their plate move with it (${placed.r.diagnostics.map((x) => x.message).join('; ')})`);
  const dragged = build({ flatShape: 'snowflake', line1: 'Max', flatWordsAt: { x: 70, y: 0, scale: 1, rotate: 0 } });
  check(dragged.r.diagnostics.some((x) => x.code === 'flat-shape' && x.level === 'error'), `placed: a plate dragged off the ornament is refused (${dragged.r.diagnostics.map((x) => x.message).join('; ')})`);
}

// ---- the snowflake tag, with its one name ------------------------------------------------------
{
  for (const name of ['Max', 'Alexandrina', PORTED_SAMPLES['snowflake-tag'].line1!]) {
    const s = settingsOf({ flatShape: 'snowflake-tag', line1: name });
    const prep = preparePorted('snowflake-tag', s, faceOf, (id, text) => Array.from(text.replace(/\s/g, '')).every((ch) => (faceOf(id) as any).charToGlyph(ch).index !== 0));
    check(prep.diagnostics.length === 0 && prep.layout.cap !== null, `snowflake tag "${name}": fits (${prep.diagnostics.map((d) => d.message).join('; ') || `${prep.layout.cap?.toFixed(1)} mm`})`);
  }
}

// ---- the hole through the knob on top -----------------------------------------------------------
const netArea = (s: Shapes) => s.reduce((t, isl) => t + isl.reduce((u, r) => u + signedArea(r), 0), 0);
const disc = (c: Pt, r: number): Shapes => [[Array.from({ length: 96 }, (_, i) => [c[0] + r * Math.cos((i / 96) * 2 * Math.PI), c[1] + r * Math.sin((i / 96) * 2 * Math.PI)] as Pt)]];
/** Within `near`: what a 0.4 mm close fills (slits, notches) and a 0.4 mm open takes (slivers). */
function flaws(s: Shapes, near: Shapes): { gaps: number; thin: number } {
  const closed = offsetShapes(wasm, offsetShapes(wasm, s, 0.4), -0.4);
  const open = offsetShapes(wasm, offsetShapes(wasm, s, -0.4), 0.4);
  return { gaps: netArea(intersectShapes(wasm, subtractShapes(wasm, closed, s), near)), thin: netArea(intersectShapes(wasm, subtractShapes(wasm, s, open), near)) };
}
{
  const rows: string[] = [];
  for (const shape of SHAPES)
    for (const size of [30, 50, 70, 120])
      for (const eye of [HOLDER.eye.min, HOLDER.eye.default, 5, HOLDER.eye.max]) {
        const o = flatOutline(wasm, shape, size).outline;
        const h = applyHolder(wasm, o, { kind: 'hole' as HolderKind, eye, along: 0 });
        const top = hangingPoint(o);
        const clear = eye / 2 + HOLDER.border;
        const depth = Math.hypot(h.eye[0] - top[0], h.eye[1] - top[1]);
        const what = `${shape} ${size} hole Ø ${eye}`;
        check(h.footprint.length === 1, `${what}: one piece`);
        const e = eyeIn(h.footprint.flat(), eye);
        check(!!e && e.material >= HOLDER.border - 0.06, `${what}: walled (${e ? e.material.toFixed(2) : 'no eye'})`);
        // Near the top: never further in than 2.3 clearances (a knob's middle, or a boss at the top).
        check(depth <= 2.3 * clear + 0.11, `${what}: at the top, ${depth.toFixed(1)} mm in (${(depth / clear).toFixed(2)} clearances)`);
        // Clean where a boss joins: no slit or sliver the outline did not have. At 30 mm a big eye's
        // boss fills most of a thin rim; a speck of 0.1 mm² (a third of a line square) is let by.
        const near = disc(h.eye, clear + 6);
        const before = flaws(o, near);
        const after = flaws(h.footprint, near);
        const speck = size === 30 ? 0.1 : 0.05;
        check(after.gaps - before.gaps < speck && after.thin - before.thin < speck, `${what}: a clean join (${(after.gaps - before.gaps).toFixed(3)}, ${(after.thin - before.thin).toFixed(3)} mm²)`);
        if (depth > 1.6 * clear) rows.push(`${what}: ${depth.toFixed(1)} mm in`);
      }
  // The two Ian saw (r5-8): the tree's ball and the snowflake's top bead hold the hole, at any eye.
  for (const shape of ['tree', 'snowflake'] as FlatShapeId[])
    for (const eye of [4, 5, 8]) {
      const o = flatOutline(wasm, shape, 70).outline;
      const h = applyHolder(wasm, o, { kind: 'hole', eye, along: 0 });
      const top = hangingPoint(o);
      check(top[1] - h.eye[1] < 7.5 && insideShapes(h.footprint, [h.eye[0], h.eye[1] - eye / 2 - 1]), `${shape} 70 Ø ${eye}: the hole is in the knob on top (${(top[1] - h.eye[1]).toFixed(1)} mm down)`);
      check(distanceToOutline(h.footprint, h.eye) >= eye / 2 - 0.05, `${shape} 70 Ø ${eye}: the eye is open`);
    }
  if (process.env.VERBOSE) console.log(rows.join('\n'));
}

console.log(`\nflat fit: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
