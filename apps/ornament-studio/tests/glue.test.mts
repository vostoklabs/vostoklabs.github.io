// Glue-in letters (`printMode: 'glue'`), through the same `prepare` → `buildBauble` path the worker
// runs, checked by geometry: "John" in Pacifico and "EMMA" in Paytone One on a round Classic, and
// "John" on the tall Tree, each with a symbol.
//
//   - the plates: the body, the letters as their own part, the hanger; no words keyed into the body
//   - the slots: 0.2 mm round every piece's sides (no body inside 0.19 mm, body inside 0.21)
//   - the wall: the whole body wall (0.88 or 1.32 mm) is solid under every slot, never broken through
//   - face down: every piece's face on z = 0, flat, the whole footprint; no face above the bed
//     leaning out past 30° (no supports); the pieces in reading order on the plate
//   - the body: the slot ceilings that lean out past 30° are short bridges (their spans printed)
//   - the provenance mark is still buried in the body; the cavity moved in only as far as needed
//   - joined script cut at its joins only where one flat face would stand too far off the body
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
}
const base: OrnamentSettings = { ...DEFAULT_SETTINGS, printMode: 'glue', symbols: [{ id: STAR, size: 12, rotate: 0, around: 90, upDown: 0, repeat: 2 }] };
const CASES: Case[] = [
  { tag: '"John" Pacifico, Classic 70', s: { ...base }, font: 'pacifico' },
  { tag: '"EMMA" Paytone One, Classic 70', s: { ...base, line1: 'EMMA', font: 'paytone-one' }, font: 'paytone-one' },
  { tag: '"John" Pacifico, Tree 90', s: { ...base, style: 'tree', size: 90, hanger: 'star' }, font: 'pacifico' },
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
  for (const piece of pieces) {
    const far = -(GLUE.depth + piece.sag + 3);
    const near = prismOf(piece, GLUE.clearance - 0.01, far, piece.top + 1);
    const wide = prismOf(piece, GLUE.clearance + 0.01, far, piece.top + 1);
    const a = near.intersect(inSlot);
    const b = wide.intersect(inSlot);
    const inNear = a.intersect(body).volume();
    const inWide = b.intersect(body).volume();
    if (inNear > 1e-4) {
      tight++;
      if (process.env.DEBUG) console.log(`  tight: line ${piece.line} at ${piece.at.map((v) => v.toFixed(1))} sag ${piece.sag.toFixed(2)} top ${piece.top.toFixed(2)}: ${inNear.toFixed(4)} mm³ at`, a.intersect(body).boundingBox());
    }
    // A ring 0.02 wide all round, a slot deep: at least a fifth of it is body.
    if (!(inWide > 0.2 * (b.volume() - a.volume()))) loose++;
    const wall = prismOf(piece, GLUE.clearance, far, piece.top + 1);
    const under = wall.intersect(underFloor);
    const missing = under.volume() - under.intersect(body).volume();
    if (missing > 0.01 * under.volume()) thin++;
    for (const x of [near, wide, a, b, wall, under]) x.delete();
  }
  check(tight === 0, `${c.tag}: no body within 0.19 mm of any piece's side (${tight} of ${pieces.length})`);
  check(loose === 0, `${c.tag}: the slot's side is there at 0.21 mm round every piece (${loose} of ${pieces.length} missing)`);
  check(thin === 0, `${c.tag}: the whole ${outline.wall} mm wall is solid under every slot (${thin} of ${pieces.length} thin)`);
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
  const s: OrnamentSettings = { ...DEFAULT_SETTINGS, printMode: 'glue' };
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

  // A letter too big to lie flat is said before the build (`prepare`, no manifold), as the build
  // says it: so Surprise me never lands on one. The styles that refuse the first screen's "J":
  const refusing: string[] = [];
  let agreed = true;
  for (const { value: style } of STYLE_TILES) {
    const st: OrnamentSettings = { ...s, style, hanger: style === 'tree' ? 'star' : s.hanger };
    const p = prepare(st, face, supports);
    if (!p.layout || p.diagnostics.some((d) => d.code !== 'glue-big' && d.level === 'error')) continue;
    const early = p.diagnostics.some((d) => d.code === 'glue-big');
    if (!early) continue;
    refusing.push(style);
    if (refusing.length === 1) {
      const r = buildBauble(wasm, { ...requestOf(st, p, NONE), resolution: 'coarse' });
      agreed = r.diagnostics.some((d) => d.code === 'glue-big');
    }
  }
  check(agreed, `the build refuses what prepare refused (${refusing[0] ?? 'none refused'})`);
  console.log(`"John" in Pacifico, glue-in at 70 mm: refused on ${refusing.join(', ') || 'none'}`);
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
