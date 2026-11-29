// How a flat ornament hangs: a loop welded on its edge, a tab that stands the eye clear of a busy
// edge, or a hole through the shape with a border of its own. Adapted from Laser Studio's keychain
// holder (its keyring section, and the engine's hole track and hold-inside) for a printed
// ornament, and kept here rather than moved: the two apps may part ways.
//
// Every holder rests at the shape's own hanging point (`hangingPoint`): the middle of its top, so a
// stocking hangs by its cuff, a candy cane by its hook, a star by its top point and a heart by its
// cleft. A design with a hole of its own (the names tree's topper, the snowflake tag) rests its
// Hole there instead. A project saved before the drag may carry "along the edge", a share of the
// way round the outline from that point: it still rests where it was saved.
//
// From its resting place the customer drags it in the 2D view, the way Laser Studio's ring is
// dragged (`holderCentre`, the same maths in the view and in the build): a loop or a tab goes
// anywhere, across the edge or inside it, and is welded on; a hole keeps its border on the shape.
//
//   loop   the eye's ring welded on the edge. Its centre rises off the edge until the eye is clear
//          by half a bar of the outline's hull there (the outline with its dips bridged), so in a
//          heart's cleft or a scallop's valley the ring stands proud instead of sinking into it;
//          a ring that has risen off its anchor that way stands on a neck.
//   tab    the same ring on a stem, standing `tabGap` clear of that hull: the hanger reads as one
//          on a scalloped, starry or busy edge.
//   hole   punched in from the hanging point, as far as it takes to have `border` of the shape's
//          own material all round (down a star's point until it is wide enough). A shape too thin
//          anywhere near it (a candy cane's hook) gets the hole on a boss of its own instead, as
//          Laser Studio's tab resting inside: the border is kept either way.
//
// The welding (a fillet where the ring meets the outline, nothing the design drew changed) is
// the shelf's `applyKeyring`. Millimetres, Y up, the outline centred as `flatOutline` makes it.
import { withScope } from '@vostok/manifold';
import { applyKeyring, fromCS, toCS } from '@vostok/laser/csg2d';
import { holdInside, holeTrack, nearestOutlinePoint } from '@vostok/laser/keyring';
import { bboxOf, circleRing, convexHull, insideShapes, placeShapes, pointInRing, pointSegmentDistance, roundedRectRing, signedArea, type Pt, type Ring, type Shapes } from '@vostok/shapes';

export type HolderKind = 'loop' | 'tab' | 'hole';

export const HOLDER = {
  /** The eye, mm: Ø 4 takes a ribbon or a wire hook. */
  eye: { min: 3, max: 8, default: 4 },
  /** Material round a loop's or a tab's eye, mm. */
  bar: 3,
  /** A hole's border of the shape's own material, mm. */
  border: 2.5,
  /** How far a tab's ring stands clear of the outline, mm. */
  tabGap: 3,
  /** Along the edge, % of the way round from the hanging point, + to the right (a saved place). */
  along: { min: -50, max: 50, default: 0 },
  /** How far past its own ring a moved loop's or tab's ring may stand off the outline, mm: the
   *  stem that welds it back on stays short and stout. */
  reach: 6,
} as const;

export interface HolderSpec {
  kind: HolderKind;
  /** The eye's diameter, mm. */
  eye: number;
  /** % of the way round the outline from the hanging point; + goes right across the top. */
  along: number;
  /** Where the customer moved the eye, mm from where it rests (`Holder.rest`). Absent or 0, 0:
   *  it rests. */
  moved?: Pt;
  /** The design's own hole (a star topper's middle, a tag's top): where the Hole rests. */
  own?: Pt | null;
}

export interface Holder {
  /** The outline with the holder in it: one island when it prints. */
  footprint: Shapes;
  /** The eye's centre and radius. */
  eye: Pt;
  eyeR: number;
  /** Where raised parts give way: a hole's border, and a moved loop's or tab's ring where it
   *  stands on the face. Empty for a loop or a tab at rest (their ring is off the face). */
  keepOff: Shapes;
  /** Where the holder meets the outline. */
  anchor: Pt;
  /** Where the eye rests before anyone moves it: what `HolderSpec.moved` is measured from. */
  rest: Pt;
}

const UP: Pt = [0, 1];

/** The biggest island's outline, anticlockwise. */
function mainRing(shapes: Shapes): Ring {
  let best: Ring = [];
  let area = 0;
  for (const island of shapes)
    for (const r of island) {
      const a = Math.abs(signedArea(r));
      if (a > area) {
        area = a;
        best = r;
      }
    }
  return signedArea(best) >= 0 ? best : [...best].reverse();
}

/** The shortest distance from `p` to any ring of `shapes`, mm. */
export function distanceToOutline(shapes: Shapes, p: Pt): number {
  let d = Infinity;
  for (const island of shapes)
    for (const r of island)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, pointSegmentDistance(p, r[j]!, r[i]!));
  return d;
}

/** A ring walked by arc length: the point and the outward normal (smoothed over ±`window` mm) at
 *  `s` mm from its first point. */
function walker(ring: Ring) {
  const n = ring.length;
  const cum: number[] = [0];
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    cum.push(cum[i]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[n]!;
  const wrap = (s: number) => ((s % total) + total) % total;
  const segAt = (s: number) => {
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid]! <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const point = (s0: number): Pt => {
    const s = wrap(s0);
    const i = segAt(s);
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    const len = cum[i + 1]! - cum[i]!;
    const t = len > 0 ? (s - cum[i]!) / len : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  /** Anticlockwise, the outside is on the right of each edge. */
  const normal = (s0: number, window: number): Pt => {
    let nx = 0;
    let ny = 0;
    const steps = 24;
    for (let k = 0; k <= steps; k++) {
      const s = s0 - window + (2 * window * k) / steps;
      const i = segAt(wrap(s));
      const a = ring[i]!;
      const b = ring[(i + 1) % n]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      nx += (b[1] - a[1]) / len;
      ny += -(b[0] - a[0]) / len;
    }
    const l = Math.hypot(nx, ny) || 1;
    return [nx / l, ny / l];
  };
  /** Where along the ring (mm) a point on it is: the nearest edge's. */
  const locate = (p: Pt): number => {
    let best = Infinity;
    let at = 0;
    for (let i = 0; i < n; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % n]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
      const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
      if (d < best) {
        best = d;
        at = cum[i]! + t * Math.sqrt(l2);
      }
    }
    return at;
  };
  return { total, point, normal, locate };
}

/**
 * The shape's own hanging point: on its top edge, under the middle of the points within 0.5 mm of
 * its top. A stocking's cuff, a candy cane's hook, a star's top point; a heart's two lobes have
 * their middle over the cleft, which is where a heart hangs straight.
 */
export function hangingPoint(shapes: Shapes): Pt {
  const ring = mainRing(shapes);
  const b = bboxOf([[ring]]);
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, y] of ring)
    if (y >= b.maxY - 0.5) {
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
  const x = (lo + hi) / 2;
  // The highest crossing of the vertical through it.
  let top = -Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j]!;
    const [x2, y2] = ring[i]!;
    if (x1 === x2 || x < Math.min(x1, x2) || x > Math.max(x1, x2)) continue;
    top = Math.max(top, y1 + ((x - x1) / (x2 - x1)) * (y2 - y1));
  }
  return [x, Number.isFinite(top) ? top : b.maxY];
}

/** Where on the outline the holder meets it, and which way is out: the hanging point and straight
 *  up, or slid `along` % round the outline (+ to the right across the top), turning with the
 *  edge's own smoothed normal as it goes. */
export function holderAnchor(shapes: Shapes, along: number, lugR: number): { at: Pt; out: Pt } {
  const ring = mainRing(shapes);
  const w = walker(ring);
  const s0 = w.locate(hangingPoint(shapes));
  // Anticlockwise runs right to left across the top: + along goes back along the ring.
  const slide = (-along / 100) * w.total;
  const at = w.point(s0 + slide);
  if (Math.abs(slide) < 1e-9) return { at, out: UP };
  // Straight up at the hanging point, the edge's own way out a lug's width from it.
  const n = w.normal(s0 + slide, lugR);
  const t = Math.min(1, Math.abs(slide) / (2 * lugR));
  const ox = (1 - t) * UP[0] + t * n[0];
  const oy = (1 - t) * UP[1] + t * n[1];
  const l = Math.hypot(ox, oy) || 1;
  return { at, out: [ox / l, oy / l] };
}

/** A stem from `a` to `b`, `w` across with round ends: Laser Studio's neck, from the anchor a
 *  quarter of its width into the outline to the ring's centre. */
function stem(a: Pt, b: Pt, w: number): Shapes {
  const gap = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  return placeShapes([[roundedRectRing(gap + w * 0.5, w, w / 2)]], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, deg);
}

/** The outline near `at` with its dips bridged: the convex hull of every point within `r`. */
function localHull(shapes: Shapes, at: Pt, r: number): Ring {
  const near: Pt[] = [];
  for (const island of shapes) for (const ring of island) for (const p of ring) if (Math.hypot(p[0] - at[0], p[1] - at[1]) <= r) near.push(p);
  near.push(at);
  return convexHull(near);
}

/** How far `p` is outside a convex ring, mm; 0 inside it. */
function outsideHull(hull: Ring, p: Pt): number {
  if (hull.length < 3 || pointInRing(p, hull)) return hull.length < 3 ? Infinity : 0;
  let d = Infinity;
  for (let i = 0, j = hull.length - 1; i < hull.length; j = i++) d = Math.min(d, pointSegmentDistance(p, hull[j]!, hull[i]!));
  return d;
}

/**
 * The weld's leftovers sealed. The shelf's fillet stops where the outline's own dips begin, so
 * where the ring lands beside one (a scallop's valley) it can leave a crevice: a pocket behind a
 * hairline mouth, a notch too narrow to print. Every crevice under 2 mm across that touches what
 * the holder added is filled; the outline's own dips elsewhere, and the eye (Ø 3 at least), are
 * left as they are.
 */
const CREVICE = 1;
function sealCrevices(wasm: any, shapes: Shapes, outline: Shapes, eye: Pt, eyeR: number): Shapes {
  return withScope((keep) => {
    const cs = toCS(wasm, shapes, keep);
    // The close redraws the eye coarser; it is no crevice.
    const eyeZone = toCS(wasm, [[circleRing(eye[0], eye[1], eyeR + 0.3, 96)]], keep);
    // What the holder added, without the tessellation hairs two offset round trips leave along
    // every edge, and a hair round it so a crevice in its side touches it.
    const added = keep(keep(keep(keep(cs.subtract(toCS(wasm, outline, keep))).offset(-0.1, 'Round')).offset(0.15, 'Round')).simplify(1e-3));
    const closed = keep(keep(keep(cs.offset(CREVICE, 'Round')).offset(-CREVICE, 'Round')).simplify(1e-3));
    const gaps = keep(keep(closed.subtract(cs)).subtract(eyeZone));
    let fill: any = null;
    for (const part of gaps.decompose() as any[]) {
      keep(part);
      if (keep(part.intersect(added)).area() < 1e-4) continue;
      fill = fill ? keep(fill.add(part)) : part;
    }
    if (!fill) return shapes;
    return fromCS(keep(keep(cs.add(fill)).simplify(1e-3)), keep);
  });
}

/**
 * A boss's slivers trimmed: where it crosses an edge of the outline at a slant (into a wreath's
 * middle, under a candy cane's hook) it leaves a wedge thinner than two nozzle lines. Every such
 * wedge of what the boss added goes; the outline's own edges and the eye are left as they are.
 */
const SLIVER = 0.4;
function trimSlivers(wasm: any, shapes: Shapes, outline: Shapes, eye: Pt, eyeR: number): Shapes {
  return withScope((keep) => {
    const cs = toCS(wasm, shapes, keep);
    const eyeZone = toCS(wasm, [[circleRing(eye[0], eye[1], eyeR + 0.3, 96)]], keep);
    const added = keep(keep(keep(keep(cs.subtract(toCS(wasm, outline, keep))).offset(-0.1, 'Round')).offset(0.15, 'Round')).simplify(1e-3));
    const opened = keep(keep(keep(cs.offset(-SLIVER, 'Round')).offset(SLIVER, 'Round')).simplify(1e-3));
    const thin = keep(keep(cs.subtract(opened)).subtract(eyeZone));
    let cut: any = null;
    for (const part of thin.decompose() as any[]) {
      keep(part);
      // Tessellation hairs along every curve are far under this.
      if (part.area() < 0.005 || keep(part.intersect(added)).area() < 1e-4) continue;
      cut = cut ? keep(cut.add(part)) : part;
    }
    if (!cut) return shapes;
    return fromCS(keep(keep(cs.subtract(cut)).simplify(1e-3)), keep);
  });
}

/**
 * Pockets the ring trapped filled: where it closes the mouth of a dip beside it (a scallop's
 * valley), the air behind it is a hole nobody drew. Every hole of the footprint within `r` of
 * `near` goes, except the eye and the outline's own holes (a wreath's middle, a penguin's eyes).
 */
function fillPockets(wasm: any, footprint: Shapes, outline: Shapes, eye: Pt, near: Pt, r: number): Shapes {
  const own: Shapes = [];
  for (const island of outline) for (const ring of island) if (signedArea(ring) < 0) own.push([[...ring].reverse()]);
  const pockets: Shapes = [];
  for (const island of footprint)
    for (const ring of island) {
      if (signedArea(ring) >= 0 || pointInRing(eye, ring)) continue;
      if (!ring.some((p) => Math.hypot(p[0] - near[0], p[1] - near[1]) <= r)) continue;
      const filled = [...ring].reverse();
      if (own.length && withScope((keep) => keep(toCS(wasm, [[filled]], keep).intersect(toCS(wasm, own, keep))).area()) > 0.01) continue;
      pockets.push([filled]);
    }
  if (!pockets.length) return footprint;
  return withScope((keep) => fromCS(keep(keep(toCS(wasm, [...footprint, ...pockets], keep)).simplify(1e-3)), keep));
}

/** The first distance from `from`, in 0.1 mm steps up to `max`, at which `ok` holds; null if none. */
function firstAlong(from: number, max: number, ok: (d: number) => boolean): number | null {
  for (let d = from; d <= max + 1e-9; d += 0.1) if (ok(d)) return d;
  return null;
}

/** How much narrower than the knob a neck under it is, mm: at least this, or a fifth of the
 *  knob's radius. */
const NECK = { least: 0.8, share: 0.2 } as const;
/** A knob is round: across, no wider than this many times its depth (an angel's halo is not one). */
const KNOB_ROUND = 1.6;
/** The furthest a hole walks in from the top, in its own clearances (eye radius + border): down a
 *  long thin spire (a north star's top point, a village's steeple) it would end in the body, so
 *  it gets a boss at the tip instead. */
const DEEPEST = 2.3;

/**
 * A round knob on top that a hole walking in from `at` would pass on its way down (a tree's ball,
 * a snowflake's top bead, a candle's flame): its middle (`d` mm in) and its radius, or null. The
 * walk follows the deepest point of each step, `r` the room round it; the knob is the most room
 * before a neck at least `NECK` narrower, and only when it is round, not a bar across the top.
 */
function knobAbove(shapes: Shapes, at: Pt, out: Pt, until: number): { d: number; r: number } | null {
  let best = { d: 0, r: 0 };
  for (let d = 0.1; d <= until + 1e-9; d += 0.1) {
    const p: Pt = [at[0] - out[0] * d, at[1] - out[1] * d];
    const r = insideShapes(shapes, p) ? distanceToOutline(shapes, p) : 0;
    if (r > best.r) best = { d, r };
    else if (best.r > 0 && r < best.r - Math.max(NECK.least, NECK.share * best.r)) {
      // Round: across the knob's middle it reaches about as far as it does down.
      const c: Pt = [at[0] - out[0] * best.d, at[1] - out[1] * best.d];
      const side: Pt = [out[1], -out[0]];
      const reach = (k: number) => {
        let s = best.r;
        while (s < KNOB_ROUND * best.r + 0.2 && insideShapes(shapes, [c[0] + side[0] * k * s, c[1] + side[1] * k * s])) s += 0.1;
        return s;
      };
      return reach(1) <= KNOB_ROUND * best.r && reach(-1) <= KNOB_ROUND * best.r ? best : null;
    }
  }
  return null;
}

/**
 * The eye on a boss of its own: a disc `ring` mm round it welded to the outline, sealed as a
 * loop's weld is and trimmed, so there is no notch where its fillet meets the outline and no wedge
 * where it crosses an edge. Raised parts give way round the disc.
 */
function boss(wasm: any, outline: Shapes, c: Pt, eye: number, ring: number, anchor: Pt): Holder {
  const eyeR = eye / 2;
  const k = { mode: 'outside', side: 'top', along: 0.5, dia: eye, ring } as const;
  const sealed = sealCrevices(wasm, applyKeyring(wasm, outline, c, k), outline, c, eyeR);
  // Trimming a wedge can leave a notch where it was: sealed once more.
  const footprint = sealCrevices(wasm, trimSlivers(wasm, sealed, outline, c, eyeR), outline, c, eyeR);
  return { footprint, eye: c, eyeR, keepOff: [[circleRing(c[0], c[1], eyeR + ring, 64)]], anchor, rest: c };
}

/** The hole punched through the shape at `c`, its border the shape's own material. */
function punched(wasm: any, outline: Shapes, c: Pt, eye: number, anchor: Pt): Holder {
  const k = { mode: 'inside', side: 'top', along: 0.5, dia: eye, ring: HOLDER.border } as const;
  return { footprint: applyKeyring(wasm, outline, c, k), eye: c, eyeR: eye / 2, keepOff: [[circleRing(c[0], c[1], eye / 2 + HOLDER.border, 64)]], anchor, rest: c };
}

/** Whether a hole of this eye at `c` keeps its border of the shape's own material all round. */
const holeFits = (outline: Shapes, c: Pt, eye: number): boolean => insideShapes(outline, c) && distanceToOutline(outline, c) >= eye / 2 + HOLDER.border - 0.05;

/**
 * Where a moved holder's eye goes, from where it rests and how far it was moved: Laser Studio's
 * ring drag, the same in the 2D view (live, as it is dragged) and in the build.
 *
 *   loop, tab   free: inside the shape, across its edge or off it, and welded on wherever it lands.
 *               Off the shape it is held within `HOLDER.reach` past its own ring, so the stem that
 *               welds it back on stays short.
 *   hole        kept where its border stays on the shape: one that would break the edge is pulled
 *               to the nearest place that keeps it (`holdInside`). Where nothing near does (a
 *               candy cane's hook), it stays where it was put, on the shape, on a boss of its own.
 *
 * `outline` is the one the holder is applied to (each island's outer ring first).
 */
export function holderCentre(outline: Shapes, kind: HolderKind, eye0: number, rest: Pt, moved: Pt): Pt {
  const eye = Math.min(HOLDER.eye.max, Math.max(HOLDER.eye.min, eye0));
  const eyeR = eye / 2;
  const want: Pt = [rest[0] + moved[0], rest[1] + moved[1]];
  if (!outline.length) return want;
  const inside = insideShapes(outline, want);
  if (kind === 'hole') {
    if (holeFits(outline, want, eye)) return want;
    // Off the shape: from the nearest point of its edge.
    const on = inside ? want : nearestOutlinePoint(outline, want, { holes: true });
    const clear = eyeR + HOLDER.border;
    const held = holdInside(outline, on, clear, holeTrack(outline, { mode: 'inside', dia: eye, ring: HOLDER.border }), { holes: true });
    return holeFits(outline, held, eye) && Math.hypot(held[0] - on[0], held[1] - on[1]) <= clear + 0.5 ? held : on;
  }
  if (inside) return want;
  const q = nearestOutlinePoint(outline, want, { holes: true });
  const gap = Math.hypot(want[0] - q[0], want[1] - q[1]);
  const most = eyeR + HOLDER.bar + HOLDER.reach;
  return gap <= most ? want : [q[0] + ((want[0] - q[0]) * most) / gap, q[1] + ((want[1] - q[1]) * most) / gap];
}

/** The holder built where it was moved to (`holderCentre` says where). */
function movedHolder(wasm: any, outline: Shapes, kind: HolderKind, eye: number, c: Pt, rest: Pt): Holder {
  const eyeR = eye / 2;
  const anchor = nearestOutlinePoint(outline, c, { holes: true });
  const inside = insideShapes(outline, c);
  if (kind === 'hole') {
    const h = holeFits(outline, c, eye) ? punched(wasm, outline, c, eye, anchor) : boss(wasm, outline, c, eye, HOLDER.border, anchor);
    return { ...h, rest };
  }
  // Inside the shape a loop or a tab is its ring on the face: welded as a boss is.
  if (inside) return { ...boss(wasm, outline, c, eye, HOLDER.bar, anchor), rest };
  const bar = HOLDER.bar;
  const lugR = eyeR + bar;
  const gap = Math.hypot(c[0] - anchor[0], c[1] - anchor[1]);
  const k = { mode: 'outside', side: 'top', along: 0.5, dia: eye, ring: bar } as const;
  // As at rest: a tab always stands on its stem; a loop gets a neck once its ring no longer
  // covers the edge it hangs from.
  const neck = kind === 'tab' || gap > lugR - 0.5 ? stem(anchor, c, eye + bar) : undefined;
  const welded = applyKeyring(wasm, outline, c, k, neck ? { neck } : {});
  const mid: Pt = [(anchor[0] + c[0]) / 2, (anchor[1] + c[1]) / 2];
  const footprint = fillPockets(wasm, sealCrevices(wasm, welded, outline, c, eyeR), outline, c, mid, gap / 2 + lugR + 2 * bar);
  // Nearer the edge than a loop rests, the eye reaches over the face: raised parts give way round
  // its ring there, as they do round a hole's border.
  const keepOff: Shapes = gap < eyeR + bar / 2 - 0.05 ? [[circleRing(c[0], c[1], lugR, 64)]] : [];
  return { footprint, eye: c, eyeR, keepOff, anchor, rest };
}

/** The outline with its holder: the ring welded on, or the hole punched, and where raised parts
 *  must give way; where the customer moved it, or where it rests. */
export function applyHolder(wasm: any, outline: Shapes, spec: HolderSpec): Holder {
  const eye = Math.min(HOLDER.eye.max, Math.max(HOLDER.eye.min, spec.eye));
  const rested = restingHolder(wasm, outline, spec, eye);
  const m = spec.moved;
  if (!m || Math.hypot(m[0], m[1]) < 0.05) return rested;
  return movedHolder(wasm, outline, spec.kind, eye, holderCentre(outline, spec.kind, eye, rested.rest, m), rested.rest);
}

/** The holder where it rests: at the shape's hanging point (or a saved share of the way round
 *  from it), or a Hole at the design's own. */
function restingHolder(wasm: any, outline: Shapes, spec: HolderSpec, eye: number): Holder {
  const eyeR = eye / 2;
  const b = bboxOf(outline);
  const reach = Math.max(b.maxX - b.minX, b.maxY - b.minY);

  if (spec.kind === 'hole' && spec.own) {
    // The design's own hole (the names tree's topper, the snowflake tag): punched there, or, for
    // an eye bigger than the design made room for, on a boss round the same middle, so the piece
    // still hangs straight from it.
    const c = spec.own;
    return holeFits(outline, c, eye) ? punched(wasm, outline, c, eye, c) : boss(wasm, outline, c, eye, HOLDER.border, c);
  }

  if (spec.kind === 'hole') {
    const border = HOLDER.border;
    const clear = eyeR + border;
    const { at, out } = holderAnchor(outline, spec.along, clear);
    const centre = (d: number): Pt => [at[0] - out[0] * d, at[1] - out[1] * d];
    const legal = (d: number) => holeFits(outline, centre(d), eye);
    // In from the edge as far as it takes, but never past the middle of the shape.
    const d = firstAlong(clear, reach * 0.45, legal);
    // Never past a knob's neck into the body: a knob too small for the hole and its border is
    // grown round its own middle into a boss that is (a tree's ball, a snowflake's top bead).
    const knob = knobAbove(outline, at, out, d ?? reach * 0.45);
    if (knob && knob.r < clear - 0.05) return boss(wasm, outline, centre(knob.d), eye, border, at);
    if (d !== null && d <= DEEPEST * clear) return punched(wasm, outline, centre(d), eye, at);
    // Too thin anywhere near: the hole on a boss of its own, resting where the border would be.
    return boss(wasm, outline, centre(clear), eye, border, at);
  }

  const bar = HOLDER.bar;
  const lugR = eyeR + bar;
  const { at, out } = holderAnchor(outline, spec.along, lugR);
  const centre = (d: number): Pt => [at[0] + out[0] * d, at[1] + out[1] * d];
  // A loop: half the bar of air at least between the eye and the outline's hull. A tab: the
  // whole ring clear of it by the gap.
  const hull = localHull(outline, at, 3 * lugR);
  const clearance = spec.kind === 'tab' ? lugR + HOLDER.tabGap : eyeR + bar / 2;
  const d = firstAlong(clearance, clearance + reach * 0.5, (x) => {
    const c = centre(x);
    return outsideHull(hull, c) >= clearance - 1e-3 && !insideShapes(outline, c) && distanceToOutline(outline, c) >= clearance - 1e-3;
  }) ?? clearance;
  const c = centre(d);
  const k = { mode: 'outside', side: 'top', along: 0.5, dia: eye, ring: bar } as const;
  // A tab always stands on its stem; a loop gets a neck only where it has had to rise so far off
  // the anchor that the ring no longer covers it.
  const neck = spec.kind === 'tab' || d > lugR - 0.5 ? stem(at, c, eye + bar) : undefined;
  const welded = applyKeyring(wasm, outline, c, k, neck ? { neck } : {});
  const mid: Pt = [(at[0] + c[0]) / 2, (at[1] + c[1]) / 2];
  const r = d / 2 + lugR + 2 * bar;
  const footprint = fillPockets(wasm, sealCrevices(wasm, welded, outline, c, eyeR), outline, c, mid, r);
  return { footprint, eye: c, eyeR, keepOff: [], anchor: at, rest: c };
}
