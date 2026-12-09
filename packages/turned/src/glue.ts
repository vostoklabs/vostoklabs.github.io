/*
  Glue-in letters: raised words (or symbols) that print as pieces of their own, face down on a
  plate of their own, and are glued into slots in the body. One filament a plate: no colour change.

  A face that prints on the bed is flat, and the body curves both ways. So each piece is the flat
  letter laid on the plane that touches the body at the piece's middle (the middle of its box, in
  the line's frame, as `wrapLayout` placed it). Its face stands `raise` off the body where the body
  comes nearest, and further towards its ends, where the body falls away under it: the piece's
  sag. Its back follows the body `depth` under the surface, so the slot is that deep all over and
  the piece rests on the slot's floor at exactly its raise. Its sides run along the plane's normal,
  the way it goes in; the slot is the piece grown by `clearance` round its sides.

    t (along the normal)   0 at the touching plane, + out
    face                   t = top = raise (+ how far a concave body stands above the plane)
    back, slot floor       the outline moved in by `depth`, the same surface for both

  Each connected letter is one piece (an i's dot its own). A joined script word whose letters
  would sag more than `sagMax` under one flat face is cut at its joins: its letters, left to
  right, grouped into the fewest pieces that each lie flat enough, a `cut` gap left where one
  ends and the next begins, the cut's slivers rounded off. A letter alone that still sags more is
  split (`glueSplit`): cut straight across, along the line or across it, where the cut is shortest
  and leaves every part flat, at least `minPiece` across and no small chip of it, again in a part
  that still sags, at most `splits` cuts; its parts glue into one slot (their slots, grown by the
  clearance, meet across the cut's gap). Only a letter no such cuts can make flat is
  refused, and so is a piece that does not hold a circle `minPiece` across: too small to handle.
  A refused piece stays in the plan, flagged, so a preview still shows it in its place.

  Printed face down: the face on the bed (z = 0), the back up. Seen from above it reads mirrored;
  turned over it reads right. Every layer is the last one or less (the back is a shallow dish), so
  nothing overhangs. The slots' sides run along each piece's normal: near the equator a slot's top
  edge is a short bridge from end to end, as any sunk letter in an upright wall prints, and higher
  up or lower down it leans with the body.
*/
import { csOf, extrude, revolve, ringsOf, withScope, type Keep } from '@vostok/manifold';
import type { BodyOutline } from './body';
import { profileOf, sample, signedArea, type Profile, type Ring, type WrapLayout, type WrapLine } from './wrap';

/** The fixed numbers of glue-in pieces, mm. */
export const GLUE = {
  /** Round each piece's sides, between it and its slot. */
  clearance: 0.2,
  /** How deep the slot is under the surface, all over: the piece's back follows the body there. */
  depth: 1.2,
  /** The most the body may fall away under a piece's flat face before a joined word is cut. */
  sagMax: 1.5,
  /** The smallest circle a piece must hold, across: smaller is too small to handle and glue. */
  minPiece: 1.2,
  /** The gap left where a joined word is cut into pieces. */
  cut: 0.2,
  /** The radius the cut's slivers are rounded off with: narrower than twice this is let go. */
  clean: 0.35,
  /** The most straight cuts one letter is split by to lie flat, before it is refused as too big. */
  splits: 3,
  /** The least share of a split letter each part keeps (an eighth): a smaller chip is cut off only
   *  when no other cut will do. */
  partShare: 0.125,
} as const;

export type Vec3 = [number, number, number];

/** A piece's frame on the body: `origin` on the surface where the face's plane touches it, `e1`
 *  along the line (left to right seen from outside), `e2` up the outline, `n` out. */
export interface GlueFrame {
  origin: Vec3;
  e1: Vec3;
  e2: Vec3;
  n: Vec3;
}

export interface GluePiece extends GlueFrame {
  /** Which line of the layout it comes from. */
  line: number;
  /** Its outline in the line's frame (x along the line, y up from the baseline), mm: outer rings
   *  counter-clockwise, holes clockwise. */
  rings: Ring[];
  /** Where its plane touches the body, in the line's frame. */
  at: [number, number];
  /** Its box in the line's frame: x0, y0, x1, y1. */
  box: [number, number, number, number];
  /** From the touching plane out to the face, mm. */
  top: number;
  /** How far the body falls away under the face, mm, at the piece's furthest point. */
  sag: number;
  /** Set on a piece that will not do (as `GluePlan.refused` says): kept so it can be shown in its
   *  place, never printed. */
  refused?: 'big' | 'small';
}

export interface GluePlan {
  /** Line by line, left to right in each: the order they read in (a split letter's parts
   *  together). A refused piece is among them, flagged: the plan prints only when none is. */
  pieces: GluePiece[];
  /** What would not do, by line: 'big', a letter no `splits` cuts can make lie within `sagMax`
   *  (as `glueFits` says before the build); 'small', a piece under `minPiece` across. */
  refused: { why: 'big' | 'small'; line: number }[];
  /** How many letters were split to lie flat (`glueSplit`): their parts are among `pieces`. */
  split: number;
}

/** A straight cut that splits a letter too big to lie flat (`glueSplit`), in the line's frame:
 *  across the line at x = `at` (axis 0) or along it at y = `at` (axis 1), `GLUE.cut` wide, over
 *  the stretches `spans` of the other coordinate where it meets the part it splits, so it cuts that
 *  part and nothing beside it. */
export interface GlueCut {
  axis: 0 | 1;
  at: number;
  spans: [number, number][];
}

export interface GlueOptions {
  /** How far the face stands off the body where it comes nearest, mm. */
  raise: number;
  sagMax?: number;
  minPiece?: number;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A line's point (x, y) on the body's surface (t = 0), as `wrapSolid` maps it. */
function surfaceAt(p: Profile, line: WrapLine, x: number, y: number, at: Float64Array): Vec3 {
  sample(p, line.baselineS + y, at);
  const th = line.theta + x / line.rho;
  return [at[0]! * Math.cos(th), at[0]! * Math.sin(th), at[1]!];
}

/** The frame where the line's point (x, y) lies on the body. */
export function glueFrame(outline: BodyOutline, line: WrapLine, x: number, y: number, p: Profile = profileOf(outline)): GlueFrame {
  const at = new Float64Array(4);
  const origin = surfaceAt(p, line, x, y, at);
  const th = line.theta + x / line.rho;
  const c = Math.cos(th);
  const s = Math.sin(th);
  const nr = at[2]!;
  const nz = at[3]!;
  return { origin, n: [nr * c, nr * s, nz], e1: [-s, c, 0], e2: [-nz * c, -nz * s, nr] };
}

function boxOf(rings: Ring[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  return [x0, y0, x1, y1];
}

/** How an outline lies under one flat face touching the body at its box's middle: the frame,
 *  how far the body falls away under it (sag) and stands above its plane (lift, a concave body).
 *  `on`: each point's place on the body, when the caller keeps them (the same numbers). */
function lie(p: Profile, outline: BodyOutline, line: WrapLine, rings: Ring[], on?: (q: [number, number]) => Vec3): GlueFrame & { at: [number, number]; box: [number, number, number, number]; sag: number; lift: number } {
  const box = boxOf(rings);
  const at: [number, number] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  const f = glueFrame(outline, line, at[0], at[1], p);
  const tmp = new Float64Array(4);
  let sag = 0;
  let lift = 0;
  for (const r of rings)
    for (const pt of r) {
      const q = on ? on(pt) : surfaceAt(p, line, pt[0], pt[1], tmp);
      const h = dot([q[0] - f.origin[0], q[1] - f.origin[1], q[2] - f.origin[2]], f.n);
      sag = Math.max(sag, -h);
      lift = Math.max(lift, h);
    }
  return { ...f, at, box, sag, lift };
}

/**
 * The most the body falls away under any one letter of a laid-out block, mm: each island (a
 * letter, an i's dot) under one flat face, as `gluePieces` lays it. No manifold, so a layout can be
 * checked before the build: a letter alone sagging more than `GLUE.sagMax` is refused there.
 */
export function glueSagOf(outline: BodyOutline, layout: WrapLayout, islands: Ring[][][]): number {
  const p = profileOf(outline);
  let most = 0;
  layout.lines.forEach((line, li) => {
    for (const island of islands[li] ?? []) if (island[0] && island[0].length >= 3) most = Math.max(most, lie(p, outline, line, [island[0]]).sag);
  });
  return most;
}

/** An island's rings as the positive rule fills them: the outer counter-clockwise, holes clockwise. */
const orient = (island: Ring[]): Ring[] => island.filter((r) => r.length >= 3).map((r, k) => ((signedArea(r) > 0) === (k === 0) ? r : [...r].reverse()));

/*
  Splitting a letter too big to lie flat. Plain geometry, no manifold, so the check before the build
  (`glueFits`) and the build (`gluePieces`, which cuts with manifold along the lines found) agree.

  A cut is a straight line across the letter, along the line of words (y = c) or across it (x = c),
  tried every `STEP` mm. The parts either side of its `GLUE.cut` gap are found by walking each ring
  into runs on that side and joining a run that leaves across the line, along the line, to the next
  run that enters (`sideOf`). The cut taken is the shortest (the least ink across it) that leaves
  every part flat, holding a circle `minPiece` across and no chip (`GLUE.partShare`); when none
  does, the cut leaving the smallest biggest part, and the parts still sagging split in turn,
  within `GLUE.splits` cuts.
*/

type Pt = [number, number];

/** Cut positions tried, mm apart. */
const STEP = 0.25;
/** How far a cut's strip reaches past the ink it cuts through, mm. */
const PAST = 0.05;
/** A part of a cut letter smaller than this, mm², is boolean debris, not ink. */
const SPECK = 0.01;

/** Where the edge a → b crosses the line where coordinate `axis` is `c` (fa, fb: their sides). */
function crossAt(a: Pt, b: Pt, fa: number, fb: number, axis: 0 | 1, c: number): Pt {
  const t = fa / (fa - fb);
  const q: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  q[axis] = c;
  return q;
}

/** `c` moved off any point of the rings that lies on it, so no ring touches the line at a point. */
function offPoints(rings: Ring[], axis: 0 | 1, c: number): number {
  for (let k = 0; k < 8; k++) {
    if (!rings.some((r) => r.some((q) => Math.abs(q[axis] - c) < 1e-7))) return c;
    c += 1e-6;
  }
  return c;
}

/** Whether a point lies inside a ring (even-odd). */
function inRing(r: Ring, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i]!;
    const [xj, yj] = r[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * The part of a shape (outer rings counter-clockwise, holes clockwise) on one side of the line
 * where coordinate `axis` is `c`: `side` 1 keeps the greater side, -1 the lesser. Its connected
 * parts, each its outer ring then its holes, oriented the same way; null when the rings do not
 * close up (a ring crossing itself). A point kept is the shape's own (the same array).
 */
function sideOf(rings: Ring[], axis: 0 | 1, c: number, side: 1 | -1): Ring[][] | null {
  const u = 1 - axis;
  const f = (q: Pt) => side * (q[axis] - c);
  const loops: Ring[] = [];
  const runs: { pts: Ring; u0: number; u1: number; next: number; used: boolean }[] = [];
  for (const r of rings) {
    const start = r.findIndex((q) => f(q) <= 0);
    if (start < 0) {
      loops.push(r);
      continue;
    }
    let cur: Ring | null = null;
    for (let s = 0; s < r.length; s++) {
      const a = r[(start + s) % r.length]!;
      const b = r[(start + s + 1) % r.length]!;
      const fa = f(a);
      const fb = f(b);
      if (fa <= 0 && fb > 0) cur = [crossAt(a, b, fa, fb, axis, c), b];
      else if (fa > 0 && fb > 0) cur!.push(b);
      else if (fa > 0 && fb <= 0) {
        const q = crossAt(a, b, fa, fb, axis, c);
        cur!.push(q);
        runs.push({ pts: cur!, u0: cur![0]![u]!, u1: q[u]!, next: -1, used: false });
        cur = null;
      }
    }
  }
  // Along the line the part lies on the left going this way: from where a run leaves, on to the
  // nearest run entering.
  const d = axis === 0 ? -side : side;
  for (const run of runs) {
    let gap = Infinity;
    runs.forEach((o, k) => {
      const g = d * (o.u0 - run.u1);
      if (g > 0 && g < gap) {
        gap = g;
        run.next = k;
      }
    });
    if (run.next < 0) return null;
  }
  for (let k = 0; k < runs.length; k++) {
    if (runs[k]!.used) continue;
    const loop: Ring = [];
    let j = k;
    while (!runs[j]!.used) {
      runs[j]!.used = true;
      loop.push(...runs[j]!.pts);
      j = runs[j]!.next;
    }
    if (j !== k) return null;
    loops.push(loop);
  }
  const outers: { ring: Ring; area: number; holes: Ring[] }[] = [];
  const holes: Ring[] = [];
  for (const l of loops) {
    const a = signedArea(l);
    if (a > 1e-9) outers.push({ ring: l, area: a, holes: [] });
    else if (a < -1e-9) holes.push(l);
  }
  for (const h of holes) {
    let home: (typeof outers)[number] | null = null;
    for (const o of outers) if ((!home || o.area < home.area) && inRing(o.ring, h[0]![0], h[0]![1])) home = o;
    home?.holes.push(h);
  }
  return outers.map((o) => [o.ring, ...o.holes]);
}

/** Every stretch of the line where coordinate `axis` is `c` inside the shape, [from, to] along it. */
function spansAt(rings: Ring[], axis: 0 | 1, c: number): [number, number][] {
  const u = 1 - axis;
  const xs: number[] = [];
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[j]!;
      const b = r[i]!;
      if (a[axis] > c !== b[axis] > c) xs.push(a[u]! + ((b[u]! - a[u]!) * (c - a[axis]!)) / (b[axis]! - a[axis]!));
    }
  xs.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < xs.length; k += 2) out.push([xs[k]!, xs[k + 1]!]);
  return out;
}

/** A shape's area, mm² (its holes taken off). */
const areaOf = (rings: Ring[]) => rings.reduce((s, r) => s + signedArea(r), 0);

/** Whether a part holds a circle `d` across: tried 0.1 mm apart along every row inside it, each
 *  point clear when no edge comes within d / 2 (the edges kept in cells d / 2 wide, so only the
 *  cells round a point are looked at). A little stricter than manifold's own test (`gluePieces`),
 *  never looser. */
function holds(rings: Ring[], d: number): boolean {
  const r = d / 2;
  const [x0, y0, x1, y1] = boxOf(rings);
  if (x1 - x0 < d || y1 - y0 < d) return false;
  const nx = Math.floor((x1 - x0) / r) + 1;
  const cells: number[][][] = [];
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j]!;
      const [bx, by] = ring[i]!;
      const e = [ax, ay, bx, by];
      for (let cy = Math.floor((Math.min(ay, by) - y0) / r); cy <= Math.floor((Math.max(ay, by) - y0) / r); cy++)
        for (let cx = Math.floor((Math.min(ax, bx) - x0) / r); cx <= Math.floor((Math.max(ax, bx) - x0) / r); cx++) (cells[cy * nx + cx] ??= []).push(e);
    }
  const clear = (x: number, y: number) => {
    const cx = Math.floor((x - x0) / r);
    const cy = Math.floor((y - y0) / r);
    for (let v = cy - 1; v <= cy + 1; v++)
      for (let u = Math.max(0, cx - 1); u <= Math.min(nx - 1, cx + 1); u++)
        for (const [ax, ay, bx, by] of cells[v * nx + u] ?? []) {
          const dx = bx! - ax!;
          const dy = by! - ay!;
          const t = Math.max(0, Math.min(1, ((x - ax!) * dx + (y - ay!) * dy) / (dx * dx + dy * dy || 1)));
          if (Math.hypot(ax! + dx * t - x, ay! + dy * t - y) < r) return false;
        }
    return true;
  };
  for (let y = y0 + r; y <= y1 - r + 1e-9; y += 0.1)
    for (const [a, b] of spansAt(rings, 1, y)) for (let x = a + r; x <= b - r + 1e-9; x += 0.1) if (clear(x, y)) return true;
  return false;
}

interface Splitter {
  sag: (rings: Ring[]) => number;
  /** `holds` at `minPiece`, kept per part. */
  big: (rings: Ring[]) => boolean;
  sagMax: number;
  minPiece: number;
}

/** The cut at `at` on `axis` through a part: the strip over each stretch of ink it meets. */
function cutThrough(rings: Ring[], axis: 0 | 1, at: number): GlueCut {
  const u = 1 - axis;
  const g = GLUE.cut / 2;
  const spans: [number, number][] = [];
  for (const a of sideOf(rings, axis, offPoints(rings, axis, at - g), 1) ?? [])
    for (const b of sideOf(a, axis, offPoints(a, axis, at + g), -1) ?? []) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const q of b[0]!) {
        lo = Math.min(lo, q[u]!);
        hi = Math.max(hi, q[u]!);
      }
      spans.push([lo - PAST, hi + PAST]);
    }
  spans.sort((p, q) => p[0] - q[0]);
  const merged: [number, number][] = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else merged.push([s[0], s[1]]);
  }
  return { axis, at, spans: merged };
}

/** A part split into parts that lie flat, within `budget` cuts: the cuts and the parts, or null. */
function splitPart(sp: Splitter, rings: Ring[], budget: number): { cuts: GlueCut[]; parts: Ring[][] } | null {
  if (sp.sag(rings) <= sp.sagMax) return { cuts: [], parts: [rings] };
  if (budget <= 0) return null;
  const box = boxOf(rings);
  const g = GLUE.cut / 2;
  const tries: { axis: 0 | 1; at: number; ink: number; parts: Ring[][]; worst: number; reach: number }[] = [];
  for (const axis of [0, 1] as const)
    for (let c = box[axis] + sp.minPiece; c <= box[axis + 2]! - sp.minPiece; c += STEP) {
      const at = offPoints(rings, axis, c);
      const lo = sideOf(rings, axis, offPoints(rings, axis, at - g), -1);
      const hi = sideOf(rings, axis, offPoints(rings, axis, at + g), 1);
      if (!lo?.length || !hi?.length) continue;
      const parts = [...lo, ...hi];
      const reach = Math.max(...parts.map((r) => {
        const b = boxOf(r);
        return Math.hypot(b[2] - b[0], b[3] - b[1]);
      }));
      tries.push({ axis, at, ink: spansAt(rings, axis, at).reduce((s, [a, b]) => s + b - a, 0), parts, worst: Math.max(...parts.map(sp.sag)), reach });
    }
  // The shortest cut (to a tenth of a millimetre; of two as short, the one leaving the flatter
  // parts) that leaves every part flat, big enough to handle, and no chip (at least
  // `GLUE.partShare` of the whole); failing that, the shortest leaving a chip.
  const flat = tries.filter((t) => t.worst <= sp.sagMax).sort((a, b) => Math.round(a.ink * 10) - Math.round(b.ink * 10) || a.worst - b.worst);
  const least = areaOf(rings) * GLUE.partShare;
  for (const chips of [false, true])
    for (const t of flat) if ((chips || t.parts.every((r) => areaOf(r) >= least)) && t.parts.every(sp.big)) return { cuts: [cutThrough(rings, t.axis, t.at)], parts: t.parts };
  if (budget < 2) return null;
  // No one cut does: the cuts leaving the smallest biggest part (the body falls away as the square
  // of a part's reach, so this is what the next cut can best finish; two tried), the parts still
  // sagging split in turn.
  const rest = tries.filter((t) => t.worst > sp.sagMax).sort((a, b) => a.reach - b.reach || a.ink - b.ink);
  let tried = 0;
  for (const t of rest) {
    if (tried >= 2) break;
    if (!t.parts.every(sp.big)) continue;
    tried++;
    const cuts = [cutThrough(rings, t.axis, t.at)];
    const parts: Ring[][] = [];
    let ok = true;
    for (const part of t.parts) {
      const sub = splitPart(sp, part, budget - cuts.length);
      if (!sub) {
        ok = false;
        break;
      }
      cuts.push(...sub.cuts);
      parts.push(...sub.parts);
    }
    if (ok) return { cuts, parts };
  }
  return null;
}

/** The splitter for one line: each point's place on the body kept, as a cut part keeps its
 *  letter's points. */
function splitter(p: Profile, outline: BodyOutline, line: WrapLine, sagMax: number, minPiece: number): Splitter {
  const kept = new Map<Pt, Vec3>();
  const tmp = new Float64Array(4);
  const on = (q: Pt): Vec3 => {
    let v = kept.get(q);
    if (!v) kept.set(q, (v = surfaceAt(p, line, q[0], q[1], tmp)));
    return v;
  };
  const held = new WeakMap<Ring[], boolean>();
  const big = (rings: Ring[]) => {
    let h = held.get(rings);
    if (h === undefined) held.set(rings, (h = holds(rings, minPiece)));
    return h;
  };
  return { sag: (rings) => lie(p, outline, line, rings, on).sag, big, sagMax, minPiece };
}

/**
 * The straight cuts that split one letter (an island of a laid-out line: its outer ring, then its
 * holes, in the line's frame) into parts that each lie within `sagMax` under a flat face of their
 * own and hold a circle `minPiece` across: none when it lies flat whole, null when no `GLUE.splits`
 * cuts can. Plain numbers, no manifold.
 */
export function glueSplit(outline: BodyOutline, line: WrapLine, island: Ring[], o: { sagMax?: number; minPiece?: number } = {}, p: Profile = profileOf(outline)): GlueCut[] | null {
  const sp = splitter(p, outline, line, o.sagMax ?? GLUE.sagMax, o.minPiece ?? GLUE.minPiece);
  return splitPart(sp, orient(island), GLUE.splits)?.cuts ?? null;
}

/** Each island's cuts on a line (null: no cuts will do), as `glueFits` finds them. */
const lineCuts = (sp: Splitter, islands: Ring[][]): (GlueCut[] | null)[] => islands.map((island) => splitPart(sp, island, GLUE.splits)?.cuts ?? null);

/**
 * Whether every letter (island) of a laid-out block glues in: it lies flat under one face, or is
 * split so it does (`glueSplit`). Exactly what `gluePieces` refuses as too big, said before the
 * build, with no manifold.
 */
export function glueFits(outline: BodyOutline, layout: WrapLayout, islands: Ring[][][], o: { sagMax?: number; minPiece?: number } = {}): boolean {
  const p = profileOf(outline);
  return layout.lines.every((line, li) => {
    const isl = (islands[li] ?? []).map(orient).filter((r) => r.length);
    const sp = splitter(p, outline, line, o.sagMax ?? GLUE.sagMax, o.minPiece ?? GLUE.minPiece);
    return isl.every((island) => splitPart(sp, island, GLUE.splits) !== null);
  });
}

/** A piece cut along `cuts` (a strip `GLUE.cut` wide over each of their spans): its parts'
 *  outlines, the parts `glueSplit` found. The slivers the cut leaves are rounded off, near the cut
 *  only, so a hairline elsewhere in the letter (a script face's, at its thinnest) is never broken;
 *  a part that rounding would break in two (a neck at the cut) is kept as cut, and a sliver it
 *  would take away whole is let go. */
function cutBy(wasm: any, keep: Keep, cs: any, cuts: GlueCut[]): Ring[][] {
  const g = GLUE.cut / 2;
  const rects = cuts.flatMap((c) => c.spans.map(([a, b]): Ring => (c.axis === 0 ? [[c.at - g, a], [c.at + g, a], [c.at + g, b], [c.at - g, b]] : [[a, c.at - g], [b, c.at - g], [b, c.at + g], [a, c.at + g]])));
  const strips = keep(csOf(wasm, rects, 'Positive'));
  const cut = keep(cs.subtract(strips));
  const near = keep(strips.offset(2 * GLUE.clean, 'Round', 2, 32));
  const opened = keep(keep(cut.offset(-GLUE.clean, 'Round', 2, 32)).offset(GLUE.clean, 'Round', 2, 32));
  const clean = keep(keep(cut.subtract(near)).add(keep(opened.intersect(near))));
  const partsOf = (x: any) => (x.decompose() as any[]).map((part) => keep(part)).filter((part) => part.area() > SPECK);
  const out: Ring[][] = [];
  for (const part of partsOf(cut)) {
    const round = partsOf(keep(clean.intersect(part)));
    if (round.length === 1) out.push(ringsOf(round[0]));
    else if (round.length > 1) out.push(ringsOf(part));
  }
  return out;
}

/**
 * The pieces a laid-out block of lines makes. `islands[line]` as `wrapSolid` takes them (at the
 * fitted cap, x centred on 0, y up from the baseline). Plain numbers out; the solids are
 * `glueSolids`.
 */
export function gluePieces(wasm: any, outline: BodyOutline, layout: WrapLayout, islands: Ring[][][], o: GlueOptions): GluePlan {
  const p = profileOf(outline);
  const sagMax = o.sagMax ?? GLUE.sagMax;
  const minPiece = o.minPiece ?? GLUE.minPiece;
  const pieces: GluePiece[] = [];
  const refused: GluePlan['refused'] = [];
  let split = 0;
  withScope((keep) => {
    layout.lines.forEach((line, li) => {
      const isl = (islands[li] ?? []).map(orient).filter((r) => r.length);
      if (!isl.length) return;
      // Each letter's cuts, as `glueFits` finds them before the build: none for one that lies flat;
      // null for one no cuts make flat, which is refused (and shown whole).
      const sp = splitter(p, outline, line, sagMax, minPiece);
      const cuts = lineCuts(sp, isl);
      if (cuts.some((c) => c === null)) refused.push({ why: 'big', line: li });
      const all = keep(csOf(wasm, isl.flat(), 'Positive'));
      if (all.isEmpty()) return;
      // Each piece's outline, where it reads (a split letter's parts where the letter does), and
      // whether it is a letter too big to lie flat.
      const found: { rings: Ring[]; x?: number; big?: true }[] = [];
      for (const comp of all.decompose() as any[]) {
        keep(comp);
        const rings = ringsOf(comp);
        if (lie(p, outline, line, rings).sag <= sagMax) {
          found.push({ rings });
          continue;
        }
        // Cut at the joins: the letters (islands) in it, left to right, grouped while they lie flat.
        const members = isl
          .map((r, k) => ({ k, cs: keep(csOf(wasm, r, 'Positive')), x: (boxOf(r)[0] + boxOf(r)[2]) / 2 }))
          .filter((m) => keep(m.cs.intersect(comp)).area() > 1e-6)
          .sort((a, b) => a.x - b.x);
        const groups: { cs: any; of: number[] }[] = [];
        let cur = { cs: members[0]!.cs, of: [members[0]!.k] };
        for (const m of members.slice(1)) {
          const both = keep(cur.cs.add(m.cs));
          if (lie(p, outline, line, ringsOf(both)).sag <= sagMax) cur = { cs: both, of: [...cur.of, m.k] };
          else {
            groups.push(cur);
            cur = { cs: m.cs, of: [m.k] };
          }
        }
        groups.push(cur);
        groups.forEach((g, j) => {
          const rest = groups.slice(j + 1).map((h) => h.cs);
          let piece = rest.length ? keep(g.cs.subtract(keep(keep(wasm.CrossSection.union(rest)).offset(GLUE.cut, 'Round', 2, 32)))) : g.cs;
          if (groups.length > 1) piece = keep(keep(piece.offset(-GLUE.clean, 'Round', 2, 32)).offset(GLUE.clean, 'Round', 2, 32));
          for (const part of piece.decompose() as any[]) {
            keep(part);
            const r = ringsOf(part);
            if (lie(p, outline, line, r).sag <= sagMax) {
              found.push({ rings: r });
              continue;
            }
            // Still too big: a letter refused before the build is shown whole. Otherwise split as
            // the piece itself is best cut (cut from its neighbours it may have lost a tail its
            // letter's cuts allowed for), else along its letter's cuts. A part of a group of letters
            // (which lie flat together, by the grouping) that cannot be split is kept whole.
            const letter: GlueCut[] | null = g.of.length === 1 ? (cuts[g.of[0]!] as GlueCut[] | null) : [];
            if (letter === null) {
              found.push({ rings: r, big: true });
              continue;
            }
            const along = splitPart(sp, r, GLUE.splits)?.cuts ?? letter;
            const x = lie(p, outline, line, r).at[0];
            if (!along.length) found.push({ rings: r });
            else {
              split++;
              for (const q of cutBy(wasm, keep, part, along)) found.push({ rings: q, x });
            }
          }
        });
      }
      const placed = found
        .map((f) => {
          const l = lie(p, outline, line, f.rings);
          return { ...f, l, x: f.x ?? l.at[0] };
        })
        .sort((a, b) => a.x - b.x || a.l.at[0] - b.l.at[0]);
      for (const { rings, l, big } of placed) {
        let why: 'big' | 'small' | undefined = big ? 'big' : undefined;
        if (!why && keep(keep(csOf(wasm, rings, 'Positive')).offset(-minPiece / 2, 'Round', 2, 32)).isEmpty()) {
          why = 'small';
          refused.push({ why, line: li });
        }
        pieces.push({ line: li, rings, at: l.at, box: l.box, origin: l.origin, e1: l.e1, e2: l.e2, n: l.n, top: o.raise + Math.max(0, l.lift), sag: l.sag, ...(why ? { refused: why } : {}) });
      }
    });
  });
  return { pieces, refused, split };
}

/** From a piece's own frame (u along the line, v up, t out, mm from its touching point) to the
 *  body's coordinates. Column-major, as manifold takes it. */
export function localToBody(f: GlueFrame): number[] {
  const { e1, e2, n, origin: o } = f;
  return [e1[0], e1[1], e1[2], 0, e2[0], e2[1], e2[2], 0, n[0], n[1], n[2], 0, o[0], o[1], o[2], 1];
}

/** From the body's coordinates to the piece as it prints: face down on z = 0 (u stays x, v
 *  becomes -y, t becomes top - t: a half turn about x), its touching point over the origin. */
export function bodyToPrint(f: GluePiece): number[] {
  const { e1, e2, n, origin: o } = f;
  return [e1[0], -e2[0], -n[0], 0, e1[1], -e2[1], -n[1], 0, e1[2], -e2[2], -n[2], 0, -dot(e1, o), dot(e2, o), dot(n, o) + f.top, 1];
}

/** The solid inside the outline moved in by `depth` along its normal: the slots' floor and the
 *  pieces' back. Caller owns it. */
export function glueFloor(wasm: any, outline: BodyOutline, depth: number = GLUE.depth, segments = 360): any {
  return withScope((keep) => {
    const pts: Ring = outline.outer.map((q) => [Math.max(0, q.r - depth * q.nr), q.z - depth * q.nz] as [number, number]);
    const ring: Ring = [[0, pts[0]![1]], ...pts, [0, pts[pts.length - 1]![1]]];
    const cs = keep(keep(csOf(wasm, signedArea(ring) > 0 ? ring : [...ring].reverse(), 'Positive')).simplify(0.002));
    return revolve(wasm, cs, segments);
  });
}

export interface GlueSolids {
  /** One a piece, in the body's coordinates: cut them from the body. */
  slots: any[];
  /** One a piece, where it sits in its slot. */
  placed: any[];
  /** One a piece, as it prints: face down, its touching point over the origin. */
  printed: any[];
}

/**
 * The slots, and the pieces in place and as they print, one each a piece; the caller owns them
 * all. `floor`: `glueFloor` at the same depth (one for every piece of a build), or null to leave
 * the backs flat and deep, as a quick preview does (from outside they look the same).
 */
export function glueSolids(wasm: any, pieces: GluePiece[], floor: any | null, o: { depth?: number; clearance?: number } = {}): GlueSolids {
  const depth = o.depth ?? GLUE.depth;
  const clearance = o.clearance ?? GLUE.clearance;
  const out: GlueSolids = { slots: [], placed: [], printed: [] };
  for (const piece of pieces)
    withScope((keep: Keep) => {
      const local = piece.rings.map((r) => r.map(([x, y]) => [x - piece.at[0], y - piece.at[1]] as [number, number]));
      const cs = keep(csOf(wasm, local, 'Positive'));
      const t0 = -(depth + piece.sag + 1);
      const toBody = localToBody(piece) as any;
      const prism = keep(keep(keep(extrude(wasm, cs, piece.top - t0)).translate([0, 0, t0])).transform(toBody));
      const placed = floor ? prism.subtract(floor) : prism.translate([0, 0, 0]);
      const grown = keep(cs.offset(clearance, 'Round', 2, 32));
      const slotPrism = keep(keep(keep(extrude(wasm, grown, piece.top + 2 - t0)).translate([0, 0, t0])).transform(toBody));
      out.slots.push(floor ? slotPrism.subtract(floor) : slotPrism.translate([0, 0, 0]));
      out.placed.push(placed);
      out.printed.push(placed.transform(bodyToPrint(piece) as any));
    });
  return out;
}
