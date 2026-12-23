// Where a gift hangs from a key ring: a round tab grown onto its outline, or a hole inside its edge,
// at a place the customer picks and slides along the edge from there.
import type { Values } from '../gift';
import type { Kit } from './kit';
import type { Pt, Section } from './section';

/** The hole a gift opens with, for a split ring, and the least wall round any, mm. */
export const HOLE = 5;
export const WALL = 2.2;
/** What the customer can ask for: a jump ring to a thick strap. */
export const RING_HOLE: [number, number] = [3, 8];
/** The middle of a split ring's wire from its middle, mm. */
export const SPLIT = 9;
/** The air a tab keeps between its hole and the outline it grows from. */
const AIR = 0.1;

export type Spot = 'left' | 'top' | 'right';
export interface Ring {
  kind: 'tab' | 'hole';
  /** The middle of the hole. */
  at: Pt;
  /** Straight away from the gift there, length 1: the way the key ring hangs. */
  out: Pt;
  /** Half the hole. */
  r: number;
}
export interface Ringed {
  /** The outline with its tab, the hole not cut yet: `k.pierce` does that. */
  shape: Section;
  ring: Ring | null;
}
export interface RingOptions {
  /** Where the places are: degrees seen from the middle of the shape (0 right, 90 up), or a point
   *  near the edge. Default: left 180, top 90, right 0. */
  spots?: Partial<Record<Spot, number | Pt>>;
  /** The hole at most, mm, where the gift has no more room. Default: as wide as asked for. */
  most?: number;
  /** How softly the tab runs into the outline, mm. Default 2. */
  flare?: number;
  /** The least wall between a hole and the edge, mm. Default WALL. */
  wall?: number;
}
const SPOTS: Record<Spot, number> = { left: 180, top: 90, right: 0 };

/** The ring the values ask for, on an outline without holes. A hole that does not fit in it becomes
 *  a tab. The hole's or the tab's middle runs on a line that keeps one distance from the edge, so
 *  wherever it is slid it is as well held as anywhere else and never dents the outline. */
export function ringOn(k: Kit, shape: Section, v: Values, o: RingOptions = {}): Ringed {
  if (v.ring === 'none' || !v.ring) return { shape, ring: null };
  const spot = (String(v.spot) in SPOTS ? v.spot : 'top') as Spot;
  const aim = o.spots?.[spot] ?? SPOTS[spot];
  const solid = shape.fillHoles();
  const r = Math.min(Number(v.hole) || HOLE, o.most ?? Infinity) / 2;
  const tab = r + WALL;
  const inside = v.ring === 'hole' ? track(solid.grow(-(r + (o.wall ?? WALL)))) : null;
  const line = inside ?? track(solid.grow(r + AIR))!;
  const from = typeof aim === 'number' ? line.towards(solid.box().cx, solid.box().cy, aim) : line.nearest(aim);
  // Clockwise, so that from the top it goes the way the slider does.
  const s = from - (Number(v.slide) || 0);
  const at = line.at(s);
  const [a, b] = [line.at(s - 4), line.at(s + 4)];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const away: Pt = [(b[1] - a[1]) / len, (a[0] - b[0]) / len];
  // In a dip the straight way out ends on the other side of it: the ring swings to where it is clear.
  const swing = (deg: number): Pt => {
    const [c, d] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    return [away[0] * c - away[1] * d, away[0] * d + away[1] * c];
  };
  const clear = (p: Pt) => solid.and(k.circle(3, at[0] + 2 * SPLIT * p[0], at[1] + 2 * SPLIT * p[1], 16)).empty();
  const out = [0, 10, -10, 20, -20, 30, -30, 45, -45, 60, -60, 75, -75, 90, -90].map(swing).find(clear) ?? away;
  if (inside) return { shape, ring: { kind: 'hole', at, out, r } };
  const flare = o.flare ?? 2;
  const body = shape.add(k.circle(tab, ...at));
  const soft = body.roundIn(flare).sub(shape.roundIn(flare)).and(k.circle(tab + flare * 2.2, ...at));
  const joined = body.add(soft);
  // Between a tab and a notch no little window may stay open.
  return { shape: joined.add(joined.fillHoles().sub(solid)), ring: { kind: 'tab', at, out, r } };
}

/** The outer ring of a section as a line one walks along, anticlockwise. Null when there is none. */
function track(s: Section) {
  const rings = s.rings();
  let ring: Pt[] = [];
  let most = 0;
  for (const r of rings) {
    let a = 0;
    for (let i = 0; i < r.length; i++) {
      const [p, q] = [r[i]!, r[(i + 1) % r.length]!];
      a += p[0] * q[1] - q[0] * p[1];
    }
    if (a > most) [most, ring] = [a, r];
  }
  if (!ring.length) return null;
  const n = ring.length;
  const upTo = [0];
  for (let i = 0; i < n; i++) upTo.push(upTo[i]! + Math.hypot(ring[(i + 1) % n]![0] - ring[i]![0], ring[(i + 1) % n]![1] - ring[i]![1]));
  const all = upTo[n]!;
  const at = (s0: number): Pt => {
    const d = ((s0 % all) + all) % all;
    let i = upTo.findIndex((x, j) => j > 0 && x >= d) - 1;
    if (i < 0) i = n - 1;
    const [p, q] = [ring[i]!, ring[(i + 1) % n]!];
    const t = (d - upTo[i]!) / (upTo[i + 1]! - upTo[i]! || 1);
    return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
  };
  return {
    at,
    /** Where a ray from (x, y) leaves the shape for good. */
    towards(x: number, y: number, deg: number): number {
      const [c, d] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      let far = -1;
      let best = 0;
      for (let i = 0; i < n; i++) {
        const [p, q] = [ring[i]!, ring[(i + 1) % n]!];
        const [px, py, qx, qy] = [p[0] - x, p[1] - y, q[0] - x, q[1] - y];
        const [up, uq] = [px * d - py * c, qx * d - qy * c];
        if (up * uq > 0 || up === uq) continue;
        const t = up / (up - uq);
        const r = (px + t * (qx - px)) * c + (py + t * (qy - py)) * d;
        if (r > far) [far, best] = [r, upTo[i]! + t * (upTo[i + 1]! - upTo[i]!)];
      }
      return best;
    },
    nearest([x, y]: Pt): number {
      let near = Infinity;
      let best = 0;
      for (let i = 0; i < n; i++) {
        const [p, q] = [ring[i]!, ring[(i + 1) % n]!];
        const [ux, uy] = [q[0] - p[0], q[1] - p[1]];
        const t = Math.max(0, Math.min(1, ((x - p[0]) * ux + (y - p[1]) * uy) / (ux * ux + uy * uy || 1)));
        const d = Math.hypot(p[0] + t * ux - x, p[1] + t * uy - y);
        if (d < near) [near, best] = [d, upTo[i]! + t * (upTo[i + 1]! - upTo[i]!)];
      }
      return best;
    },
  };
}
