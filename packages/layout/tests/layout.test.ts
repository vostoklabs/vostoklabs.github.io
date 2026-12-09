// The section layout's promises, pinned. Each numbered block is one invariant: random trees and
// boxes from a seeded generator (the same run every time), plus the two tray pictures the
// layout was designed against.
//
// Run: pnpm --filter @vostok/layout test
import {
  addAtEdge,
  asGrid,
  canSplit,
  countOf,
  decode,
  encode,
  equalise,
  fitWeights,
  handles,
  leaves,
  makeGrid,
  minBox,
  moveDivider,
  normalise,
  removeSection,
  setSectionSize,
  sizeRange,
  setCount,
  solve,
  splitSection,
  MAX_DEPTH,
  MAX_SECTIONS,
  type Layout,
  type Node,
  type Rect,
  type Rules,
} from '../src/index';

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    if (failures <= 30) console.error('FAIL', what);
  }
}

/** mulberry32: a seeded generator, so a failure reproduces. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = rng(20261107);
const int = (lo: number, hi: number) => lo + Math.floor(R() * (hi - lo + 1));
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(R() * xs.length)]!;

const U = (mm: number) => Math.round(mm * 100);
const box = (w: number, d: number, x = 0, y = 0): Rect => ({ x, y, w, d });
const ids = (l: Layout) => leaves(l).map((s) => s.id);

/** A random edit, the way a person makes them in the editor. */
function randomEdit(l: Layout, inside: Rect, r: Rules): Layout {
  const sec = pick(ids(l));
  switch (int(0, 7)) {
    case 0:
      return addAtEdge(l, pick(['right', 'bottom', 'left', 'top'] as const));
    case 1:
    case 2: {
      const axis = pick(['x', 'y'] as const);
      return canSplit(l, sec, axis, inside, r) ? splitSection(l, sec, axis) : l;
    }
    case 3:
      return removeSection(l, sec);
    case 4: {
      const hs = handles(l, inside, r);
      if (!hs.length) return l;
      const h = pick(hs);
      return moveDivider(l, h, h.lo - 20 + R() * (h.hi - h.lo + 40), inside, r);
    }
    case 5:
      return setSectionSize(l, sec, pick(['x', 'y'] as const), R() * 120, inside, r);
    case 6:
      return equalise(l, R() < 0.5 ? undefined : []);
    default:
      return makeGrid(int(1, 8), int(1, 8));
  }
}

/** A random layout: a grid, then a run of edits in a roomy box. */
function randomLayout(r: Rules): Layout {
  let l: Layout = makeGrid(int(1, 4), int(1, 4));
  const inside = box(400, 400);
  for (let i = int(0, 25); i > 0; i--) l = randomEdit(l, inside, r);
  return l;
}

/** Normal form, checked from scratch rather than by asking normalise. */
function isNormal(l: Layout): string | null {
  const seen = new Set<number>();
  let depth = 0;
  const walk = (n: Node, d: number, parentAxis: string | null): string | null => {
    depth = Math.max(depth, d);
    if (n.kind === 'leaf') {
      if (seen.has(n.id)) return `id ${n.id} twice`;
      seen.add(n.id);
      return null;
    }
    if (n.kids.length < 2) return 'a split with one child';
    if (n.axis === parentAxis) return 'a split on its parent axis';
    let sum = 0;
    for (const k of n.kids) {
      const m = k.weight * 1000;
      if (!(k.weight > 0) || Math.abs(m - Math.round(m)) > 1e-6) return `weight ${k.weight}`;
      sum += Math.round(m);
    }
    if (sum !== 1_000_000) return `weights sum to ${sum / 1000}`;
    for (const k of n.kids) {
      const e = walk(k.node, d + 1, n.axis);
      if (e) return e;
    }
    return null;
  };
  const e = walk(l.root, 0, null);
  if (e) return e;
  if (seen.size > MAX_SECTIONS) return `${seen.size} sections`;
  if (depth > MAX_DEPTH) return `depth ${depth}`;
  if (l.next <= Math.max(...seen)) return `next ${l.next} not above every id`;
  return null;
}

/** Every section at least its minimum (whole hundredths). */
function aboveMin(l: Layout, inside: Rect, r: Rules): boolean {
  return solve(l, inside, r).every((p) => U(p.rect.w) >= U(r.minSection) && U(p.rect.d) >= U(r.minSection));
}

/** Rectangles that never overlap and, with exact gaps, fill the inside: checked in hundredths. */
function tiles(l: Layout, inside: Rect, r: Rules): string | null {
  const rs = solve(l, inside, r).map((p) => ({ x: U(p.rect.x), y: U(p.rect.y), w: U(p.rect.w), d: U(p.rect.d) }));
  const I = { x: U(inside.x), y: U(inside.y), w: U(inside.w), d: U(inside.d) };
  const g = U(r.divider);
  for (const a of rs) {
    if (a.w < 0 || a.d < 0) return 'a negative size';
    if (a.x < I.x || a.y < I.y || a.x + a.w > I.x + I.w || a.y + a.d > I.y + I.d) return 'a section outside the inside';
  }
  for (let i = 0; i < rs.length; i++)
    for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i]!;
      const b = rs[j]!;
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d) return 'two sections overlap';
    }
  // Every edge that is not the inside's own faces another section exactly one divider away.
  for (const a of rs) {
    if (a.x + a.w < I.x + I.w && !rs.some((b) => b.x === a.x + a.w + g && b.y < a.y + a.d && a.y < b.y + b.d)) return 'a right edge with no neighbour one divider away';
    if (a.y + a.d < I.y + I.d && !rs.some((b) => b.y === a.y + a.d + g && b.x < a.x + a.w && a.x < b.x + b.w)) return 'a front edge with no neighbour one divider away';
  }
  // Sections plus dividers make up the inside's whole area. A split's own rectangle is the box
  // round its sections (they reach its edges), so its dividers' area is read from solve's output,
  // not re-derived the way solve works it out.
  const byId = new Map(solve(l, inside, r).map((p) => [p.id, { x0: U(p.rect.x), y0: U(p.rect.y), x1: U(p.rect.x) + U(p.rect.w), y1: U(p.rect.y) + U(p.rect.d) }]));
  let dividers = 0;
  const bbox = (n: Node): { x0: number; y0: number; x1: number; y1: number } => {
    if (n.kind === 'leaf') return byId.get(n.id)!;
    const bs = n.kids.map((k) => bbox(k.node));
    const b = { x0: Math.min(...bs.map((q) => q.x0)), y0: Math.min(...bs.map((q) => q.y0)), x1: Math.max(...bs.map((q) => q.x1)), y1: Math.max(...bs.map((q) => q.y1)) };
    dividers += (n.kids.length - 1) * g * (n.axis === 'x' ? b.y1 - b.y0 : b.x1 - b.x0);
    return b;
  };
  const all = bbox(l.root);
  if (all.x0 !== I.x || all.y0 !== I.y || all.x1 !== I.x + I.w || all.y1 !== I.y + I.d) return "the sections do not reach the inside's edges";
  const area = rs.reduce((s, a) => s + a.w * a.d, 0) + dividers;
  if (area !== I.w * I.d) return `sections and dividers cover ${area} of ${I.w * I.d}`;
  return null;
}

const RULES: Rules[] = [
  { divider: 2, minSection: 8 },
  { divider: 1.32, minSection: 8 },
  { divider: 0.87, minSection: 5 },
  { divider: 1.77, minSection: 12 },
];

// ---- 1. solve tiles the inside exactly ---------------------------------------------------------
for (let t = 0; t < 400; t++) {
  const r = pick(RULES);
  const l = randomLayout(r);
  const m = minBox(l, r);
  const inside = box(m.w + R() * 200, m.d + R() * 200, R() * 30, R() * 30);
  const e = tiles(l, inside, r);
  check(!e, `1. tiling, try ${t}: ${e}`);
  check(JSON.stringify(solve(l, inside, r)) === JSON.stringify(solve(l, inside, r)), `1. same input, same output, try ${t}`);
}

// ---- 2. every edit returns normal form; normalise then changes nothing --------------------------
for (let t = 0; t < 60; t++) {
  const r = pick(RULES);
  let l: Layout = makeGrid(int(1, 8), int(1, 8));
  const inside = box(int(150, 400), int(150, 400));
  for (let i = 0; i < 40; i++) {
    l = randomEdit(l, inside, r);
    const e = isNormal(l);
    check(!e, `2. normal form after edit ${i} of run ${t}: ${e}`);
    check(normalise(l) === l, `2. normalise is identity on an edited layout (run ${t}, edit ${i})`);
  }
}
{
  // A tree written by hand the long way normalises to the short way: one-child splits collapse,
  // same-axis children flatten, weights rescale.
  const long = decode({ v: 1, next: 4, root: ['x', [1, ['y', [5, ['x', [1, 1], [1, 2]]]]], [2, 3]] });
  check(!isNormal(long), `2. a long-hand tree comes out normal: ${isNormal(long)}`);
  check(long.root.kind === 'split' && long.root.axis === 'x' && long.root.kids.length === 3, '2. same-axis splits flatten into one of three');
  const sz = solve(long, box(100, 50), { divider: 0, minSection: 1 }).map((p) => p.rect.w);
  const want = [100 / 6, 100 / 6, 200 / 3];
  check(sz.every((v, i) => Math.abs(v - want[i]!) <= 0.01) && U(sz.reduce((a, b) => a + b, 0)) === 10000, `2. flattened weights keep the proportions: ${sz}`);
  // An edit that changes nothing hands back the same object.
  const g = makeGrid(3, 2);
  const inside = box(120, 80);
  const r = RULES[0]!;
  const one = makeGrid(1, 1);
  check(removeSection(one, 1) === one, '2. removing the last section is a no-op');
  check(equalise(g) === g, '2. equalising an even grid is a no-op');
  check(splitSection(g, 999, 'x') === g, '2. splitting a section that does not exist is a no-op');
  const rows = makeGrid(1, 3);
  check(setSectionSize(rows, 1, 'x', 40, inside, r) === rows, '2. a section that spans the box has no width to type');
  const h = handles(g, inside, r)[0]!;
  check(moveDivider(g, h, h.at, inside, r) === g, '2. a divider dropped where it was is a no-op');
}

// ---- 3. fitWeights: idempotent, and the same object when nothing needs it ----------------------
for (let t = 0; t < 300; t++) {
  const r = pick(RULES);
  const l = randomLayout(r);
  const m = minBox(l, r);
  const inside = box(m.w + R() * 60, m.d + R() * 60);
  const f = fitWeights(l, inside, r);
  check(fitWeights(f, inside, r) === f, `3. fitWeights twice is fitWeights once (try ${t})`);
  check(!isNormal(f), `3. fitted layout in normal form (try ${t}): ${isNormal(f)}`);
  check(aboveMin(f, inside, r), `3. after fitWeights no section is under the minimum (try ${t})`);
  const sorted = (x: Layout) => JSON.stringify(ids(x).sort((a, b) => a - b));
  check(sorted(f) === sorted(l), `3. fitWeights keeps every section (try ${t})`);
}
{
  const g = makeGrid(4, 3);
  check(fitWeights(g, box(200, 150), RULES[0]!) === g, '3. a layout that fits comes back as the same object');
}

// ---- 4. decode(encode(l)) solves the same ------------------------------------------------------
for (let t = 0; t < 300; t++) {
  const r = pick(RULES);
  const l = randomLayout(r);
  const m = minBox(l, r);
  const inside = box(m.w + R() * 100, m.d + R() * 100);
  const back = decode(JSON.parse(JSON.stringify(encode(l))));
  check(JSON.stringify(solve(back, inside, r)) === JSON.stringify(solve(l, inside, r)), `4. round trip through a file, try ${t}`);
  check(back.next === l.next, `4. next id survives the round trip, try ${t}`);
}
{
  const withData = splitSection(decode({ v: 1, next: 2, root: { id: 1, d: { insert: 'round' }, min: { w: 20, d: 30 } } }), 1, 'x');
  const back = decode(JSON.parse(JSON.stringify(encode(withData))));
  const [a, b] = leaves(back);
  check(JSON.stringify(a?.data) === '{"insert":"round"}' && JSON.stringify(b?.data) === '{"insert":"round"}', '4. section data survives, and a split half keeps it');
  check(a?.min?.w === 20 && a?.min?.d === 30 && !b?.min, '4. a section minimum survives; the new half does not inherit it');
  // Strict on structure: anything malformed is one section.
  const bad: unknown[] = [null, 7, 'x', { v: 2, root: 1 }, { v: 1 }, { v: 1, root: ['z', [1, 1]] }, { v: 1, root: ['x', [0, 1], [1, 2]] },
    { v: 1, root: ['x', [1, 1], [1, 1]] }, { v: 1, root: ['x', [1, 1], [-1, 2]] }, { v: 1, root: 1.5 }, { v: 1, root: ['x', [1, 1], 'oops'] },
    { v: 1, root: ['x', ...Array.from({ length: 65 }, (_, i) => [1, i + 1])] }];
  for (const raw of bad) {
    const l = decode(raw);
    check(l.root.kind === 'leaf' && l.next === 2, `4. malformed input gives one section: ${JSON.stringify(raw)?.slice(0, 60)}`);
  }
  // Tolerant on numbers: weights rescale, `next` rises above every id, unknown open pairs drop.
  const loose = decode({ v: 1, next: 1, root: ['y', [3, 4], [1, 9]], open: [[4, 9], [4, 77], 'x'] });
  check(!isNormal(loose) && loose.next === 10, '4. loose numbers are made good');
  check(JSON.stringify(loose.open) === '[[4,9]]', `4. open pairs naming missing sections drop: ${JSON.stringify(loose.open)}`);
  // Seven levels of alternating splits is over the depth cap.
  let deep: unknown = 1;
  for (let i = 0; i < 7; i++) deep = [i % 2 ? 'x' : 'y', [1, deep], [1, 100 + i]];
  check(decode({ v: 1, root: deep }).root.kind === 'leaf', '4. a tree deeper than the cap gives one section');
}

// ---- 5. asGrid(makeGrid(c, r)) is { cols: c, rows: r } -------------------------------------------
for (let c = 1; c <= 8; c++)
  for (let r = 1; r <= 8; r++) {
    const g = asGrid(makeGrid(c, r));
    check(g?.cols === c && g?.rows === r, `5. asGrid(makeGrid(${c}, ${r})) = ${JSON.stringify(g)}`);
    // Rows outermost reads back the same.
    const rowsFirst = decode({ v: 1, root: r === 1 ? (c === 1 ? 1 : ['x', ...Array.from({ length: c }, (_, i) => [1, i + 1])]) : ['y', ...Array.from({ length: r }, (_, j) => [1, c === 1 ? j + 1 : ['x', ...Array.from({ length: c }, (_, i) => [1, j * c + i + 1])]])] });
    const g2 = asGrid(rowsFirst);
    check(g2?.cols === c && g2?.rows === r, `5. rows outermost, ${c} x ${r}: ${JSON.stringify(g2)}`);
    check(JSON.stringify(ids(makeGrid(c, r))) === JSON.stringify(Array.from({ length: c * r }, (_, i) => i + 1)), `5. makeGrid(${c}, ${r}) numbers in reading order`);
  }
{
  const g = makeGrid(3, 2);
  check(asGrid(splitSection(g, 1, 'x')) === null, '5. a split section is not a grid');
  check(asGrid(addAtEdge(makeGrid(2, 2), 'bottom')) === null, '5. a full-width strip under two columns is not a grid');
  const h = handles(makeGrid(3, 1), box(120, 60), RULES[0]!)[0]!;
  check(asGrid(moveDivider(makeGrid(3, 1), h, h.at + 10, box(120, 60), RULES[0]!)) === null, '5. uneven columns are not a grid');
  check(JSON.stringify(asGrid(addAtEdge(makeGrid(2, 1), 'right'))) === '{"cols":3,"rows":1}', '5. "+" on the right of two even columns makes three even columns');
}

// ---- 6. Ian's two tray pictures: a 96 x 96 inside, 2.0 mm dividers ---------------------------
{
  const r: Rules = { divider: 2, minSection: 8 };
  const inside = box(96, 96);
  const show = (l: Layout) => solve(l, inside, r).map((p) => `${p.rect.w.toFixed(1)}x${p.rect.d.toFixed(1)}`).join(' ');

  // Picture 1: a column of two 50.0 x 47.0 beside one 44.0 x 96.0.
  const p1 = decode({ v: 1, next: 4, root: ['x', [50, ['y', [1, 1], [1, 2]]], [44, 3]] });
  check(show(p1) === '50.0x47.0 50.0x47.0 44.0x96.0', `6. picture 1 as a tree: ${show(p1)}`);
  // ...and made the way a person makes it: two columns, split the left one, type 50.
  let e1: Layout = makeGrid(2, 1);
  e1 = splitSection(e1, 1, 'y');
  e1 = setSectionSize(e1, 1, 'x', 50, inside, r);
  check(show(e1) === '50.0x47.0 50.0x47.0 44.0x96.0', `6. picture 1 by edits: ${show(e1)}`);

  // Picture 2: six rows of 48.9 x 14.3, then 22.0 x 96.0 and 21.1 x 96.0.
  const six = (base: number) => ['y', ...Array.from({ length: 6 }, (_, i) => [1, base + i])];
  const p2 = decode({ v: 1, next: 9, root: ['x', [48.9, six(1)], [22, 7], [21.1, 8]] });
  const want2 = [...Array(6).fill('48.9x14.3'), '22.0x96.0', '21.1x96.0'].join(' ');
  check(show(p2) === want2, `6. picture 2 as a tree: ${show(p2)}`);
  let e2: Layout = makeGrid(3, 1);
  for (let i = 0; i < 5; i++) e2 = splitSection(e2, 1, 'y');
  e2 = equalise(e2, [0]);
  e2 = setSectionSize(e2, 1, 'x', 48.9, inside, r);
  e2 = setSectionSize(e2, 2, 'x', 22, inside, r);
  check(show(e2) === want2, `6. picture 2 by edits: ${show(e2)}`);
  // The sizes are exact, not only rounded for show: 48.90 + 22.00 + 21.10 + 2 dividers = 96.
  const w2 = solve(p2, inside, r).map((p) => U(p.rect.w));
  check(w2[0] === 4890 && w2[6] === 2200 && w2[7] === 2110, `6. picture 2 widths to the hundredth: ${w2}`);

  // The size line at the default bin: two columns of 37.6 x 55.2 (80 x 60 outside, walls 1.77,
  // back 3.0, dividers 1.32).
  const bin = solve(makeGrid(2, 1), box(80 - 2 * 1.77, 60 - 1.77 - 3), { divider: 1.32, minSection: 8 });
  check(bin.every((p) => p.rect.w.toFixed(1) === '37.6' && p.rect.d.toFixed(1) === '55.2'), `6. default bin, two columns: ${JSON.stringify(bin.map((p) => p.rect))}`);
}

// ---- 7. after any sequence of edits, no section is under the minimum ---------------------------
// The state path: an edit, then the box's own minimum (the sliders stop at minBox), then
// fitWeights as the layout control's value.
for (let t = 0; t < 80; t++) {
  const r = pick(RULES);
  let l: Layout = makeGrid(int(1, 8), int(1, 8));
  let inside = box(int(30, 240), int(20, 150));
  for (let i = 0; i < 40; i++) {
    l = randomEdit(l, inside, r);
    const m = minBox(l, r);
    inside = box(Math.max(inside.w, m.w), Math.max(inside.d, m.d));
    l = fitWeights(l, inside, r);
    check(aboveMin(l, inside, r), `7. run ${t}, edit ${i}: every section at least ${r.minSection} mm`);
  }
}
{
  // The edits that know the box hold the minimum on their own, before any fitting.
  const r = RULES[0]!;
  const inside = box(100, 60);
  const g = makeGrid(3, 1);
  const h = handles(g, inside, r)[0]!;
  const dragged = moveDivider(g, h, -500, inside, r);
  check(aboveMin(dragged, inside, r) && U(solve(dragged, inside, r)[0]!.rect.w) === 800, '7. a divider dragged too far stops at the minimum');
  const typed = setSectionSize(g, 1, 'x', 500, inside, r);
  check(aboveMin(typed, inside, r) && U(solve(typed, inside, r)[1]!.rect.w) === 800, '7. a size typed too big stops where the neighbour hits its minimum');
  check(U(h.lo) === U(800 / 100 + 1), `7. the handle's own limit says where it stops: ${h.lo}`);
  // A drag lands on a whole half millimetre of section size.
  const snapped = moveDivider(g, h, h.at + 3.37, inside, r);
  check(U(solve(snapped, inside, r)[0]!.rect.w) % 50 === 0, `7. drags snap to 0.5 mm: ${solve(snapped, inside, r)[0]!.rect.w}`);
  // A section that cannot be split is said so before anyone tries.
  check(!canSplit(makeGrid(1, 1), 1, 'x', box(17, 40), r) && canSplit(makeGrid(1, 1), 1, 'x', box(18, 40), r), '7. canSplit: 18 mm holds two 8 mm sections and a 2 mm divider, 17 does not');
  check(JSON.stringify(minBox(decode({ v: 1, root: ['x', [1, ['y', [1, 1], [1, 2], [1, 3]]], [1, 4]] }), r)) === '{"w":18,"d":28}', '7. minBox: two columns, three rows in one');
}

// ---- 8. the box is settled before the layout is fitted ------------------------------------------
// A settings sync must clamp width and depth before it asks the layout for its value (in the app,
// width and depth come before `layout` in the controls map). This is why: a layout fitted to the
// box as loaded, then solved in the box after its clamp, can leave a section under the minimum;
// fitted after the clamp, it cannot.
{
  const r = RULES[0]!;
  const l = setSectionSize(makeGrid(3, 1), 1, 'x', 8, box(400, 60), r);
  const loaded = box(400, 60);
  const clamped = box(200 - 2 * 1.77, 60);
  check(!aboveMin(fitWeights(l, loaded, r), clamped, r), '8. fitted before the clamp: a section ends up under the minimum');
  check(aboveMin(fitWeights(l, clamped, r), clamped, r), '8. fitted after the clamp: every section at least the minimum');
}

// ---- 9. Columns and Rows for a picked section (countOf / setCount) -----------------------------
{
  const r: Rules = { divider: 2, minSection: 8 };
  const inside = box(96, 96);
  const show = (l: Layout) => solve(l, inside, r).map((p) => `${p.rect.w.toFixed(1)}x${p.rect.d.toFixed(1)}`).join(' ');

  // Picture 2 the way the editor makes it (the grid editor's walkthrough): "+" on the right twice,
  // type the left and the middle widths, then pick the left and press Rows + until it reads 6.
  let l: Layout = makeGrid(1, 1);
  l = addAtEdge(addAtEdge(l, 'right'), 'right');
  check(show(l) === '30.7x96.0 30.7x96.0 30.7x96.0', `9. two "+" make three even columns: ${show(l)}`);
  l = setSectionSize(l, 1, 'x', 48.9, inside, r);
  l = setSectionSize(l, 2, 'x', 22, inside, r);
  check(countOf(l, 1, 'y') === 1 && countOf(l, 1, 'x') === 3, '9. the left column: 1 row, in 3 columns');
  for (let n = 2; n <= 6; n++) {
    l = setCount(l, 1, 'y', countOf(l, 1, 'y') + 1);
    check(countOf(l, 1, 'y') === n, `9. Rows + reads ${n}: ${countOf(l, 1, 'y')}`);
  }
  const want2 = [...Array(6).fill('48.9x14.3'), '22.0x96.0', '21.1x96.0'].join(' ');
  check(show(l) === want2, `9. picture 2 by the editor's steps: ${show(l)}`);
  check(ids(l).includes(1) && !isNormal(l), '9. the picked section keeps its id, the tree stays normal');
  const rows = solve(l, inside, r).slice(0, 6).map((p) => U(p.rect.d));
  check(Math.max(...rows) - Math.min(...rows) <= 1, `9. the six rows are even to the hundredth: ${rows}`);

  // Fewer: from the end, never the picked one; even stays even.
  const three = setCount(makeGrid(1, 1), 1, 'x', 3); // ids 1, 2, 3
  const less = setCount(three, 3, 'x', 2);
  check(JSON.stringify(ids(less)) === '[1,3]', `9. Columns - with the last picked drops the one before it: ${ids(less)}`);
  check(show(less) === '47.0x96.0 47.0x96.0', `9. and the two left share the room evenly: ${show(less)}`);
  const one = setCount(three, 2, 'x', 1);
  check(JSON.stringify(ids(one)) === '[2]' && countOf(one, 2, 'x') === 1 && !isNormal(one), `9. down to 1 the split folds away: ${ids(one)}`);

  // Uneven keeps its proportions; the new one takes an even share.
  const uneven = setSectionSize(makeGrid(2, 1), 1, 'x', 60, inside, r); // 60 + 34
  const w = solve(setCount(uneven, 1, 'x', 3), inside, r).map((p) => p.rect.w);
  check(Math.abs(w[0]! / w[1]! - 60 / 34) < 0.01 && Math.abs(w[2]! - 92 / 3) < 0.02, `9. more columns: the others keep their proportions, the new one a third: ${w}`);

  // A divider knows the pair either side: at the middle of from..to the two are equal.
  const h = handles(uneven, inside, r)[0]!;
  check(h.from === 0 && h.to === 96, `9. a handle spans its pair: ${h.from}..${h.to}`);
  check(show(moveDivider(uneven, h, (h.from + h.to) / 2, inside, r)) === '47.0x96.0 47.0x96.0', '9. the middle of the pair makes them equal');
  const deep = handles(l, inside, r).find((x) => x.axis === 'y')!;
  check(Math.abs(deep.to - deep.from - (2 * 14.33 + 2)) < 0.02, `9. a row divider's pair is its two rows: ${deep.from}..${deep.to}`);

  // sizeRange: what the typed Width and Depth fields of a picked section run between.
  const rw = sizeRange(l, 1, 'x', inside, r);
  check(!!rw && rw.size === 48.9 && rw.lo === 8 && Math.abs(rw.hi - 62.9) < 1e-9, `9. the left column's width runs 8..62.9 and reads 48.9: ${JSON.stringify(rw)}`);
  const last = sizeRange(l, 3, 'x', inside, r);
  check(!!last && last.size === 21.1 && Math.abs(last.hi - 35.1) < 1e-9, `9. the last column trades with the one before it: ${JSON.stringify(last)}`);
  check(sizeRange(l, 2, 'y', inside, r) === null, '9. a section the full depth has no depth to type');
  check(sizeRange(l, 999, 'x', inside, r) === null, '9. an id not there has no range');
  for (const s of ids(l)) for (const axis of ['x', 'y'] as const) {
    const g = sizeRange(l, s, axis, inside, r);
    if (!g) continue;
    const top = setSectionSize(l, s, axis, g.hi + 50, inside, r);
    const now = solve(top, inside, r).find((p) => p.id === s)!.rect;
    check(Math.abs((axis === 'x' ? now.w : now.d) - g.hi) < 0.005, `9. typing past the range stops at its top (${s} ${axis})`);
  }

  // No-ops hand back the same object; counts are held to 1..8 and the section cap.
  check(setCount(l, 1, 'y', 6) === l && setCount(l, 999, 'y', 3) === l, '9. the same count, or an id not there, changes nothing');
  const single = makeGrid(1, 1);
  check(setCount(single, 1, 'x', 0) === single, '9. a count under 1 is 1');
  check(countOf(setCount(single, 1, 'x', 99), 1, 'x') === 8, '9. a count over 8 is 8');
  const full = makeGrid(8, 8);
  check(setCount(full, 1, 'x', 8) === full && setCount(full, 1, 'y', 1) !== full, `9. no ${MAX_SECTIONS + 1}th section, but fewer is fine`);

  // Random: any count on any section leaves a normal tree that keeps the section.
  for (let t = 0; t < 300; t++) {
    const rr = pick(RULES);
    const x0 = randomLayout(rr);
    const sec = pick(ids(x0));
    const axis = pick(['x', 'y'] as const);
    const n = int(1, 8);
    const x = setCount(x0, sec, axis, n);
    const bad = isNormal(x);
    check(!bad, `9. random: normal form after setCount (${bad})`);
    check(ids(x).includes(sec), '9. random: the picked section stays');
    check(x === x0 || countOf(x, sec, axis) === n || countOf(x, sec, axis) === 1, `9. random: the count is what was asked (${countOf(x, sec, axis)} for ${n})`);
  }
}

// ---- caps --------------------------------------------------------------------------------------
{
  let l: Layout = makeGrid(8, 8);
  check(addAtEdge(l, 'right') === l, `caps: no ${MAX_SECTIONS + 1}th section`);
  l = makeGrid(1, 1);
  for (let i = 0; i < 12; i++) l = splitSection(l, leaves(l).at(-1)!.id, i % 2 ? 'x' : 'y');
  check(!isNormal(l), `caps: deep splitting stays legal: ${isNormal(l)}`);
}

if (failures) {
  console.error(`${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`layout: ${checks} checks passed`);
