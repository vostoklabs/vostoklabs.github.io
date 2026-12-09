// Section layout: the inside of a box divided into sections, as a tree of splits across
// (columns) and down (rows), each child carrying a weight. Millimetres in, rectangles out. No
// screen, no machine, no geometry kernel.
//
// The tree is always kept in normal form, so one layout has one way to be written:
//   1. a split has at least two children (a one-child split is replaced by its child);
//   2. a child never splits on its parent's axis (it is flattened into the parent), so axes
//      alternate down the tree;
//   3. weights are positive and the children of one split sum to 1000, in steps of 0.001;
//   4. at most MAX_SECTIONS sections and MAX_DEPTH levels of splits.
//
// Sizes are weights, not millimetres, so a box that changes size keeps its proportions with no
// drift. Millimetres are worked in whole hundredths, shared out by largest remainder, so the
// sections and the dividers between them always add up to the inside exactly.
//
// Every edit is pure, returns a tree in normal form, and hands back the same object when it
// changes nothing (a no-op must not look like a change to a settings sync or an undo stack).

/** `x`: sections side by side (columns). `y`: sections one behind the other (rows); y runs from
 *  the back of the box to the front. */
export type Axis = 'x' | 'y';
/** Stable across edits; handed out from `Layout.next`. */
export type SectionId = number;

/** A rectangle inside the box, mm: x across, y from the back, w across, d front to back. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface Leaf<D = unknown> {
  kind: 'leaf';
  id: SectionId;
  /** Owned by the module (an insert, say). Part of the layout's value, so it saves and syncs
   *  with it. */
  data?: D;
  /** Raises this section's minimum, mm (a holder pocket that must fit its item). */
  min?: { w: number; d: number };
}

export interface Kid<D = unknown> {
  weight: number;
  node: Node<D>;
}

export interface Split<D = unknown> {
  kind: 'split';
  axis: Axis;
  kids: Kid<D>[];
}

export type Node<D = unknown> = Leaf<D> | Split<D>;

export interface Layout<D = unknown> {
  v: 1;
  root: Node<D>;
  /** The next section id to hand out. */
  next: SectionId;
  /** Reserved for joining two neighbouring sections (the wall between them left out). Not
   *  offered yet; pairs naming a section that no longer exists are dropped. */
  open?: [SectionId, SectionId][];
}

/** What the module decides, mm. */
export interface Rules {
  /** The wall between two sections. */
  divider: number;
  /** The smallest inside size of a section, either way. */
  minSection: number;
}

export interface Placed {
  id: SectionId;
  rect: Rect;
}

/** A divider that can be dragged. `at` is its centre line, `lo`..`hi` how far it may go before a
 *  section on either side would fall under its minimum, all mm along `axis`. `spans` is the
 *  divider itself. */
export interface Handle {
  /** Child indices from the root to the split this divider belongs to. */
  path: number[];
  /** The divider sits between child `index` and child `index + 1`. */
  index: number;
  axis: Axis;
  at: number;
  lo: number;
  hi: number;
  /** The two children either side of it, end to end: the divider at the middle of `from`..`to`
   *  makes them the same size. */
  from: number;
  to: number;
  spans: Rect;
}

export const MAX_SECTIONS = 64;
export const MAX_DEPTH = 6;

/** A split's weights sum to 1000. */
const TOTAL = 1000;
/** ...which is this many thousandths. */
const MICRO = 1_000_000;
/** Drags land on whole half millimetres of section size. */
const SNAP = 50;

/* ------------------------------------------------------------------ arithmetic */

/** Millimetres to whole hundredths, and back. */
const U = (mm: number) => Math.round(mm * 100);
const mm = (u: number) => u / 100;

/** Share `total` whole units in proportion to `parts` (whole numbers), summing to `total` exactly:
 *  largest remainder, ties to the earlier part. Exact for the sizes used here (under 2^53). */
function share(total: number, parts: readonly number[]): number[] {
  const n = parts.length;
  if (n === 0) return [];
  if (total <= 0) return parts.map(() => 0);
  let sum = 0;
  for (const p of parts) sum += p;
  const ps = sum > 0 ? parts : parts.map(() => 1);
  if (sum <= 0) sum = n;
  const out: number[] = new Array(n);
  const rem: number[] = new Array(n);
  let given = 0;
  for (let i = 0; i < n; i++) {
    const p = total * ps[i]!;
    const q = Math.floor(p / sum);
    out[i] = q;
    rem[i] = p - q * sum;
    given += q;
  }
  const order = [...out.keys()].sort((a, b) => rem[b]! - rem[a]! || a - b);
  for (let k = 0; k < total - given; k++) out[order[k % n]!]!++;
  return out;
}

/** A split's weights as whole thousandths summing to exactly MICRO, every one at least 1. When
 *  they already are (the normal case) they come back as they are. */
function microOf(weights: readonly number[]): number[] {
  const ints = weights.map((w) => Math.round(w * 1000));
  const exact = weights.every((w, i) => w > 0 && Math.abs(w * 1000 - ints[i]!) < 1e-6) && ints.every((v) => v >= 1);
  if (exact && ints.reduce((a, b) => a + b, 0) === MICRO) return ints;
  // Anything else (a loaded file's weights, a product of two weights): rescale to MICRO.
  let sum = 0;
  for (const w of weights) sum += Math.max(0, w);
  const n = weights.length;
  const out: number[] = new Array(n);
  const rem: number[] = new Array(n);
  let given = 0;
  for (let i = 0; i < n; i++) {
    const p = sum > 0 ? (Math.max(0, weights[i]!) / sum) * MICRO : MICRO / n;
    out[i] = Math.floor(p);
    rem[i] = p - out[i]!;
    given += out[i]!;
  }
  const order = [...out.keys()].sort((a, b) => rem[b]! - rem[a]! || a - b);
  for (let k = 0; k < MICRO - given; k++) out[order[k % n]!]!++;
  // Every weight stays positive: a zero takes one thousandth from the largest.
  for (let i = 0; i < n; i++) {
    if (out[i]! >= 1) continue;
    let big = 0;
    for (let j = 1; j < n; j++) if (out[j]! > out[big]!) big = j;
    out[big]!--;
    out[i] = 1;
  }
  return out;
}

const weightsOf = (micro: readonly number[]) => micro.map((m) => m / 1000);

/** Weights that reproduce these sizes (whole hundredths) exactly when solved. */
const weightsForSizes = (sizes: readonly number[]) => weightsOf(share(MICRO, sizes));

/* ------------------------------------------------------------------ walking the tree */

interface RectU {
  x: number;
  y: number;
  w: number;
  d: number;
}

const toU = (r: Rect): RectU => ({ x: U(r.x), y: U(r.y), w: U(r.w), d: U(r.d) });
const toMm = (r: RectU): Rect => ({ x: mm(r.x), y: mm(r.y), w: mm(r.w), d: mm(r.d) });
const along = (r: RectU, axis: Axis) => (axis === 'x' ? r.w : r.d);
const startOf = (r: RectU, axis: Axis) => (axis === 'x' ? r.x : r.y);

/** Each child's size along the split's axis, whole hundredths. */
function kidSizes(split: Split<unknown>, len: number, divU: number): number[] {
  const free = Math.max(0, len - (split.kids.length - 1) * divU);
  return share(free, microOf(split.kids.map((k) => k.weight)));
}

function kidRects(split: Split<unknown>, rect: RectU, divU: number, sizes = kidSizes(split, along(rect, split.axis), divU)): RectU[] {
  let at = startOf(rect, split.axis);
  return sizes.map((s) => {
    const r = split.axis === 'x' ? { x: at, y: rect.y, w: s, d: rect.d } : { x: rect.x, y: at, w: rect.w, d: s };
    at += s + divU;
    return r;
  });
}

function visit<D>(node: Node<D>, rect: RectU, divU: number, path: number[], fn: (node: Node<D>, rect: RectU, path: number[]) => void) {
  fn(node, rect, path);
  if (node.kind !== 'split') return;
  const rects = kidRects(node, rect, divU);
  node.kids.forEach((k, i) => visit(k.node, rects[i]!, divU, [...path, i], fn));
}

function nodeAt<D>(root: Node<D>, path: readonly number[]): Node<D> | null {
  let n: Node<D> = root;
  for (const i of path) {
    if (n.kind !== 'split') return null;
    const k = n.kids[i];
    if (!k) return null;
    n = k.node;
  }
  return n;
}

function rectAt<D>(root: Node<D>, rect: RectU, divU: number, path: readonly number[]): RectU {
  let n: Node<D> = root;
  let r = rect;
  for (const i of path) {
    const s = n as Split<D>;
    r = kidRects(s, r, divU)[i]!;
    n = s.kids[i]!.node;
  }
  return r;
}

function replaceAt<D>(root: Node<D>, path: readonly number[], fn: (n: Node<D>) => Node<D>): Node<D> {
  if (path.length === 0) return fn(root);
  const s = root as Split<D>;
  const i = path[0]!;
  const kids = s.kids.slice();
  kids[i] = { weight: kids[i]!.weight, node: replaceAt(kids[i]!.node, path.slice(1), fn) };
  return { kind: 'split', axis: s.axis, kids };
}

function pathOf<D>(node: Node<D>, id: SectionId, path: number[] = []): number[] | null {
  if (node.kind === 'leaf') return node.id === id ? path : null;
  for (let i = 0; i < node.kids.length; i++) {
    const p = pathOf(node.kids[i]!.node, id, [...path, i]);
    if (p) return p;
  }
  return null;
}

const countLeaves = (n: Node<unknown>): number => (n.kind === 'leaf' ? 1 : n.kids.reduce((a, k) => a + countLeaves(k.node), 0));
const depthOf = (n: Node<unknown>): number => (n.kind === 'leaf' ? 0 : 1 + Math.max(...n.kids.map((k) => depthOf(k.node))));
const idsOf = (n: Node<unknown>, out: number[] = []): number[] => {
  if (n.kind === 'leaf') out.push(n.id);
  else for (const k of n.kids) idsOf(k.node, out);
  return out;
};

/* ------------------------------------------------------------------ normal form */

function normNode<D>(node: Node<D>): Node<D> {
  if (node.kind === 'leaf') return node;
  let changed = false;
  const kids: Kid<D>[] = [];
  for (const k of node.kids) {
    const n = normNode(k.node);
    if (n !== k.node) changed = true;
    if (n.kind === 'split' && n.axis === node.axis) {
      // Flatten: the grandchildren join this split, each with its share of the child's weight.
      const sub = microOf(n.kids.map((g) => g.weight));
      n.kids.forEach((g, i) => kids.push({ weight: (k.weight * sub[i]!) / MICRO, node: g.node }));
      changed = true;
    } else kids.push(n === k.node ? k : { weight: k.weight, node: n });
  }
  if (kids.length === 1) return kids[0]!.node;
  const micro = microOf(kids.map((k) => k.weight));
  const fixed = kids.map((k, i) => (Math.abs(k.weight * 1000 - micro[i]!) < 1e-6 ? k : { weight: micro[i]! / 1000, node: k.node }));
  if (fixed.some((k, i) => k !== kids[i])) changed = true;
  return changed ? { kind: 'split', axis: node.axis, kids: fixed } : node;
}

/** The layout in normal form; the same object when it already is. Also drops `open` pairs that
 *  name a section that no longer exists, and keeps `next` above every id. */
export function normalise<D>(l: Layout<D>): Layout<D> {
  const root = normNode(l.root);
  const ids = idsOf(root);
  const have = new Set(ids);
  const open = l.open?.filter(([a, b]) => a !== b && have.has(a) && have.has(b));
  const keepOpen = !l.open || open!.length === l.open.length;
  const next = Math.max(l.next, Math.max(...ids) + 1);
  if (root === l.root && keepOpen && next === l.next) return l;
  return { ...l, root, next, ...(l.open ? { open: keepOpen ? l.open : open } : {}) };
}

/* ------------------------------------------------------------------ build and read */

const leaf = <D>(id: SectionId): Leaf<D> => ({ kind: 'leaf', id });
const evenSplit = <D>(axis: Axis, nodes: Node<D>[]): Split<D> => {
  const w = weightsOf(share(MICRO, nodes.map(() => 1)));
  return { kind: 'split', axis, kids: nodes.map((node, i) => ({ weight: w[i]!, node })) };
};

/** An even grid, columns outermost, 1 to 8 each way. Ids run 1..n in reading order: the back row
 *  first, left to right. */
export function makeGrid<D = unknown>(cols: number, rows: number): Layout<D> {
  const c = Math.min(8, Math.max(1, Math.round(cols) || 1));
  const r = Math.min(8, Math.max(1, Math.round(rows) || 1));
  const id = (row: number, col: number) => row * c + col + 1;
  const column = (col: number): Node<D> =>
    r === 1 ? leaf<D>(id(0, col)) : evenSplit<D>('y', Array.from({ length: r }, (_, row) => leaf<D>(id(row, col))));
  const root: Node<D> = c === 1 ? column(0) : evenSplit<D>('x', Array.from({ length: c }, (_, col) => column(col)));
  return { v: 1, root, next: c * r + 1 };
}

function evenWeights(s: Split<unknown>): boolean {
  const m = microOf(s.kids.map((k) => k.weight));
  return Math.max(...m) - Math.min(...m) <= 1;
}

/** `{ cols, rows }` when the layout is an even grid (either way round), else null. */
export function asGrid(l: Layout<unknown>): { cols: number; rows: number } | null {
  const root = l.root;
  if (root.kind === 'leaf') return { cols: 1, rows: 1 };
  if (!evenWeights(root)) return null;
  const n = root.kids.length;
  if (root.kids.every((k) => k.node.kind === 'leaf')) return root.axis === 'x' ? { cols: n, rows: 1 } : { cols: 1, rows: n };
  const inner = root.kids.map((k) => k.node);
  const m = inner[0]!.kind === 'split' ? inner[0]!.kids.length : 0;
  const plain = inner.every((s) => s.kind === 'split' && s.axis !== root.axis && s.kids.length === m && evenWeights(s) && s.kids.every((g) => g.node.kind === 'leaf'));
  if (!plain) return null;
  return root.axis === 'x' ? { cols: n, rows: m } : { cols: m, rows: n };
}

/** Every section, in reading order: the back row first, left to right. */
export function leaves<D>(l: Layout<D>): Leaf<D>[] {
  const out: { leaf: Leaf<D>; x: number; y: number; i: number }[] = [];
  visit(l.root, { x: 0, y: 0, w: 1e8, d: 1e8 }, 0, [], (n, r) => {
    if (n.kind === 'leaf') out.push({ leaf: n, x: r.x, y: r.y, i: out.length });
  });
  return out.sort((a, b) => a.y - b.y || a.x - b.x || a.i - b.i).map((o) => o.leaf);
}

/** Every section's rectangle in `interior`. The rectangles never overlap, the gap between two
 *  neighbours is exactly `r.divider`, and rectangles and gaps fill the inside exactly (to 0.01 mm).
 *  Same input, same output. */
export function solve<D>(l: Layout<D>, interior: Rect, r: Rules): Placed[] {
  const out: Placed[] = [];
  visit(l.root, toU(interior), U(r.divider), [], (n, rect) => {
    if (n.kind === 'leaf') out.push({ id: n.id, rect: toMm(rect) });
  });
  return out;
}

/** Every divider that can be dragged, with its limits. */
export function handles<D>(l: Layout<D>, interior: Rect, r: Rules): Handle[] {
  const divU = U(r.divider);
  const out: Handle[] = [];
  visit(l.root, toU(interior), divU, [], (n, rect, path) => {
    if (n.kind !== 'split') return;
    const rects = kidRects(n, rect, divU);
    const mins = n.kids.map((k) => minU(k.node, n.axis, r));
    for (let i = 0; i + 1 < rects.length; i++) {
      const a = rects[i]!;
      const b = rects[i + 1]!;
      const end = startOf(a, n.axis) + along(a, n.axis);
      const spans = n.axis === 'x' ? { x: end, y: rect.y, w: divU, d: rect.d } : { x: rect.x, y: end, w: rect.w, d: divU };
      out.push({
        path,
        index: i,
        axis: n.axis,
        at: mm(end + divU / 2),
        lo: mm(startOf(a, n.axis) + mins[i]! + divU / 2),
        hi: mm(startOf(b, n.axis) + along(b, n.axis) - mins[i + 1]! - divU / 2),
        from: mm(startOf(a, n.axis)),
        to: mm(startOf(b, n.axis) + along(b, n.axis)),
        spans: toMm(spans),
      });
    }
  });
  return out;
}

/* ------------------------------------------------------------------ limits */

function minU(node: Node<unknown>, axis: Axis, r: Rules): number {
  if (node.kind === 'leaf') {
    const own = node.min ? (axis === 'x' ? node.min.w : node.min.d) : 0;
    return Math.ceil(Math.max(r.minSection, own) * 100 - 1e-6);
  }
  const kids = node.kids.map((k) => minU(k.node, axis, r));
  if (node.axis === axis) return kids.reduce((a, b) => a + b, 0) + (kids.length - 1) * U(r.divider);
  return Math.max(...kids);
}

/** The smallest size a part of the tree can take along `axis`, mm: its sections at their minimum
 *  and its dividers. */
export const minExtent = (node: Node<unknown>, axis: Axis, r: Rules): number => mm(minU(node, axis, r));

/** The smallest inside of the box that fits every section and divider, mm. The box's own sliders
 *  stop here, so a box can never be made too small for its sections. */
export function minBox(l: Layout<unknown>, r: Rules): { w: number; d: number } {
  return { w: minExtent(l.root, 'x', r), d: minExtent(l.root, 'y', r) };
}

/** Whether a section can be split in two within this inside. False hides the control. */
export function canSplit<D>(l: Layout<D>, id: SectionId, axis: Axis, interior: Rect, r: Rules): boolean {
  const next = splitSection(l, id, axis);
  if (next === l) return false;
  const m = minBox(next, r);
  return U(m.w) <= U(interior.w) && U(m.d) <= U(interior.d);
}

/* ------------------------------------------------------------------ the state path */

/** Sizes for a split's children that keep each at its minimum, sharing the rest by weight
 *  (water-filling). When the minimums do not fit, the minimums: the box has to grow. */
function waterFill(free: number, micro: readonly number[], mins: readonly number[]): number[] {
  const n = mins.length;
  if (mins.reduce((a, b) => a + b, 0) >= free) return mins.slice();
  const pinned = new Array<boolean>(n).fill(false);
  for (;;) {
    let rest = free;
    const idx: number[] = [];
    for (let i = 0; i < n; i++) (pinned[i] ? (rest -= mins[i]!) : idx.push(i));
    const s = share(rest, idx.map((i) => micro[i]!));
    let more = false;
    idx.forEach((i, k) => {
      if (s[k]! < mins[i]!) (pinned[i] = true), (more = true);
    });
    if (!more) {
      const out = mins.slice();
      idx.forEach((i, k) => (out[i] = s[k]!));
      return out;
    }
  }
}

function fitNode<D>(node: Node<D>, wU: number, dU: number, divU: number, r: Rules): Node<D> {
  if (node.kind === 'leaf') return node;
  const len = node.axis === 'x' ? wU : dU;
  const free = Math.max(0, len - (node.kids.length - 1) * divU);
  const micro = microOf(node.kids.map((k) => k.weight));
  let sizes = share(free, micro);
  const mins = node.kids.map((k) => minU(k.node, node.axis, r));
  const refit = sizes.some((s, i) => s < mins[i]!);
  if (refit) sizes = waterFill(free, micro, mins);
  const weights = refit ? weightsForSizes(sizes) : null;
  let changed = refit;
  const kids = node.kids.map((k, i) => {
    const sub = fitNode(k.node, node.axis === 'x' ? sizes[i]! : wU, node.axis === 'x' ? dU : sizes[i]!, divU, r);
    if (sub !== k.node) changed = true;
    return weights || sub !== k.node ? { weight: weights ? weights[i]! : k.weight, node: sub } : k;
  });
  return changed ? { kind: 'split', axis: node.axis, kids } : node;
}

/** The layout with every section at least its minimum in this inside: each split gives a child
 *  under its minimum that minimum and shares the rest by weight. Idempotent, and the same object
 *  when nothing needs it. Run it after the box's own size is settled (clamped), never before. */
export function fitWeights<D>(l: Layout<D>, interior: Rect, r: Rules): Layout<D> {
  const root = fitNode(l.root, U(interior.w), U(interior.d), U(r.divider), r);
  return root === l.root ? l : { ...l, root };
}

/* ------------------------------------------------------------------ edits */

/** One more section, a strip along the whole of that edge. The strip takes 1/(n + 1) of the
 *  room and the others keep their proportions; the box keeps its size. */
export function addAtEdge<D>(l: Layout<D>, edge: 'right' | 'bottom' | 'left' | 'top'): Layout<D> {
  if (countLeaves(l.root) >= MAX_SECTIONS) return l;
  const axis: Axis = edge === 'right' || edge === 'left' ? 'x' : 'y';
  const atEnd = edge === 'right' || edge === 'bottom';
  const kids: Kid<D>[] = l.root.kind === 'split' && l.root.axis === axis ? l.root.kids : [{ weight: TOTAL, node: l.root }];
  const n = kids.length;
  const scaled = kids.map((k) => ({ weight: (k.weight * n) / (n + 1), node: k.node }));
  const add: Kid<D> = { weight: TOTAL / (n + 1), node: leaf<D>(l.next) };
  const out = normalise({ ...l, root: { kind: 'split', axis, kids: atEnd ? [...scaled, add] : [add, ...scaled] }, next: l.next + 1 });
  return depthOf(out.root) > MAX_DEPTH ? l : out;
}

/** The section cut in two halves along `axis` (`x`: side by side). The new half keeps the
 *  section's data (its insert, say). */
export function splitSection<D>(l: Layout<D>, id: SectionId, axis: Axis): Layout<D> {
  if (countLeaves(l.root) >= MAX_SECTIONS) return l;
  const path = pathOf(l.root, id);
  if (!path) return l;
  const old = nodeAt(l.root, path) as Leaf<D>;
  const half: Leaf<D> = { kind: 'leaf', id: l.next, ...(old.data !== undefined ? { data: old.data } : {}) };
  const parentPath = path.slice(0, -1);
  const parent = path.length ? (nodeAt(l.root, parentPath) as Split<D>) : null;
  const i = path[path.length - 1]!;
  const root =
    parent && parent.axis === axis
      ? replaceAt(l.root, parentPath, (p) => {
          const kids = (p as Split<D>).kids.slice();
          const w = kids[i]!.weight / 2;
          kids.splice(i, 1, { weight: w, node: old }, { weight: w, node: half });
          return { kind: 'split', axis, kids };
        })
      : replaceAt(l.root, path, () => ({ kind: 'split', axis, kids: [{ weight: TOTAL / 2, node: old }, { weight: TOTAL / 2, node: half }] }));
  const out = normalise({ ...l, root, next: l.next + 1 });
  return depthOf(out.root) > MAX_DEPTH ? l : out;
}

/** The section gone; the one before it (or after it, for the first) takes its room. The last
 *  section stays. */
export function removeSection<D>(l: Layout<D>, id: SectionId): Layout<D> {
  const path = pathOf(l.root, id);
  if (!path || path.length === 0) return l;
  const i = path[path.length - 1]!;
  const root = replaceAt(l.root, path.slice(0, -1), (p) => {
    const kids = (p as Split<D>).kids.slice();
    const j = i > 0 ? i - 1 : 1;
    kids[j] = { weight: kids[j]!.weight + kids[i]!.weight, node: kids[j]!.node };
    kids.splice(i, 1);
    return { kind: 'split', axis: (p as Split<D>).axis, kids };
  });
  return normalise({ ...l, root });
}

/** A split with its children at these sizes (whole hundredths). */
const withSizes = <D>(s: Split<D>, sizes: readonly number[]): Split<D> => {
  const w = weightsForSizes(sizes);
  return { kind: 'split', axis: s.axis, kids: s.kids.map((k, i) => ({ weight: w[i]!, node: k.node })) };
};

/** Two neighbouring children of one split trade size: child `i` becomes `a` hundredths, child `j`
 *  takes the rest of the pair, each held at its minimum. Then everything inside is refitted. */
function trade<D>(l: Layout<D>, path: readonly number[], i: number, j: number, a: number, interior: Rect, r: Rules, snap = 0): Layout<D> {
  const s = nodeAt(l.root, path);
  if (!s || s.kind !== 'split' || !s.kids[i] || !s.kids[j]) return l;
  const divU = U(r.divider);
  const rect = rectAt(l.root, toU(interior), divU, path);
  const sizes = kidSizes(s, along(rect, s.axis), divU);
  const pair = sizes[i]! + sizes[j]!;
  const lo = minU(s.kids[i]!.node, s.axis, r);
  const hi = pair - minU(s.kids[j]!.node, s.axis, r);
  if (lo > hi) return l;
  // A drag that ends where it began changes nothing, even off the snap grid.
  if (snap && Math.abs(a - sizes[i]!) < snap / 2) return l;
  const want = snap ? Math.round(a / snap) * snap : a;
  const size = Math.min(hi, Math.max(lo, want));
  if (size === sizes[i]) return l;
  const next = sizes.slice();
  next[i] = size;
  next[j] = pair - size;
  return fitWeights({ ...l, root: replaceAt(l.root, path, (n) => withSizes(n as Split<D>, next)) }, interior, r);
}

/** A divider dragged to `toMm` (its centre line, mm along its axis). The section before it lands
 *  on a whole half millimetre (on the hundredth with `exact`, for a drag snapped to an even split),
 *  and the divider stops where either side would fall under its minimum. */
export function moveDivider<D>(l: Layout<D>, h: Handle, toMm: number, interior: Rect, r: Rules, opts: { exact?: boolean } = {}): Layout<D> {
  const s = nodeAt(l.root, h.path);
  if (!s || s.kind !== 'split' || s.axis !== h.axis) return l;
  const divU = U(r.divider);
  const rect = rectAt(l.root, toU(interior), divU, h.path);
  const sizes = kidSizes(s, along(rect, s.axis), divU);
  let start = startOf(rect, s.axis);
  for (let k = 0; k < h.index; k++) start += sizes[k]! + divU;
  return trade(l, h.path, h.index, h.index + 1, U(toMm) - divU / 2 - start, interior, r, opts.exact ? 0 : SNAP);
}

/** A section's inside size typed along `axis`, mm. It takes from the next section (the one
 *  before, for the last) and stops at the minimum. A section that spans the whole box that way
 *  has no size to type, and the layout comes back as it was. */
export function setSectionSize<D>(l: Layout<D>, id: SectionId, axis: Axis, size: number, interior: Rect, r: Rules): Layout<D> {
  const path = pathOf(l.root, id);
  if (!path) return l;
  for (let k = path.length - 1; k >= 0; k--) {
    const anc = nodeAt(l.root, path.slice(0, k)) as Split<D>;
    if (anc.axis !== axis) continue;
    const i = path[k]!;
    const j = i < anc.kids.length - 1 ? i + 1 : i - 1;
    return trade(l, path.slice(0, k), i, j, U(size), interior, r);
  }
  return l;
}

/** What `setSectionSize` can make a section along `axis`, mm: its size now, its minimum, and the
 *  most its neighbour can give while keeping its own minimum. Null when the section spans the box
 *  that way (it has no size to type), or the id is not there. */
export function sizeRange<D>(l: Layout<D>, id: SectionId, axis: Axis, interior: Rect, r: Rules): { size: number; lo: number; hi: number } | null {
  const path = pathOf(l.root, id);
  if (!path) return null;
  for (let k = path.length - 1; k >= 0; k--) {
    const at = path.slice(0, k);
    const anc = nodeAt(l.root, at) as Split<D>;
    if (anc.axis !== axis) continue;
    const i = path[k]!;
    const j = i < anc.kids.length - 1 ? i + 1 : i - 1;
    const divU = U(r.divider);
    const sizes = kidSizes(anc, along(rectAt(l.root, toU(interior), divU, at), axis), divU);
    const lo = minU(anc.kids[i]!.node, axis, r);
    const hi = sizes[i]! + sizes[j]! - minU(anc.kids[j]!.node, axis, r);
    return { size: mm(sizes[i]!), lo: mm(lo), hi: mm(Math.max(lo, hi)) };
  }
  return null;
}

/** How many sections stand side by side (`x`) or one behind the other (`y`) where this section is:
 *  its split's children when that split runs along `axis`, else 1 (it is the only one that way).
 *  0 for an id the layout does not have. */
export function countOf<D>(l: Layout<D>, id: SectionId, axis: Axis): number {
  const path = pathOf(l.root, id);
  if (!path) return 0;
  if (!path.length) return 1;
  const parent = nodeAt(l.root, path.slice(0, -1)) as Split<D>;
  return parent.axis === axis ? parent.kids.length : 1;
}

/** That count made `n` (1 to 8), the Columns and Rows steppers for a picked section. More: new
 *  sections join the end, each with an even share, the others keeping their proportions (so even
 *  stays even). Fewer: sections leave from the end, never the picked one, and the rest share their
 *  room in proportion. At a count of 1 the section itself is cut into `n` even parts. The section
 *  keeps its id throughout (as the first part when it is cut), and new sections take its data. */
export function setCount<D>(l: Layout<D>, id: SectionId, axis: Axis, n: number): Layout<D> {
  const want = Math.min(8, Math.max(1, Math.round(n) || 1));
  const path = pathOf(l.root, id);
  if (!path) return l;
  const have = countOf(l, id, axis);
  if (want === have) return l;
  const old = nodeAt(l.root, path) as Leaf<D>;
  const fresh = (k: number): Leaf<D> => ({ kind: 'leaf', id: l.next + k, ...(old.data !== undefined ? { data: old.data } : {}) });
  const add = want - have;
  if (add > 0 && countLeaves(l.root) + add > MAX_SECTIONS) return l;
  let root: Node<D>;
  if (have === 1) {
    const parts: Node<D>[] = [old, ...Array.from({ length: add }, (_, k) => fresh(k))];
    root = replaceAt(l.root, path, () => evenSplit(axis, parts));
  } else {
    const at = path[path.length - 1]!;
    root = replaceAt(l.root, path.slice(0, -1), (p) => {
      const kids = (p as Split<D>).kids;
      if (add > 0) {
        const scaled = kids.map((k) => ({ weight: (k.weight * have) / want, node: k.node }));
        return { kind: 'split', axis, kids: [...scaled, ...Array.from({ length: add }, (_, k) => ({ weight: TOTAL / want, node: fresh(k) }))] };
      }
      // Leave from the end, passing over the picked section; normal form rescales what stays.
      const drop = new Set<number>();
      for (let i = kids.length - 1; i >= 0 && drop.size < -add; i--) if (i !== at) drop.add(i);
      return { kind: 'split', axis, kids: kids.filter((_, i) => !drop.has(i)) };
    });
  }
  const out = normalise({ ...l, root, next: l.next + Math.max(0, add) });
  return depthOf(out.root) > MAX_DEPTH ? l : out;
}

function evenNode<D>(node: Node<D>, deep: boolean): Node<D> {
  if (node.kind === 'leaf') return node;
  const kids = deep ? node.kids.map((k) => ({ k, n: evenNode(k.node, true) })) : node.kids.map((k) => ({ k, n: k.node }));
  const w = weightsOf(share(MICRO, node.kids.map(() => 1)));
  const same = kids.every(({ k, n }, i) => n === k.node && Math.abs(k.weight - w[i]!) < 1e-9);
  return same ? node : { kind: 'split', axis: node.axis, kids: kids.map(({ n }, i) => ({ weight: w[i]!, node: n })) };
}

/** Equal sizes: in the split at `path`, or everywhere when no path is given. */
export function equalise<D>(l: Layout<D>, path?: number[]): Layout<D> {
  if (!path) {
    const root = evenNode(l.root, true);
    return root === l.root ? l : normalise({ ...l, root });
  }
  const target = nodeAt(l.root, path);
  if (target?.kind !== 'split' || evenNode(target, false) === target) return l;
  return normalise({ ...l, root: replaceAt(l.root, path, (n) => evenNode(n, false)) });
}

/* ------------------------------------------------------------------ files and links */

type EncNode = number | { id: number; d?: unknown; min?: { w: number; d: number } } | (string | [number, EncNode])[];

/** The layout as compact arrays for a project file or a share link: a split is
 *  `[axis, [weight, child], ...]`, a section its id (or `{ id, d, min }` when it carries data). */
export function encode(l: Layout<unknown>): { v: 1; next: number; root: EncNode; open: [number, number][] } {
  const enc = (n: Node<unknown>): EncNode =>
    n.kind === 'leaf'
      ? n.data === undefined && !n.min
        ? n.id
        : { id: n.id, ...(n.data !== undefined ? { d: n.data } : {}), ...(n.min ? { min: { ...n.min } } : {}) }
      : [n.axis, ...n.kids.map((k): [number, EncNode] => [k.weight, enc(k.node)])];
  return { v: 1, next: l.next, root: enc(l.root), open: (l.open ?? []).map(([a, b]) => [a, b]) };
}

const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1;
const isSize = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** A layout from a file or a link: strict on structure, tolerant on numbers (weights are rescaled).
 *  Anything malformed, ids that repeat, or a tree over the caps gives one section. */
export function decode<D = unknown>(raw: unknown): Layout<D> {
  const fallback = makeGrid<D>(1, 1);
  if (!raw || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) return fallback;
  const src = raw as { next?: unknown; root?: unknown; open?: unknown };
  const seen = new Set<number>();
  const bad = new Error('bad layout');
  const dec = (x: unknown, depth: number): Node<D> => {
    if (depth > MAX_SECTIONS) throw bad;
    if (isId(x) || (x && typeof x === 'object' && !Array.isArray(x))) {
      const o = (isId(x) ? { id: x } : x) as { id?: unknown; d?: unknown; min?: { w?: unknown; d?: unknown } };
      if (!isId(o.id) || seen.has(o.id) || seen.size >= MAX_SECTIONS) throw bad;
      seen.add(o.id);
      const min = o.min && isSize(o.min.w) && isSize(o.min.d) ? { w: o.min.w, d: o.min.d } : undefined;
      return { kind: 'leaf', id: o.id, ...(o.d !== undefined ? { data: o.d as D } : {}), ...(min ? { min } : {}) };
    }
    if (!Array.isArray(x) || (x[0] !== 'x' && x[0] !== 'y') || x.length < 2) throw bad;
    const kids = x.slice(1).map((k): Kid<D> => {
      if (!Array.isArray(k) || k.length !== 2 || !isSize(k[0])) throw bad;
      return { weight: k[0], node: dec(k[1], depth + 1) };
    });
    return { kind: 'split', axis: x[0], kids };
  };
  try {
    const root = dec(src.root, 0);
    const ids = [...seen];
    const open = Array.isArray(src.open)
      ? src.open.filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && isId(p[0]) && isId(p[1]))
      : [];
    const next = Math.max(isId(src.next) ? src.next : 1, Math.max(...ids) + 1);
    const l = normalise<D>({ v: 1, root, next, ...(open.length ? { open: open.map(([a, b]) => [a, b] as [number, number]) } : {}) });
    return depthOf(l.root) > MAX_DEPTH ? fallback : l;
  } catch {
    return fallback;
  }
}
