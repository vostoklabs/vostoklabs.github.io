// The family tree made of the names themselves (Laser Studio's "Family tree ornament"): the names
// in capitals, stacked shortest at the top, each row set a little bigger than the one above, the
// rows standing on each other with a branch bar straddling every join, the year under the last
// name, and a topper (a star, a snowflake or an angel) sunk into the top name. The outline IS the
// letters.
//
// Laid out here exactly as Laser Studio lays it out (the same probe, taper, width fit, cap ceiling,
// branch and topper numbers); what changes is how it prints. The whole silhouette is the base, in
// the tree's colour; the names, the topper and the year stand on it in theirs, every name parted
// from the next by a line of the base's colour where Laser Studio scores the letters' outlines.
// And every letter is at least the face's printable size: a list that would set them smaller is
// made wider instead, and says so.
import { topperAt, topperWidth, welded, type TreeTopper } from '@vostok/laser/names-tree';
import { bboxOf, placeShapes, rectRing, type Pt, type Shapes } from '@vostok/shapes';
import type { Face } from '../words';
import { capRatio, glyphRun, moveShapes, scaleShapes, thickenOf } from './glyphs';
import type { Grown, PortedLayout } from './types';

/** The em every name is measured at, so a measured width scales with the size. */
const PROBE = 24;
/** The most rows the piece holds. */
export const NAMES_TREE_MAX = 12;
/** Each row is set this much bigger than the one above it: the taper that makes a pyramid even of
 *  five names of one length. */
const TAPER = 0.05;
/** Material round the ribbon hole, mm: the topper is sized from it. */
const HOLE_WALL = 3.2;
/** The ribbon hole, mm. */
const HOLE_DIA = 3;
/** The tallest a row's ink may be, as a share of the width: binds only when every name is short. */
const CAP_MAX_SHARE = 0.36;
/** The branch bar under each name, mm, and the year at this share of the last name. */
const ROW_LINE = 2.5;
const YEAR_SIZE = 0.65;
/** Rows touch: no gap, no overlap (Laser Studio's default since its rows stopped reading as a
 *  bookcase). */
const ROW_GAP = 0;
/** The line of the base's colour between two rows of raised names, mm: two nozzle lines. */
const ROW_PART = 0.8;

export type { TreeTopper };

export interface NamesTreeInput {
  names: string[];
  year: string;
  /** mm across: the widest name sets it. */
  width: number;
  topper: TreeTopper;
  face: Face;
  /** The face's printable capitals, mm. */
  minCap: number;
  /** The base's thickness: the floor of any bridge. */
  thickness: number;
  colours: { names: string; star: string; year: string };
}

export interface NamesTreeOut {
  layout: PortedLayout;
  notes: string[];
  /** Names left out (past the twelfth). */
  dropped: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** A row as drawn: its letters, their bold, and the ink box grown by that bold. */
interface Row {
  name: string;
  shapes: Shapes;
  grow: number;
  top: number;
  bottom: number;
  width: number;
}

/** A line in capitals at `size` to the em, centred on its own ink box, with its hairline bold. */
function draw(face: Face, text: string, size: number, name: string): Row | null {
  const ink = glyphRun(face, text.toLocaleUpperCase(), size, 0).flatMap((g) => g.shapes);
  if (!ink.length) return null;
  const b = bboxOf(ink);
  const shapes = moveShapes(ink, -(b.minX + b.maxX) / 2, -(b.minY + b.maxY) / 2);
  const grow = thickenOf(shapes, size);
  const h = (b.maxY - b.minY) / 2;
  return { name, shapes, grow, top: h + grow, bottom: -h - grow, width: b.maxX - b.minX + 2 * grow };
}

const moved = (r: Row, dy: number): Row => ({ ...r, shapes: moveShapes(r.shapes, 0, dy), top: r.top + dy, bottom: r.bottom + dy });
const scaled = (r: Row, k: number): Row => ({ ...r, shapes: scaleShapes(r.shapes, k), grow: r.grow * k, top: r.top * k, bottom: r.bottom * k, width: r.width * k });

/**
 * The names stacked into a tree. Names are measured once at the probe size, sorted narrowest
 * first, row i set at `base × (1 + i × TAPER)`; the whole is scaled so the widest row is `width`
 * (or until the tallest ink is CAP_MAX_SHARE of it), then up again if any letter would print under
 * the face's least size.
 */
export function layoutNamesTree(input: NamesTreeInput): NamesTreeOut {
  const { face, width } = input;
  const notes: string[] = [];
  const names = input.names.slice(0, NAMES_TREE_MAX);
  const dropped = Math.max(0, input.names.length - NAMES_TREE_MAX);
  const pen = -ROW_GAP;
  const cap = capRatio(face);

  const probes = names.map((n) => draw(face, n, PROBE, n));
  const unit = probes.map((r) => (r ? r.width / PROBE : 0));
  const order = names.map((_, i) => i).filter((i) => probes[i] && unit[i]! > 0.01).sort((a, b) => unit[a]! - unit[b]! || a - b);
  const R = order.length;
  const base = R ? width / Math.max(0.05, unit[order[R - 1]!]! * (1 + (R - 1) * TAPER)) : PROBE;
  const sizeAt = (i: number) => base * (1 + i * TAPER);
  let rows = order.flatMap((idx, i) => {
    const r = draw(face, names[idx]!, sizeAt(i), names[idx]!);
    return r ? [r] : [];
  });

  // Width is the promise; the letters stop at a share of it when every name is short.
  const widest = rows.reduce((a, r) => Math.max(a, r.width), 0);
  const tallest = rows.reduce((a, r) => Math.max(a, r.top - r.bottom), 0);
  const kWidth = widest > 1e-6 ? width / widest : 1;
  let k = Math.min(kWidth, tallest > 1e-6 ? (CAP_MAX_SHARE * width) / tallest : kWidth);
  // Every capital at least the face's printable size: the smallest row is row 0.
  const smallestCap = R ? sizeAt(0) * cap : Infinity;
  if (smallestCap * k < input.minCap - 1e-9) {
    k = input.minCap / smallestCap;
    notes.push('Made wider so every letter prints');
  }
  if (Math.abs(k - 1) > 1e-4) rows = rows.map((r) => scaled(r, k));
  if (R >= 2 && widest * k < width * 0.8) notes.push(`These names fill ${Math.round(widest * k)} mm of the ${Math.round(width)} mm: add a longer name, or a surname`);

  // Stacked, each row's top on the one above's bottom.
  let cursor = 0;
  const stack: Row[] = [];
  for (const r of rows) {
    stack.push(moved(r, cursor - r.top));
    cursor += pen - (r.top - r.bottom);
  }

  // The year under the last name, smaller, and no wider than it (but never under the least size).
  let yearRow: Row | null = null;
  const yearText = input.year.trim();
  if (yearText) {
    const least = input.minCap / cap;
    let em = Math.max(least, (R ? sizeAt(R - 1) * k : PROBE) * YEAR_SIZE);
    let y = draw(face, yearText, em, yearText);
    const last = stack[stack.length - 1];
    if (y && last && y.width > last.width) {
      em = Math.max(least, (em * last.width * 0.98) / y.width);
      y = draw(face, yearText, em, yearText);
    }
    if (y) {
      yearRow = moved(y, cursor - y.top);
      stack.push(yearRow);
      cursor += pen - (y.top - y.bottom);
    }
  }

  // The topper, sized from its hole, sunk into the top name until the two share ink.
  const holeR = HOLE_DIA / 2 + HOLE_WALL;
  const top = stack[0];
  const topperW = topperWidth(input.topper, clamp(0.28 * width, 18, 44), holeR);
  const built = topperAt(input.topper, topperW, holeR);
  const bb = bboxOf(built.shapes);
  const placedAt = (s: number) => (top ? top.top : 0) - bb.minY - s;
  let sink = Math.max(0.5, 0.08 * topperW);
  if (top) {
    const ceiling = 0.34 * (bb.maxY - bb.minY);
    for (; sink < ceiling; sink += 0.75) {
      const at = placeShapes(built.shapes, 0, placedAt(sink), 0);
      if (welded(at, 0, top.top - sink, top.shapes, top.grow, top.top)) break;
    }
  }
  const dy = placedAt(sink);
  const topper = placeShapes(built.shapes, 0, dy, 0);
  const holeAt: Pt = [built.hole[0], built.hole[1] + dy];

  // The branch under each row but the last: as wide as the row, from inside it to inside the next;
  // over a narrower row (the year under the widest name) it splits into the bar under this row's
  // feet and a stem as wide as the next.
  const bars: Shapes = [];
  const bite = Math.max(1, ROW_LINE / 2);
  for (let i = 0; i < stack.length - 1; i++) {
    const r = stack[i]!;
    const below = stack[i + 1]!;
    const w = r.width / 2;
    const topY = r.bottom + bite;
    const botY = below.top - bite;
    const narrow = Math.min(w, below.width / 2);
    if (narrow < w - 0.01) bars.push([rectRing(-w, Math.max(r.bottom, topY - bite), w, topY)], [rectRing(-narrow, botY, narrow, topY)]);
    else bars.push([rectRing(-w, botY, w, topY)]);
  }

  // Raised: a line of the base's colour where two rows meet, so each name reads on its own.
  const names3d: Grown[] = stack.filter((r) => r !== yearRow).map((r) => ({ shapes: r.shapes, grow: r.grow }));
  const joins: Shapes = [];
  for (let i = 0; i < stack.length - 1; i++) {
    const y = stack[i]!.bottom;
    const w = Math.max(stack[i]!.width, stack[i + 1]!.width) / 2 + 2;
    joins.push([rectRing(-w, y - ROW_PART / 2, w, y + ROW_PART / 2)]);
  }
  const letters: Grown[] = stack.map((r) => ({ shapes: r.shapes, grow: r.grow }));
  return {
    layout: {
      design: 'names-tree',
      base: [...letters, { shapes: bars }, { shapes: topper }],
      fillBase: false,
      holes: [],
      bridge: Math.max(2, input.thickness),
      raised: [
        { role: 'names', name: 'Names', colour: input.colours.names, material: names3d, cut: [{ shapes: joins }] },
        { role: 'star', name: 'Topper', colour: input.colours.star, material: [{ shapes: topper }], cut: letters },
        ...(yearRow ? [{ role: 'year' as const, name: 'Year', colour: input.colours.year, material: [{ shapes: yearRow.shapes, grow: yearRow.grow }], cut: [{ shapes: joins }] }] : []),
      ],
      hole: { at: holeAt, dia: HOLE_DIA },
      cap: R ? sizeAt(0) * k * cap : null,
    },
    notes,
    dropped,
  };
}
