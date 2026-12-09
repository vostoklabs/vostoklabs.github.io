// Names stacked into a tree: a flat ornament where the words ARE the structure.
//
// The tree is a frame: two slanted rails meeting at the top, a rung under every name, a star on
// the apex and, when there is a year, a trunk under the bottom rung holding it. Every name stands
// on its rung and sinks `weld` mm into it, so no letter is held by touch alone; the weld step then
// bridges whatever still floats (an i's dot, an umlaut, an apostrophe) to the letter nearest it.
// One piece, nothing that can fall off the plate.
//
// Units are millimetres, Y up. The layout is pure; `weldFamilyTree` runs the booleans through
// manifold (`wasm`), wherever the caller runs it.
import type { Pt, Ring, Shapes } from '@vostok/shapes';
import { bboxOf, mapShapes, signedArea, circleRing } from '@vostok/shapes';
import { starRing } from './blanks';
import { unionShapes, subtractShapes } from './csg2d';

/**
 * Text as islands: `size` is the letter size (cap height) in mm, the baseline on y = 0. Any x;
 * the layout centres each line on its own box. The caller loads the font first, so this is
 * synchronous (`getHorizontalContours` + `islandsFromContours` with a loaded face).
 */
export type TreeShaper = (text: string, size: number) => Shapes;

export interface FamilyTreeOptions {
  /** The width the tree is fitted to, mm. The letters grow or shrink until it is met. */
  width: number;
  /** The largest letter size (cap height), mm: a short list stops growing here. */
  maxCap: number;
  /** The smallest letter size, mm. Below it a name is wrapped, else the tree comes out wider. */
  minCap: number;
  /** Thickness of the rails, rungs and trunk in the plane, mm. Never below 2.4. */
  bar: number;
  /** How far each name sinks into its rung, mm. */
  weld: number;
  /** Half the angle at the top of the tree, degrees. */
  slope: number;
  /** The steepest the sides may go, degrees, when a long list would otherwise need letters under
   *  `minCap`: a slimmer tree before smaller letters or a wider ornament. */
  minSlope: number;
  /** Shortest names at the top, so the list makes a tree whatever order it was typed in. */
  sort: boolean;
  /** Text under the tree, in its trunk. Empty: no trunk. */
  year: string;
  /** A star on the apex. */
  star: boolean;
}

export const DEFAULT_FAMILY_TREE: FamilyTreeOptions = {
  width: 80,
  maxCap: 12,
  minCap: 5,
  bar: 2.4,
  weld: 0.4,
  slope: 24,
  minSlope: 14,
  sort: true,
  year: '',
  star: true,
};

/** The thinnest rung or rail the layout will draw: six 0.4 mm lines. */
export const MIN_TREE_BAR = 2.4;

export interface TreeRow {
  /** The text on this row: a whole name, or one half of a wrapped one. */
  text: string;
  /** Which entry of the input list it came from. */
  source: number;
  /** Baseline height, mm. */
  baseline: number;
  /** The letters, placed. */
  shapes: Shapes;
}

export interface TreeNote {
  kind: 'wrapped' | 'enlarged';
  /** The names it is about, as typed. */
  names: string[];
}

export interface FamilyTreeLayout {
  /** The letter size every name got, mm. */
  cap: number;
  rows: TreeRow[];
  /** Rails, rungs and trunk, as overlapping pieces: `weldFamilyTree` unions them. */
  frame: Shapes;
  star: Shapes;
  year: Shapes;
  /** Outer size of the whole ornament, mm. */
  width: number;
  height: number;
  /** What the layout had to do to keep every letter at least `minCap`. */
  notes: TreeNote[];
}

interface Line {
  text: string;
  source: number;
  /** Width at letter size 1, so a line's width at size c is `unit * c`. */
  unit: number;
}

/** Lay out a list of names as a tree. Blank lines are dropped; no names gives an empty frame. */
export function layoutFamilyTree(names: readonly string[], shaper: TreeShaper, options: Partial<FamilyTreeOptions> = {}): FamilyTreeLayout {
  const o = { ...DEFAULT_FAMILY_TREE, ...options };
  const bar = Math.max(MIN_TREE_BAR, o.bar);
  const minCap = Math.max(0.5, o.minCap);
  const maxCap = Math.max(minCap, o.maxCap);
  const slope = Math.max(5, Math.min(60, o.slope));
  const minSlope = Math.max(5, Math.min(slope, o.minSlope));
  const geometryAt = (deg: number) => geometryOf(bar, o.weld, Math.tan((deg * Math.PI) / 180));

  const widthCache = new Map<string, number>();
  const unitOf = (text: string): number => {
    let w = widthCache.get(text);
    if (w === undefined) {
      const b = bboxOf(shaper(text, 10));
      w = Number.isFinite(b.maxX - b.minX) ? (b.maxX - b.minX) / 10 : 0;
      widthCache.set(text, w);
    }
    return w;
  };

  let lines: Line[] = names
    .map((n, i) => ({ text: n.normalize('NFC').trim().replace(/\s+/g, ' '), source: i }))
    .filter((l) => l.text.length > 0)
    .map((l) => ({ ...l, unit: unitOf(l.text) }));
  if (o.sort) lines = lines.map((l, i) => ({ l, i })).sort((a, b) => a.l.unit - b.l.unit || a.i - b.i).map((x) => x.l);
  const year = o.year.normalize('NFC').trim();
  const yearUnit = year ? unitOf(year) : 0;

  // Fit to the width: the largest letters at the house slope; failing that, steeper sides, a degree
  // at a time, before any name is touched.
  const fit = (ls: Line[]): { cap: number; g: Geometry } | null => {
    for (let deg = slope; ; deg = Math.max(minSlope, deg - 1)) {
      const g = geometryAt(deg);
      const cap = solveCap(ls, yearUnit, g, o.width, minCap, maxCap);
      if (cap !== null) return { cap, g };
      if (deg <= minSlope) return null;
    }
  };
  const steep = geometryAt(minSlope);

  // Still too wide: wrap the name that sets the width at the space nearest its middle, while that
  // makes the tree narrower. A long list is not helped by more rows, so it is left alone.
  const notes: TreeNote[] = [];
  let fitted = fit(lines);
  const wrapped: string[] = [];
  while (fitted === null) {
    const at = bindingLine(lines, steep, minCap);
    const line = at === null ? null : lines[at]!;
    const halves = line ? splitName(line.text) : null;
    if (!line || !halves) break;
    const next = [...lines];
    next.splice(at!, 1, ...halves.map((text) => ({ text, source: line.source, unit: unitOf(text) })));
    if (widthAt(next, yearUnit, minCap, steep) >= widthAt(lines, yearUnit, minCap, steep) - 1e-9) break;
    lines = next;
    if (!wrapped.includes(names[line.source]!)) wrapped.push(names[line.source]!);
    fitted = fit(lines);
  }
  if (wrapped.length) notes.push({ kind: 'wrapped', names: wrapped });
  // Still too wide: the smallest letters on the slimmest tree, wider than asked. The note names
  // any name too long for the width on its own; none named means the list is too long.
  if (fitted === null) {
    fitted = { cap: minCap, g: steep };
    const alone = lines.filter((l) => widthAt([l], 0, minCap, steep) > o.width + 1e-9).map((l) => names[l.source]!);
    notes.push({ kind: 'enlarged', names: [...new Set(alone)] });
  }
  const { cap, g } = fitted;
  return { ...place(lines, year, yearUnit, cap, g, o.star, shaper), notes };
}

interface Geometry {
  bar: number;
  weld: number;
  /** tan of the half-angle. */
  t: number;
  /** cos of the half-angle. */
  cos: number;
}

function geometryOf(bar: number, weld: number, t: number): Geometry {
  return { bar, weld, t, cos: 1 / Math.sqrt(1 + t * t) };
}

/** The space between a name and the rail beside it, and between a name and the rung above. */
const sideGap = (cap: number) => Math.max(1, 0.15 * cap);
const topGap = (cap: number) => Math.max(1.2, 0.3 * cap);

/** One row's height: the letters, the clear space above them, the rung below less the weld. */
const pitchOf = (cap: number, g: Geometry) => topGap(cap) + cap - g.weld + g.bar;

/** How deep below the apex a row's letter tops must sit for a line `w` wide to clear both rails. */
const depthFor = (w: number, cap: number, g: Geometry) => (w / 2 + sideGap(cap) + g.bar / g.cos) / g.t;

/** Where the inner edges of the rails meet: no window starts above it. */
const innerApex = (g: Geometry) => g.bar / (g.cos * g.t);

/** Depth of row 0's letter tops at size `cap`: deep enough that every row clears the rails. */
function firstTop(lines: Line[], cap: number, g: Geometry): number {
  const p = pitchOf(cap, g);
  let d = innerApex(g) + topGap(cap);
  lines.forEach((l, i) => {
    d = Math.max(d, depthFor(l.unit * cap, cap, g) - i * p);
  });
  return d;
}

/** The ornament's width at size `cap`: the rails' spread at the bottom rung, or the trunk's. */
function widthAt(lines: Line[], yearUnit: number, cap: number, g: Geometry): number {
  const bottom = firstTop(lines, cap, g) + lines.length * pitchOf(cap, g);
  const trunk = yearUnit ? yearUnit * cap + 2 * sideGap(cap) + 2 * g.bar : 0;
  return Math.max(2 * bottom * g.t, trunk);
}

/** The largest size in [minCap, maxCap] whose tree is no wider than `width`, or null if none is. */
function solveCap(lines: Line[], yearUnit: number, g: Geometry, width: number, minCap: number, maxCap: number): number | null {
  if (widthAt(lines, yearUnit, minCap, g) > width + 1e-9) return null;
  if (widthAt(lines, yearUnit, maxCap, g) <= width) return maxCap;
  let lo = minCap;
  let hi = maxCap;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (widthAt(lines, yearUnit, mid, g) <= width) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo * 100) / 100;
}

/** The row whose name sets how far down the rows start at size `cap`, or null when none does. */
function bindingLine(lines: Line[], g: Geometry, cap: number): number | null {
  const p = pitchOf(cap, g);
  let best: number | null = null;
  let worst = innerApex(g) + topGap(cap);
  lines.forEach((l, i) => {
    const d = depthFor(l.unit * cap, cap, g) - i * p;
    if (d > worst + 1e-9) {
      worst = d;
      best = i;
    }
  });
  return best;
}

/** A name in two at the space nearest its middle, or null when it has none. */
export function splitName(text: string): [string, string] | null {
  const mid = text.length / 2;
  let at = -1;
  for (let i = 0; i < text.length; i++) if (text[i] === ' ' && (at < 0 || Math.abs(i - mid) < Math.abs(at - mid))) at = i;
  if (at <= 0 || at >= text.length - 1) return null;
  return [text.slice(0, at).trim(), text.slice(at + 1).trim()];
}

/** Everything at its final size. y = 0 is the bottom of the ornament. */
function place(lines: Line[], year: string, yearUnit: number, cap: number, g: Geometry, withStar: boolean, shaper: TreeShaper): FamilyTreeLayout {
  const p = pitchOf(cap, g);
  const top0 = lines.length ? firstTop(lines, cap, g) : innerApex(g) + topGap(cap);
  // Depths below the apex, then flipped to heights at the end.
  const rungTop = (i: number) => top0 + i * p + cap - g.weld;
  const bottom = lines.length ? rungTop(lines.length - 1) + g.bar : top0;
  const half = (d: number) => d * g.t;

  const pieces: Ring[] = [];
  const quad = (pts: Pt[]) => pieces.push(pts);
  // Rails, outer edge from the apex to the bottom, `bar` thick measured square to the rail.
  const inset = g.bar / g.cos;
  quad([[0, 0], [half(bottom), bottom], [half(bottom) - inset, bottom], [0, inset / g.t]]);
  quad([[0, 0], [0, inset / g.t], [-half(bottom) + inset, bottom], [-half(bottom), bottom]]);
  // A rung under each row, spanning the rails.
  for (let i = 0; i < lines.length; i++) {
    const a = rungTop(i);
    const b = a + g.bar;
    quad([[-half(a), a], [half(a), a], [half(b), b], [-half(b), b]]);
  }

  let trunkBottom = bottom;
  const yearShapes: Shapes = [];
  const rows: TreeRow[] = [];
  const toHeight = (d: number) => -d;
  if (year) {
    const yw = yearUnit * cap;
    const inner = yw / 2 + sideGap(cap);
    // Posts start inside the bottom rung, and a bar across their tops joins them even when the
    // year is wider than the rung.
    const tTop = bottom - g.bar;
    quad([[-inner - g.bar, tTop], [inner + g.bar, tTop], [inner + g.bar, bottom], [-inner - g.bar, bottom]]);
    const yearBase = bottom + topGap(cap) + cap;
    trunkBottom = yearBase - g.weld + g.bar;
    quad([[-inner - g.bar, tTop], [-inner, tTop], [-inner, trunkBottom], [-inner - g.bar, trunkBottom]]);
    quad([[inner, tTop], [inner + g.bar, tTop], [inner + g.bar, trunkBottom], [inner, trunkBottom]]);
    quad([[-inner - g.bar, yearBase - g.weld], [inner + g.bar, yearBase - g.weld], [inner + g.bar, trunkBottom], [-inner - g.bar, trunkBottom]]);
    yearShapes.push(...centredOn(shaper(year, cap), toHeight(yearBase)));
  }

  lines.forEach((l, i) => {
    const baseline = rungTop(i) + g.weld;
    rows.push({ text: l.text, source: l.source, baseline: toHeight(baseline), shapes: centredOn(shaper(l.text, cap), toHeight(baseline)) });
  });

  // The star: its lower notch well past the apex, so the rails run into its body.
  const starShapes: Shapes = [];
  if (withStar) {
    const r = Math.max(6, cap);
    const cy = 0.2 * r;
    starShapes.push([starRing(2 * r, 2 * r, 5, 0.45).map(([x, y]) => [x, y + cy] as Pt)]);
  }

  // Depth → height, then lift so the bottom is y = 0.
  let frame: Shapes = pieces.map((ring) => [ring.map(([x, d]) => [x, -d] as Pt)]);
  const all = [...frame, ...starShapes, ...yearShapes, ...rows.flatMap((r) => r.shapes)];
  const b = bboxOf(all);
  const lift = -b.minY;
  const up = (s: Shapes): Shapes => mapShapes(s, ([x, y]) => [x, y + lift]);
  frame = up(frame);
  return {
    cap,
    rows: rows.map((r) => ({ ...r, baseline: r.baseline + lift, shapes: up(r.shapes) })),
    frame,
    star: up(starShapes),
    year: up(yearShapes),
    width: b.maxX - b.minX,
    height: b.maxY - b.minY,
    notes: [],
  };
}

/** A line of text centred on x = 0 with its baseline on `y`. */
function centredOn(shapes: Shapes, y: number): Shapes {
  const b = bboxOf(shapes);
  const cx = Number.isFinite(b.minX) ? (b.minX + b.maxX) / 2 : 0;
  return mapShapes(shapes, ([x, yy]) => [x - cx, yy + y]);
}

export interface WeldedTree {
  /** Everything as one outline: the single-colour ornament. */
  outline: Shapes;
  /** The same, split by colour, no two overlapping: the names and year keep their welds and the
   *  frame gives way round them. */
  parts: { frame: Shapes; star: Shapes; names: Shapes; year: Shapes };
  /** Islands still apart from the frame after bridging. 0 unless a shaper drew something odd. */
  loose: number;
  /** Bridges added to hold floating marks (dots, accents, apostrophes). */
  bridges: number;
}

/** How wide a bridge to a floating mark is: two lines, as wide as the thinnest stroke allowed. */
export const TREE_BRIDGE = 0.8;

/**
 * The layout as one connected piece. Every island of every name or year that does not touch
 * the frame is joined to the nearest island that does, by a short bar `TREE_BRIDGE` wide, until
 * none is left apart.
 */
export function weldFamilyTree(wasm: any, layout: FamilyTreeLayout): WeldedTree {
  const frame = unionShapes(wasm, [...layout.frame, ...layout.star]);
  const yearBox = bboxOf(layout.year);
  const inYear = (island: Ring[]) => {
    const b = bboxOf([island]);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    return cx >= yearBox.minX && cx <= yearBox.maxX && cy >= yearBox.minY && cy <= yearBox.maxY;
  };
  let names = unionShapes(wasm, layout.rows.flatMap((r) => r.shapes));
  let year = layout.year.length ? unionShapes(wasm, layout.year) : [];
  let bridges = 0;
  let outline = unionShapes(wasm, [...frame, ...names, ...year]);
  for (let pass = 0; pass < 64 && outline.length > 1; pass++) {
    // The main piece is the largest; every other island is bridged to it, through whichever of
    // its rings is nearest: a dot floats inside a window, which is a hole of the main piece.
    const areas = outline.map(areaOf);
    const main = areas.indexOf(Math.max(...areas));
    const toNames: Shapes = [];
    const toYear: Shapes = [];
    outline.forEach((island, i) => {
      if (i === main) return;
      const [a, b] = nearestPair(island[0]!, outline[main]!);
      (inYear(island) ? toYear : toNames).push([bridgeRing(a, b, TREE_BRIDGE)]);
    });
    bridges += toNames.length + toYear.length;
    if (toNames.length) names = unionShapes(wasm, [...names, ...toNames]);
    if (toYear.length) year = unionShapes(wasm, [...year, ...toYear]);
    outline = unionShapes(wasm, [...frame, ...names, ...year]);
  }
  const text = [...names, ...year];
  const star = layout.star.length ? subtractShapes(wasm, layout.star, text) : [];
  const frameOnly = subtractShapes(wasm, frame, [...text, ...star]);
  return { outline, parts: { frame: frameOnly, star, names, year }, loose: Math.max(0, outline.length - 1), bridges };
}

function areaOf(island: Ring[]): number {
  return island.reduce((s, r) => s + signedArea(r), 0);
}

/** The closest point of `ring` to the island `to` (any of its rings), and that point on `to`. */
function nearestPair(ring: Ring, to: Ring[]): [Pt, Pt] {
  let best = Infinity;
  let pair: [Pt, Pt] = [ring[0]!, to[0]![0]!];
  const consider = (p: Pt, a: Pt, b: Pt, flip: boolean) => {
    const q = closestOnSegment(p, a, b);
    const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
    if (d < best) {
      best = d;
      pair = flip ? [q, p] : [p, q];
    }
  };
  for (const target of to) {
    for (const p of ring) for (let i = 0; i < target.length; i++) consider(p, target[i]!, target[(i + 1) % target.length]!, false);
    for (const p of target) for (let i = 0; i < ring.length; i++) consider(p, ring[i]!, ring[(i + 1) % ring.length]!, true);
  }
  return pair;
}

function closestOnSegment(p: Pt, a: Pt, b: Pt): Pt {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const u = l > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return [a[0] + u * dx, a[1] + u * dy];
}

/** A bar `w` wide from `a` to `b`, run 0.3 mm into both ends so it overlaps what it joins. */
function bridgeRing(a: Pt, b: Pt, w: number): Ring {
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  if (l < 1e-6) return circleRing(a[0], a[1], w / 2, 12);
  dx /= l;
  dy /= l;
  const e = 0.3;
  const s: Pt = [a[0] - dx * e, a[1] - dy * e];
  const f: Pt = [b[0] + dx * e, b[1] + dy * e];
  const nx = (-dy * w) / 2;
  const ny = (dx * w) / 2;
  return [
    [s[0] + nx, s[1] + ny],
    [s[0] - nx, s[1] - ny],
    [f[0] - nx, f[1] - ny],
    [f[0] + nx, f[1] + ny],
  ];
}
