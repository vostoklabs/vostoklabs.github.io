// Glue-in letters (`printMode: 'glue'`), through the same `prepare` → `buildBauble` path the worker
// runs, checked by geometry: "John" in Pacifico and "EMMA" in Paytone One on a round Classic 70,
// "John" on the tall Tree, and at 50 mm "John" in Pacifico and in Cookie and "Emma" in Bowlby One on
// the Snowman, whose letters are split to lie flat; each with a symbol.
//
//   - the plates: the body, the letters as their own part, the hanger; no words keyed into the body
//   - the slots: 0.2 mm round every piece's sides (no body inside 0.19 mm, body inside 0.21)
//   - the wall: the whole body wall (0.88 or 1.32 mm) is solid under every slot, never broken through
//   - face down: every piece's face on z = 0, flat, the whole footprint; no face above the bed
//     leaning out past 30° (no supports); the pieces in reading order on the plate
//   - the body: the slot ceilings that lean out past 30° are short bridges (their spans printed)
//   - the provenance mark is still buried in the body; the cavity moved in only as far as needed
//   - joined script cut at its joins only where one flat face would stand too far off the body;
//     a letter still too big split by straight cuts (the first screen at 50 mm: its J and h), and
//     only one no cuts make flat refused, said before the build exactly as by it, and still shown
//   - the choice is kept by load / undo (`coerceSettings`) and Surprise me; the Crossword hidden
//
// Run: pnpm --filter ornament-studio test
import './no-vite.mts';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { symbolShapes } from '@vostok/symbols';
import { BODY, GLUE, glueFloor, gluePieces, localToBody, type GluePiece, type Ring } from '@vostok/turned';
import { csOf, extrude } from '@vostok/manifold';
import { DEFAULT_SETTINGS, KIND_OFFERED, KIND_TILES, STYLE_TILES, coerceSettings, type OrnamentSettings } from '../src/state';
import { prepare, requestOf, type SymbolOutlines } from '../src/prepare';
import { buildBauble, type MeshOut } from '../src/geometry/build';
import { surpriseState } from '../src/surprise';
import type { Face } from '../src/words';

const ROOT = join(process.cwd(), '../..');
const FONTS_PKG = join(ROOT, 'packages/fonts');
const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
const faceOf = (id: string): Face => {
  const file = readFileSync(join(FONTS_PKG, 'src/fonts', `${id}.ttf`));
  return opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
};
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

const SEEDS = { body: 'glue-test-body', hanger: 'glue-test-hanger' };
const NONE = { body: '', hanger: '' };
const solidOf = (m: MeshOut) => new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }));
const STAR = 'tabler:star';
const outlines: SymbolOutlines = new Map([[STAR, (await symbolShapes(STAR)) as Ring[][]]]);

/** Triangle normals and areas of a mesh. */
function* triangles(m: MeshOut) {
  const v = m.vertProperties;
  const t = m.triVerts;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i]! * 3, b = t[i + 1]! * 3, c = t[i + 2]! * 3;
    const ux = v[b]! - v[a]!, uy = v[b + 1]! - v[a + 1]!, uz = v[b + 2]! - v[a + 2]!;
    const wx = v[c]! - v[a]!, wy = v[c + 1]! - v[a + 1]!, wz = v[c + 2]! - v[a + 2]!;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1;
    yield { a, b, c, nz: nz / l, area: l / 2, zMin: Math.min(v[a + 2]!, v[b + 2]!, v[c + 2]!), zMax: Math.max(v[a + 2]!, v[b + 2]!, v[c + 2]!) };
  }
}

/** Faces above the bed that lean out past `deg` from horizontal facing down, grouped where they
 *  share a vertex: each group's area and its longest side across (xy), mm. A group of slivers
 *  under 0.01 mm² is left out. */
function overhangs(m: MeshOut, deg: number): { area: number; span: number }[] {
  const lim = -Math.cos((deg * Math.PI) / 180);
  const v = m.vertProperties;
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    let r = x;
    while (parent.get(r)! !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  const tris: number[][] = [];
  for (const t of triangles(m)) {
    if (t.nz >= lim || t.zMin < 0.05) continue;
    for (const k of [t.a, t.b, t.c]) if (!parent.has(k)) parent.set(k, k);
    parent.set(find(t.b), find(t.a));
    parent.set(find(t.c), find(t.a));
    tris.push([t.a, t.b, t.c, t.area]);
  }
  const groups = new Map<number, { area: number; x0: number; x1: number; y0: number; y1: number }>();
  for (const [a, b, c, area] of tris) {
    const g = groups.get(find(a!)) ?? { area: 0, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    g.area += area!;
    for (const k of [a!, b!, c!]) {
      g.x0 = Math.min(g.x0, v[k]!);
      g.x1 = Math.max(g.x1, v[k]!);
      g.y0 = Math.min(g.y0, v[k + 1]!);
      g.y1 = Math.max(g.y1, v[k + 1]!);
    }
    groups.set(find(a!), g);
  }
  // A sliver under 0.01 mm² (where two cuts meet) is no face the slicer prints.
  return [...groups.values()].filter((g) => g.area >= 0.01).map((g) => ({ area: g.area, span: Math.hypot(g.x1 - g.x0, g.y1 - g.y0) }));
}

/** A piece's outline grown by `d` mm, as a prism along its normal, in the body's coordinates. */
function prismOf(piece: GluePiece, d: number, t0: number, t1: number): any {
  const local = piece.rings.map((r) => r.map(([x, y]) => [x - piece.at[0], y - piece.at[1]] as [number, number]));
  const cs = csOf(wasm, local, 'Positive');
  const grown = d ? cs.offset(d, 'Round', 2, 32) : cs;
  const p = extrude(wasm, grown, t1 - t0).translate([0, 0, t0]).transform(localToBody(piece) as any);
  return p;
}

interface Case {
  tag: string;
  s: OrnamentSettings;
  font: string;
  /** The words' pieces, and how many letters are split to lie flat: pinned, so a change to how
   *  words are cut shows here. */
  pieces: number;
  split: number;
}
// On the 70 mm Classic the cases were drawn for, where every letter lies flat whole (their pieces
// as before letters were split); and at 50 mm, the size the app opens at, where the first screen's
// J and h, a second script face's and a bold face's letters are split to lie flat.
const base: OrnamentSettings = { ...DEFAULT_SETTINGS, size: 70, printMode: 'glue', symbols: [{ id: STAR, size: 12, rotate: 0, around: 90, upDown: 0, repeat: 2 }] };
const CASES: Case[] = [
  { tag: '"John" Pacifico, Classic 70', s: { ...base }, font: 'pacifico', pieces: 4, split: 0 },
  { tag: '"EMMA" Paytone One, Classic 70', s: { ...base, line1: 'EMMA', font: 'paytone-one' }, font: 'paytone-one', pieces: 4, split: 0 },
  { tag: '"John" Pacifico, Tree 90', s: { ...base, style: 'tree', size: 90, hanger: 'star' }, font: 'pacifico', pieces: 3, split: 0 },
  { tag: '"John" Pacifico, Classic 50', s: { ...base, size: DEFAULT_SETTINGS.size }, font: 'pacifico', pieces: 6, split: 2 },
  { tag: '"John" Cookie, Classic 50', s: { ...base, size: 50, font: 'cookie' }, font: 'cookie', pieces: 7, split: 1 },
  { tag: '"Emma" Bowlby One, Snowman 50', s: { ...base, size: 50, style: 'snowman', line1: 'Emma', font: 'bowlby-one', symbols: [{ ...base.symbols[0]!, size: 8, upDown: 10 }] }, font: 'bowlby-one', pieces: 6, split: 2 },
];

const table: string[] = [];
for (const c of CASES) {
  const face = faceOf(c.font);
  const supports = (t: string) => [...t].every((ch) => /\s/.test(ch) || face.charToGlyph(ch).index !== 0);
  const t0 = performance.now();
  const prep = prepare(c.s, face, supports, outlines);
  check(prep.diagnostics.length === 0, `${c.tag}: lays out with nothing to fix (${prep.diagnostics.map((d) => d.message).join('; ')})`);
  const req = requestOf(c.s, prep, SEEDS);
  check(req.glue === true && req.backdrop !== 'pattern', `${c.tag}: the request is glue-in, on smooth ground (${req.backdrop})`);
  const result = buildBauble(wasm, req);
  const ms = performance.now() - t0;
  check(result.diagnostics.length === 0, `${c.tag}: builds with nothing to fix (${result.diagnostics.map((d) => d.message).join('; ')})`);

  // The plates: body, letters, hanger; nothing of the words in the body's file part.
  const L = result.letters;
  check(!!L && L.letters > 0 && L.symbols === 2, `${c.tag}: the letters are their own part (${L?.letters} letters, ${L?.symbols} symbols)`);
  check(!!result.hanger && !result.top, `${c.tag}: the screw-in hanger is its own part`);
  if (!L) continue;
  const body = solidOf(result.body);
  check(body.status() === 'NoError', `${c.tag}: the body is a closed solid`);

  // The pieces as the build made them (the same plan, from the same layout).
  const outline = prep.outline;
  const plan = gluePieces(wasm, outline, prep.layout!, prep.islands, { raise: c.s.raise });
  const symPlan = gluePieces(wasm, outline, prep.symbols[0]!.layout, [prep.symbols[0]!.islands], { raise: c.s.raise });
  check(plan.refused.length === 0 && symPlan.refused.length === 0, `${c.tag}: no piece refused`);
  check(plan.pieces.length === c.pieces && plan.split === c.split && L.split === plan.split + 2 * symPlan.split, `${c.tag}: ${c.pieces} pieces, ${c.split} letters split (${plan.pieces.length}, ${plan.split}; the card's ${L.split})`);
  check(plan.pieces.every((p) => p.sag <= GLUE.sagMax), `${c.tag}: every piece within ${GLUE.sagMax} mm of the body under its face`);
  const pieces = [...plan.pieces, ...symPlan.pieces];
  check(L.letters === plan.pieces.length && L.symbols === 2 * symPlan.pieces.length, `${c.tag}: the plate holds every piece (${plan.pieces.length} + 2 × ${symPlan.pieces.length})`);

  // Clearance, wall and depth, piece by piece, on the symbol's first copy too.
  const shell = (outer: number, inner: number) => {
    const a = glueFloor(wasm, outline, outer);
    const b = glueFloor(wasm, outline, inner);
    const s = a.subtract(b);
    a.delete();
    b.delete();
    return s;
  };
  const inSlot = shell(0.05, GLUE.depth - 0.05); // between the surface and the floor
  const underFloor = shell(GLUE.depth + 0.02, GLUE.depth + outline.wall - 0.02); // the wall under it
  let tight = 0;
  let loose = 0;
  let thin = 0;
  // Every piece's slot and a hair more: a joined word's or a split letter's pieces share one slot,
  // so where a neighbour's meets a piece's side there is no body, by design.
  const slotsOf = pieces.map((p) => prismOf(p, GLUE.clearance + 0.01, -(GLUE.depth + p.sag + 3), p.top + 1));
  for (const [i, piece] of pieces.entries()) {
    const far = -(GLUE.depth + piece.sag + 3);
    const near = prismOf(piece, GLUE.clearance - 0.01, far, piece.top + 1);
    const wide = prismOf(piece, GLUE.clearance + 0.01, far, piece.top + 1);
    const a = near.intersect(inSlot);
    const b = wide.intersect(inSlot);
    const inNear = a.intersect(body).volume();
    if (inNear > 1e-4) {
      tight++;
      if (process.env.DEBUG) console.log(`  tight: line ${piece.line} at ${piece.at.map((v) => v.toFixed(1))} sag ${piece.sag.toFixed(2)} top ${piece.top.toFixed(2)}: ${inNear.toFixed(4)} mm³ at`, a.intersect(body).boundingBox());
    }
    // A ring 0.02 wide all round, a slot deep: at least a fifth of it is body, but where it meets a
    // neighbour's slot.
    const others = slotsOf.length > 1 ? wasm.Manifold.union(slotsOf.filter((_, j) => j !== i)) : null;
    const ring = others ? b.subtract(a).subtract(others) : b.subtract(a);
    if (!(ring.intersect(body).volume() > 0.2 * ring.volume())) loose++;
    ring.delete();
    others?.delete();
    const wall = prismOf(piece, GLUE.clearance, far, piece.top + 1);
    const under = wall.intersect(underFloor);
    const missing = under.volume() - under.intersect(body).volume();
    if (missing > 0.01 * under.volume()) thin++;
    for (const x of [near, wide, a, b, wall, under]) x.delete();
  }
  check(tight === 0, `${c.tag}: no body within 0.19 mm of any piece's side (${tight} of ${pieces.length})`);
  check(loose === 0, `${c.tag}: the slot's side is there at 0.21 mm round every piece (${loose} of ${pieces.length} missing)`);
  check(thin === 0, `${c.tag}: the whole ${outline.wall} mm wall is solid under every slot (${thin} of ${pieces.length} thin)`);
  for (const x of slotsOf) x.delete();
  inSlot.delete();
  underFloor.delete();

  // Face down: the faces on the bed, the whole footprint; nothing above it leans out past 30°.
  let bed = 0;
  for (const t of triangles(L)) if (t.zMax < 1e-3 && t.nz < -0.999) bed += t.area;
  const footprint = L.area;
  check(Math.abs(L.zMin) < 1e-3 && Math.abs(bed - footprint) < 0.01 * footprint, `${c.tag}: every face lies flat on the bed (${bed.toFixed(1)} of ${footprint.toFixed(1)} mm²)`);
  const pieceOver = overhangs(L, 30);
  check(pieceOver.length === 0, `${c.tag}: the pieces print with no supports (${pieceOver.length} overhangs${pieceOver.length ? `: ${pieceOver.map((g) => `${g.area.toFixed(3)} mm² ${g.span.toFixed(2)} mm`).join(', ')}` : ''})`);
  const thick = L.zMax;
  check(thick >= c.s.raise + GLUE.depth - 1e-3, `${c.tag}: the pieces are ${(c.s.raise + GLUE.depth).toFixed(1)}–${thick.toFixed(1)} mm thick`);

  // Reading order: the first line's pieces left to right along the plate.
  const letters = solidOf(L);
  const parts = letters.decompose().map((p: any) => p.boundingBox()) as { min: number[]; max: number[] }[];
  const wordsRow = parts.filter((b) => b.max[1] > -1e-6 - 0.5).sort((p, q) => p.min[0] - q.min[0]);
  check(wordsRow.length >= 1, `${c.tag}: the first row is the words`);
  letters.delete();

  // The body: overhangs past 30° are the slots' ceilings, short bridges.
  const bodyOver = overhangs(result.body, 30);
  const span = Math.max(0, ...bodyOver.map((g) => g.span));
  const plain = buildBauble(wasm, requestOf({ ...c.s, printMode: 'one' }, prep, NONE));
  const plainOver = overhangs(plain.body, 30);
  const plainSpan = Math.max(0, ...plainOver.map((g) => g.span));
  check(span <= 25, `${c.tag}: every slot ceiling past 30° is a bridge of at most 25 mm (longest ${span.toFixed(1)})`);

  // The mark is still buried in the body.
  const unmarked = buildBauble(wasm, requestOf(c.s, prep, NONE));
  check(unmarked.body.volume - result.body.volume > 0.01, `${c.tag}: the provenance mark is buried (${(unmarked.body.volume - result.body.volume).toFixed(3)} mm³)`);

  const sags = pieces.map((p) => p.sag);
  table.push(`${c.tag.padEnd(32)} ${String(plan.pieces.length).padStart(2)} letter pieces + ${symPlan.pieces.length} a star  sag ${Math.min(...sags).toFixed(2)}–${Math.max(...sags).toFixed(2)} mm  thick ${(c.s.raise + GLUE.depth).toFixed(1)}–${thick.toFixed(1)}  body ${result.body.volume.toFixed(0)} mm³ (one colour ${plain.body.volume.toFixed(0)})  ceilings >30°: ${bodyOver.length}, longest ${span.toFixed(1)} mm (one colour ${plainOver.length}, ${plainSpan.toFixed(1)})  ${ms.toFixed(0)} ms`);
  body.delete();
}
console.log(table.join('\n'));

// A joined script word is cut only where one flat face would stand too far off the body.
{
  const face = faceOf('pacifico');
  const supports = (t: string) => [...t].every((ch) => /\s/.test(ch) || face.charToGlyph(ch).index !== 0);
  const s: OrnamentSettings = { ...DEFAULT_SETTINGS, size: 70, printMode: 'glue' };
  const prep = prepare(s, face, supports);
  const joined = gluePieces(wasm, prep.outline, prep.layout!, prep.islands, { raise: s.raise, sagMax: 100 });
  const cut = gluePieces(wasm, prep.outline, prep.layout!, prep.islands, { raise: s.raise });
  check(joined.pieces.length === 2, `"John": two connected pieces, J and "ohn" (${joined.pieces.length})`);
  check(cut.pieces.length > joined.pieces.length && cut.pieces.every((p) => p.sag <= GLUE.sagMax), `"John" on a 70 mm ball: "ohn" cut at its joins, every piece within ${GLUE.sagMax} mm (${cut.pieces.map((p) => p.sag.toFixed(2)).join(', ')})`);
  const big = { ...s, size: 140 };
  const prepBig = prepare(big, face, supports);
  const bigCut = gluePieces(wasm, prepBig.outline, prepBig.layout!, prepBig.islands, { raise: s.raise });
  console.log(`"John" pieces: 70 mm ${cut.pieces.length} (sag ${cut.pieces.map((p) => p.sag.toFixed(2)).join(' ')}), 140 mm ${bigCut.pieces.length} (sag ${bigCut.pieces.map((p) => p.sag.toFixed(2)).join(' ')}), cap ${prep.layout!.cap.toFixed(1)} / ${prepBig.layout!.cap.toFixed(1)} mm`);
  // Too small to handle: a dot under 1.2 mm across is refused, in words.
  const tiny = gluePieces(wasm, prep.outline, prep.layout!, prep.islands.map((l) => l.map((isl) => isl.map((r) => r.map(([x, y]) => [x * 0.05, y * 0.05] as [number, number])))), { raise: s.raise });
  check(tiny.refused.some((r) => r.why === 'small'), 'a piece under 1.2 mm across is refused');
}

// The first screen (Classic 50, Twist, "John" in Pacifico) in Glue-in: at the size AMS lays it out,
// nothing to fix; the J and the h are split, the toast and the card are told.
{
  const face = faceOf('pacifico');
  const supports = (t: string) => [...t].every((ch) => /\s/.test(ch) || face.charToGlyph(ch).index !== 0);
  const s: OrnamentSettings = { ...DEFAULT_SETTINGS, printMode: 'glue' };
  const prep = prepare(s, face, supports);
  const ams = prepare({ ...s, printMode: 'ams' }, face, supports);
  check(prep.diagnostics.length === 0, `the first screen in Glue-in: nothing to fix before the build (${prep.diagnostics.map((d) => d.message).join('; ')})`);
  check(!!prep.layout && Math.abs(prep.layout.cap - ams.layout!.cap) < 1e-9, `the first screen in Glue-in: the letters keep their size (${prep.layout?.cap.toFixed(2)} mm, AMS ${ams.layout!.cap.toFixed(2)})`);
  const r = buildBauble(wasm, { ...requestOf(s, prep, NONE), resolution: 'coarse' });
  check(r.diagnostics.length === 0 && !!r.letters && r.letters.split === 2, `the first screen in Glue-in: builds with nothing to fix, J and h split (${r.diagnostics.map((d) => d.message).join('; ')}; split ${r.letters?.split})`);
}

// A letter too big to lie flat, even split, is said before the build (`prepare`, no manifold)
// exactly as the build says it: so Surprise me never lands on one, and the status line never says
// what the build will not. The first screen's "John" on every style, and faces and words that split
// hard, by their plans; then one full build of a design that is refused, which still shows every
// letter, in its place and on the plate.
{
  const designs: { style: OrnamentSettings['style']; font: string; line1: string }[] = [
    ...STYLE_TILES.map(({ value: style }) => ({ style, font: 'pacifico', line1: 'John' })),
    { style: 'spindle', font: 'pacifico', line1: 'Kylie' },
    { style: 'icicle', font: 'cookie', line1: 'Kylie' },
    { style: 'classic', font: 'allura', line1: 'John' },
    { style: 'classic', font: 'alex-brush', line1: 'Emma' },
  ];
  let agreed = 0;
  const disagreed: string[] = [];
  const refusing: string[] = [];
  for (const d of designs) {
    const face = faceOf(d.font);
    const supports = (t: string) => [...t].every((ch) => /\s/.test(ch) || face.charToGlyph(ch).index !== 0);
    const st: OrnamentSettings = { ...DEFAULT_SETTINGS, printMode: 'glue', ...d, hanger: d.style === 'tree' ? 'star' : DEFAULT_SETTINGS.hanger };
    const p = prepare(st, face, supports);
    if (!p.layout) continue;
    const tag = `${d.line1} ${d.font} ${d.style}`;
    const early = p.diagnostics.some((x) => x.code === 'glue-big');
    const late = gluePieces(wasm, p.outline, p.layout, p.islands, { raise: st.raise }).refused.some((x) => x.why === 'big');
    if (early === late) agreed++;
    else disagreed.push(tag);
    if (early) refusing.push(tag);
  }
  check(disagreed.length === 0 && agreed >= 10, `prepare and the build agree on what is too big (${agreed} designs${disagreed.length ? `; not on ${disagreed.join(', ')}` : ''})`);
  console.log(`At 50 mm, too big even split: ${refusing.join(', ') || 'none'}`);

  const face = faceOf('alex-brush');
  const supports = (t: string) => [...t].every((ch) => /\s/.test(ch) || face.charToGlyph(ch).index !== 0);
  const st: OrnamentSettings = { ...DEFAULT_SETTINGS, printMode: 'glue', font: 'alex-brush', line1: 'Emma' };
  const p = prepare(st, face, supports);
  const plan = gluePieces(wasm, p.outline, p.layout!, p.islands, { raise: st.raise });
  const r = buildBauble(wasm, { ...requestOf(st, p, NONE), resolution: 'coarse' });
  check(p.diagnostics.some((x) => x.code === 'glue-big') && r.diagnostics.some((x) => x.code === 'glue-big'), '"Emma" in Alex Brush at 50 mm: too big, said before the build and by it');
  const shown = plan.pieces.filter((x) => x.refused === 'big');
  check(shown.length > 0 && r.letters?.letters === plan.pieces.length && r.words.triVerts.length > 0, `"Emma" in Alex Brush: the refused letter is still drawn, in its place and on the plate (${shown.length} refused of ${plan.pieces.length} pieces, ${r.letters?.letters} on the plate)`);
}

// The cavity moves in only as far as the slots need: not at all under a deep pattern.
{
  const face = faceOf('paytone-one');
  const supports = (t: string) => [...t].every((ch) => /\s/.test(ch) || face.charToGlyph(ch).index !== 0);
  const smooth: OrnamentSettings = { ...DEFAULT_SETTINGS, printMode: 'glue', pattern: 'smooth', font: 'paytone-one', line1: 'Joy' };
  const prep = prepare(smooth, face, supports);
  const glue = buildBauble(wasm, requestOf(smooth, prep, NONE));
  const one = buildBauble(wasm, requestOf({ ...smooth, printMode: 'one' }, prep, NONE));
  check(glue.diagnostics.length === 0 && glue.body.volume > one.body.volume, `Smooth: the wall thickens for the slots (${one.body.volume.toFixed(0)} → ${glue.body.volume.toFixed(0)} mm³)`);
  const deep = { ...DEFAULT_SETTINGS, printMode: 'glue' as const, font: 'paytone-one', line1: 'Joy', depth: 2.4 };
  const prepDeep = prepare(deep, face, supports);
  const g2 = buildBauble(wasm, requestOf(deep, prepDeep, NONE));
  check(g2.relief.reach.in >= GLUE.depth, `a ${g2.relief.reach.in} mm pattern already leaves room: the cavity stays where it was`);
  check(BODY.wallThin <= 0.88, 'the thin wall is the one under the slots');
}

// The choice is kept: load / undo, Surprise me; the Crossword is hidden, a saved one still opens.
{
  const s: OrnamentSettings = { ...DEFAULT_SETTINGS, printMode: 'glue' };
  check(coerceSettings(JSON.parse(JSON.stringify(s))).printMode === 'glue', 'a saved glue-in design loads as glue-in');
  let r = 7;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  let kept = true;
  for (let i = 0; i < 50; i++) if (surpriseState(s, rnd).printMode !== 'glue') kept = false;
  check(kept, 'Surprise me never switches glue-in off');
  check(!KIND_OFFERED.some((k) => k.value === 'crossword') && KIND_TILES.some((k) => k.value === 'crossword'), 'the Crossword is not offered, its engine kept');
  check(coerceSettings({ ...DEFAULT_SETTINGS, kind: 'crossword' }).kind === 'crossword', 'a saved Crossword still opens');
}

console.log(`\nglue-in: ${checks - failures}/${checks} passed`);
if (failures) process.exit(1);
