// Where a keyring hole lands on a shape. The keyring is a property (mode, side, how far along),
// so it stays editable and the hole can be dragged along the edge; the CSG that bakes it into
// the outline lives in `csg2d.ts` (`applyKeyring`) and runs wherever manifold does.
//
// The drag's own maths is here too, so every app moves a ring the same way: the snaps a dragged
// ring takes (`snapRing`), the nearest point of the outline (`nearestOutlinePoint`, where a neck
// welds a floated loop back on), and the hold that keeps a punched hole's border on the part
// (`holdInside` along `holeTrack`). Pure geometry: no DOM, no manifold, so the preview and the
// build run the same functions and cannot disagree.
import { insideShapes } from '@vostok/shapes';
import type { Keyring, Shapes } from './types';
import { bboxOf, signedArea, type Box, type Pt } from './rings';

type Side = Keyring['side'];

const OUTWARD: Record<Side, Pt> = { left: [-1, 0], right: [1, 0], top: [0, 1], bottom: [0, -1] };

/**
 * The point on the outline where a line through `along` on `side` leaves the shape — a
 * ray-cast against the outer rings, so a heart's top edge is the lobe, not the bbox. Falls
 * back to the bbox edge where the line misses (a gap between two islands).
 */
export function edgePoint(shapes: Shapes, side: Side, along: number): Pt {
  const b = bboxOf(shapes);
  const t = Math.max(0, Math.min(1, along));
  const vertical = side === 'top' || side === 'bottom';
  const at = vertical ? b.minX + t * (b.maxX - b.minX) : b.minY + t * (b.maxY - b.minY);
  let best: number | null = null;
  for (const island of shapes) {
    const outer = island[0];
    if (!outer) continue;
    for (let i = 0, j = outer.length - 1; i < outer.length; j = i++) {
      const [x1, y1] = outer[j]!;
      const [x2, y2] = outer[i]!;
      const a1 = vertical ? x1 : y1;
      const a2 = vertical ? x2 : y2;
      if (a1 === a2 || at < Math.min(a1, a2) || at > Math.max(a1, a2)) continue;
      const u = (at - a1) / (a2 - a1);
      const v = vertical ? y1 + u * (y2 - y1) : x1 + u * (x2 - x1);
      if (best === null) best = v;
      else if (side === 'top' || side === 'right') best = Math.max(best, v);
      else best = Math.min(best, v);
    }
  }
  if (best === null) best = side === 'top' ? b.maxY : side === 'bottom' ? b.minY : side === 'right' ? b.maxX : b.minX;
  return vertical ? [at, best] : [best, at];
}

/** Where the hole's centre lands, in the shape's own frame. */
export function holeCentre(shapes: Shapes, k: Keyring): Pt {
  const e = edgePoint(shapes, k.side, k.along);
  const [ox, oy] = OUTWARD[k.side];
  // Inside: the hole sits `ring` in from the edge. Outside: the lug's centre sits half a ring
  // past the edge, so the lug overlaps the body by half a ring and the close blends the neck.
  const d = k.mode === 'inside' ? -(k.ring + k.dia / 2) : k.dia / 2 + k.ring / 2;
  return [e[0] + ox * d, e[1] + oy * d];
}

/** From a point in the shape's frame (a drag), the side it is nearest and how far along. */
export function nearestEdge(shapes: Shapes, p: Pt): { side: Side; along: number } {
  const b = bboxOf(shapes);
  const w = Math.max(b.maxX - b.minX, 1e-6);
  const h = Math.max(b.maxY - b.minY, 1e-6);
  const dist: Record<Side, number> = { left: p[0] - b.minX, right: b.maxX - p[0], bottom: p[1] - b.minY, top: b.maxY - p[1] };
  const side = (Object.keys(dist) as Side[]).reduce((a, s) => (dist[s] < dist[a] ? s : a));
  const along = side === 'top' || side === 'bottom' ? (p[0] - b.minX) / w : (p[1] - b.minY) / h;
  return { side, along: Math.round(Math.max(0, Math.min(1, along)) * 100) / 100 };
}

/** A continuous track around the actual outer contour, with outward vertex normals: where a ring's
 *  centre sits `ring + dia/2` in from the edge (inside) or half a ring past it (outside). */
export function holeTrack(shapes: Shapes, k: Pick<Keyring, 'mode' | 'ring' | 'dia'> & Partial<Keyring>): Pt[] {
  const ring = shapes.reduce<Pt[]>((a, island) => Math.abs(signedArea(island[0] ?? [])) > Math.abs(signedArea(a)) ? island[0]! : a, []);
  const sign = signedArea(ring) >= 0 ? 1 : -1;
  const distance = k.mode === 'inside' ? -(k.ring + k.dia / 2) : k.dia / 2 + k.ring / 2;
  return ring.map((p, i) => {
    const prev = ring[(i + ring.length - 1) % ring.length]!;
    const next = ring[(i + 1) % ring.length]!;
    const normal = (a: Pt, b: Pt): Pt => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [sign * (b[1] - a[1]) / len, -sign * (b[0] - a[0]) / len];
    };
    const a = normal(prev, p), b = normal(p, next);
    const nx = a[0] + b[0], ny = a[1] + b[1];
    const len = Math.hypot(nx, ny) || 1;
    return [p[0] + distance * nx / len, p[1] + distance * ny / len];
  });
}

/** Where a dragged ring snaps, and which of the design's centre lines it snapped to (null: not
 *  that one). `edge` says it also snapped onto the outline. */
export interface RingSnap { at: Pt; x: number | null; y: number | null; edge: boolean }

/**
 * The drag's snaps, in one place so node can hold them to their rules: guides for snapping to the
 * x or y centre, and nothing more.
 *
 * First the design's two centre lines — the vertical and horizontal lines through the middle of
 * `box`, the body's bounding box: within `within` mm of one, the ring's centre goes onto it. Then
 * the outline: within `within` of the edge, the centre goes ON it, half the ring outside. Both at
 * once — the top-centre of a tag, the middle of a bar's end — is the point where the centre line
 * crosses the outline, so the guide the preview draws runs through the ring it is drawn for; on a
 * slanted edge the plain nearest point would sit beside it. A centre line that crosses no edge
 * within reach lets go, and the edge snap wins.
 *
 * `within` is in mm: a preview passes a few screen pixels at the current zoom. A keyboard nudge
 * never comes through here — a typed number is not a drag.
 */
export function snapRing(p: Pt, body: Shapes, box: Box, within: number): RingSnap {
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  let x: number | null = Math.abs(p[0] - cx) <= within ? cx : null;
  let y: number | null = Math.abs(p[1] - cy) <= within ? cy : null;
  const lined: Pt = [x ?? p[0], y ?? p[1]];
  const q = nearestOutlinePoint(body, lined);
  if (!body.length || Math.hypot(q[0] - lined[0], q[1] - lined[1]) > within) return { at: lined, x, y, edge: false };
  // On the edge. Keep a centre line only where it actually crosses the outline near here.
  let at = q;
  if (x !== null && Math.abs(q[0] - x) > 1e-6) {
    const c = nearestCrossing(body, 'x', x, lined[1]);
    if (c !== null && Math.abs(c - lined[1]) <= within) at = [x, c];
    else x = null;
  }
  if (y !== null && Math.abs(at[1] - y) > 1e-6) {
    const c = x === null ? nearestCrossing(body, 'y', y, lined[0]) : null;
    if (c !== null && Math.abs(c - lined[0]) <= within) at = [c, y];
    else y = null;
  }
  return { at, x, y, edge: true };
}

/** Where the line x = `at` (or y = `at`) crosses any outer ring, nearest to `near` along it; null
 *  when it crosses none. */
function nearestCrossing(shapes: Shapes, axis: 'x' | 'y', at: number, near: number): number | null {
  let best: number | null = null;
  const u = axis === 'x' ? 0 : 1;
  const v: 0 | 1 = u === 0 ? 1 : 0;
  for (const island of shapes) {
    const ring = island[0] ?? [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      if (a[u] === b[u] || at < Math.min(a[u], b[u]) || at > Math.max(a[u], b[u])) continue;
      const c = a[v] + ((at - a[u]) / (b[u] - a[u])) * (b[v] - a[v]);
      if (best === null || Math.abs(c - near) < Math.abs(best - near)) best = c;
    }
  }
  return best;
}

/**
 * The closest point on any outer ring's edges to a point — the edge itself, not a vertex, so a
 * straight side answers with the point across from you, not its far corner.
 *
 * `holes: true` measures to every ring, an island's holes too (a wreath's middle): the nearest
 * edge of material wherever it is. The default, outer rings only, is what a hugging outline
 * wants, whose holes are its letters' own.
 */
export function nearestOutlinePoint(shapes: Shapes, p: Pt, opts: { holes?: boolean } = {}): Pt {
  let best: Pt = p, d = Infinity;
  for (const island of shapes) {
    for (const ring of opts.holes ? island : [island[0] ?? []]) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
        const q = projectOnSegment(p, a, b);
        const dd = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (dd < d) { d = dd; best = q; }
      }
    }
  }
  return best;
}

/** The point of the segment a–b nearest `p`. */
export function projectOnSegment(p: Pt, a: Pt, b: Pt): Pt {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return [a[0] + t * dx, a[1] + t * dy];
}

/** A closed track with every edge cut into steps no longer than `step` mm, its corners kept. */
function walkTrack(track: Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < track.length; i++) {
    const a = track[i]!, b = track[(i + 1) % track.length]!;
    out.push([a[0], a[1]]);
    const n = Math.min(Math.max(Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step), 1), 4096);
    for (let k = 1; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/**
 * Keep a hole's centre where the part survives: inside the outline with `clearance` mm of
 * material all round. A centre that already is stays put; one that is not moves to the nearest
 * point on the hole's own track (`holeTrack`, mode 'inside') that IS legal.
 *
 * Nearest-legal rather than nearest-on-track, because the track is a vertex-normal offset: on a
 * wiggly hugging outline (letters, a star's arms) its points are not all `clearance` away from
 * every part of the edge, and snapping blindly put the hole through the border. The candidates
 * are sorted by how far they are from what was asked for and the first legal one wins, so the
 * hole lands where the pointer meant as closely as the shape allows.
 *
 * `holes: true` keeps the clearance from the outline's own holes too (a wreath's middle), as
 * `nearestOutlinePoint` measures it; the default measures to the outer rings only.
 */
export function holdInside(shapes: Shapes, centre: Pt, clearance: number, track: Pt[], opts: { holes?: boolean } = {}): Pt {
  const gap = (p: Pt) => {
    const q = nearestOutlinePoint(shapes, p, opts);
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  };
  const legal = (p: Pt) => insideShapes(shapes, p) && gap(p) >= clearance - 0.05;
  if (legal(centre)) return centre;
  const byDistance = track
    .map((p) => ({ p, d: Math.hypot(p[0] - centre[0], p[1] - centre[1]) }))
    .sort((x, y) => x.d - y.d);
  for (const { p } of byDistance.slice(0, 160)) if (legal(p)) return p;
  // No VERTEX of the track is legal. The everyday case is a rounded rectangle whose corners are
  // tighter than the clearance (a 3 mm corner against 2 + 3 mm): its track has points only on the
  // corner arcs, each nearer than `clearance` to the side beside it, while the straight stretch
  // between two corners — legal along most of its length — has no vertices at all. So walk the
  // track itself every 0.25 mm, nearest first.
  const dense = walkTrack(track, 0.25)
    .map((p) => ({ p, d: Math.hypot(p[0] - centre[0], p[1] - centre[1]) }))
    .sort((x, y) => x.d - y.d);
  for (const { p } of dense) if (legal(p)) return p;
  // Nowhere on the track fits (a hole bigger than the part): leave it where the maths put it and
  // let the build's own warning say the part will not survive.
  return byDistance[0]?.p ?? centre;
}
