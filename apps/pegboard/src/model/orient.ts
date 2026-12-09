// Which side of someone's model goes against the board, and the turn that puts it there. Plain
// arithmetic on a triangle list: no geometry kernel, so a node test runs it as it is.
//
// A side is a direction out of the model. Its plane is the model's furthest point that way, so
// nothing of the model can stand behind the board, and the side is flat where triangles facing
// that way lie on that plane: that is where hooks can go.
//
// Module frame, as every accessory's: x across, z up from the bed, the side flat on y = 0 with the
// board behind it in +y and the model in front, toward -y.
import { prng } from '@vostok/watermark';

export type Vec3 = [number, number, number];

/** Two mount roots' worth of flat, mm²: a side with less cannot hang the model. */
export const MIN_FLAT = 150;
/** How far from its plane a corner of a flat triangle may be, mm: exports are not exact. */
const PLANE_TOL = 0.1;
/** How far from the side's own direction a flat triangle may face: 2.5 degrees. */
const FACING = Math.cos((2.5 * Math.PI) / 180);
/** A side this close to level is a floor or a lid; others stand upright as the model was drawn. */
const UPRIGHT = 0.2;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A flat side of the model. */
export interface Side {
  /** Out of the model through this side, in the model's own frame: toward the board. Unit. */
  dir: Vec3;
  /** Where the side's plane is along `dir`: the model's furthest point that way, mm. */
  at: number;
  /** Flat area on that plane, mm². */
  area: number;
  /** The triangles that lie flat on it. */
  tris: number[];
}

const corner = (pos: ArrayLike<number>, idx: ArrayLike<number>, t: number, k: number, stride: number): Vec3 => {
  const i = idx[t * 3 + k]! * stride;
  return [pos[i]!, pos[i + 1]!, pos[i + 2]!];
};

/** A triangle's normal times twice its area. */
function areaVector(pos: ArrayLike<number>, idx: ArrayLike<number>, t: number, stride: number): Vec3 {
  const a = corner(pos, idx, t, 0, stride), b = corner(pos, idx, t, 1, stride), c = corner(pos, idx, t, 2, stride);
  return cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
}

/** The model's side facing `toward`: its plane, and the triangles lying flat on it. */
export function sideToward(pos: ArrayLike<number>, idx: ArrayLike<number>, toward: Vec3, stride = 3): Side {
  const dir = unit(toward);
  let at = -Infinity;
  for (let i = 0; i < pos.length; i += stride) at = Math.max(at, dir[0] * pos[i]! + dir[1] * pos[i + 1]! + dir[2] * pos[i + 2]!);
  const tris: number[] = [];
  let area = 0;
  for (let t = 0; t < idx.length / 3; t++) {
    const n = areaVector(pos, idx, t, stride);
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len < 1e-12 || dot(n, dir) < FACING * len) continue;
    let flat = true;
    for (let k = 0; k < 3 && flat; k++) flat = dot(corner(pos, idx, t, k, stride), dir) >= at - PLANE_TOL;
    if (!flat) continue;
    tris.push(t);
    area += len / 2;
  }
  return { dir, at, area, tris };
}

/** The same side, its direction the mean of its flat triangles': exact for a face a little off the
 *  direction it was found by. */
function settle(pos: ArrayLike<number>, idx: ArrayLike<number>, side: Side, stride: number): Side {
  if (!side.tris.length) return side;
  const sum: Vec3 = [0, 0, 0];
  for (const t of side.tris) {
    const n = areaVector(pos, idx, t, stride);
    sum[0] += n[0];
    sum[1] += n[1];
    sum[2] += n[2];
  }
  const again = sideToward(pos, idx, sum, stride);
  return again.area >= side.area ? again : side;
}

/** The side the customer asked for, made exact. */
export function chosenSide(pos: ArrayLike<number>, idx: ArrayLike<number>, toward: Vec3, stride = 3): Side {
  return settle(pos, idx, sideToward(pos, idx, toward, stride), stride);
}

/** The side hooks go on when the customer has not chosen one: the largest flat side of those that
 *  stand upright as the model was drawn, so it hangs the way it stands; the largest of all when no
 *  upright side has room for two mounts. */
export function flattestSide(pos: ArrayLike<number>, idx: ArrayLike<number>, stride = 3): Side {
  // Every direction the model faces, by area, to about two degrees.
  const buckets = new Map<string, { area: number; n: Vec3 }>();
  for (let t = 0; t < idx.length / 3; t++) {
    const n = areaVector(pos, idx, t, stride);
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len < 1e-12) continue;
    const key = `${Math.round((n[0] / len) * 30)},${Math.round((n[1] / len) * 30)},${Math.round((n[2] / len) * 30)}`;
    const b = buckets.get(key) ?? { area: 0, n: [0, 0, 0] as Vec3 };
    b.area += len / 2;
    b.n = [b.n[0] + n[0], b.n[1] + n[1], b.n[2] + n[2]];
    buckets.set(key, b);
  }
  const sides = [...buckets.values()]
    .sort((a, b) => b.area - a.area)
    .slice(0, 24)
    .map((b) => settle(pos, idx, sideToward(pos, idx, b.n, stride), stride));
  const biggest = (list: Side[]) => list.reduce<Side | null>((best, s) => (!best || s.area > best.area + 1e-6 ? s : best), null);
  const upright = biggest(sides.filter((s) => Math.abs(s.dir[2]) < UPRIGHT && s.area >= MIN_FLAT));
  return upright ?? biggest(sides) ?? sideToward(pos, idx, [0, 1, 0], stride);
}

/** The turn that puts `dir` toward the board (+y) and keeps the model's own up as near up as it
 *  goes: its rows are the model's directions that become x, y and z. A side that is a floor or a
 *  lid takes the model's back (+y) as up. */
export function turnToward(dir: Vec3): [Vec3, Vec3, Vec3] {
  const d = unit(dir);
  const up = Math.abs(d[2]) < 0.99 ? unit([-d[2] * d[0], -d[2] * d[1], 1 - d[2] * d[2]]) : unit([-d[1] * d[0], 1 - d[1] * d[1], -d[1] * d[2]]);
  return [cross(d, up), d, up];
}

/** A side laid on the board: the move from the model's frame to the module frame, and the flat part
 *  of the side in it. */
export interface Placed {
  /** Column-major 4 x 4, as manifold's `transform` takes it. */
  matrix: number[];
  /** The rows of the turn alone: the model's directions that become x, y and z. */
  turn: [Vec3, Vec3, Vec3];
  /** The flat triangles of the side, across (x) and up (z), each counter-clockwise. */
  rings: [number, number][][];
  /** The flat part's extent: across centred on 0, up from the bed, mm. */
  box: { u0: number; u1: number; v0: number; v1: number };
  /** The model's size as it hangs: across, front to back, tall, mm. */
  size: Vec3;
}

/** Turn the model so `side` faces the board, slide its plane onto y = 0 and its flat part's middle
 *  onto x = 0, and stand it on the bed. */
export function placeSide(pos: ArrayLike<number>, idx: ArrayLike<number>, side: Side, stride = 3): Placed {
  const turn = turnToward(side.dir);
  const [r, d, up] = turn;
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += stride) {
    const p: Vec3 = [pos[i]!, pos[i + 1]!, pos[i + 2]!];
    const q: Vec3 = [dot(r, p), dot(d, p), dot(up, p)];
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k]!, q[k]!);
      hi[k] = Math.max(hi[k]!, q[k]!);
    }
  }
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  const flat: [number, number][][] = side.tris.map((t) => {
    const ring = [0, 1, 2].map((k): [number, number] => {
      const p = corner(pos, idx, t, k, stride);
      const u = dot(r, p), v = dot(up, p);
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
      return [u, v];
    });
    const [a, b, c] = ring as [[number, number], [number, number], [number, number]];
    return (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) < 0 ? [a, c, b] : ring;
  });
  if (!flat.length) {
    u0 = u1 = (lo[0] + hi[0]) / 2;
    v0 = v1 = lo[2];
  }
  const tx = -(u0 + u1) / 2, ty = -side.at, tz = -lo[2];
  return {
    matrix: [r[0], d[0], up[0], 0, r[1], d[1], up[1], 0, r[2], d[2], up[2], 0, tx, ty, tz, 1],
    turn,
    rings: flat.map((ring) => ring.map(([u, v]): [number, number] => [u + tx, v + tz])),
    box: { u0: u0 + tx, u1: u1 + tx, v0: v0 + tz, v1: v1 + tz },
    size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
  };
}

/** A direction as the module frame has it, back in the model's own frame. */
export const unturn = (turn: [Vec3, Vec3, Vec3], v: Vec3): Vec3 =>
  unit([0, 1, 2].map((k) => turn[0][k]! * v[0] + turn[1][k]! * v[1] + turn[2][k]! * v[2]) as Vec3);

/* ---------------------------------------------------------------- inside the model */

/** The triangles, with the box round each, for the questions below. */
export interface Soup {
  pos: ArrayLike<number>;
  idx: ArrayLike<number>;
  stride: number;
  /** min x, y, z, max x, y, z per triangle. */
  boxes: Float64Array;
}
export function soupOf(pos: ArrayLike<number>, idx: ArrayLike<number>, stride = 3): Soup {
  const n = idx.length / 3;
  const boxes = new Float64Array(n * 6);
  for (let t = 0; t < n; t++) {
    for (let a = 0; a < 3; a++) {
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < 3; k++) {
        const v = pos[idx[t * 3 + k]! * stride + a]!;
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      boxes[t * 6 + a] = lo;
      boxes[t * 6 + 3 + a] = hi;
    }
  }
  return { pos, idx, stride, boxes };
}

/** Whether a point is inside the closed surface: crossings of a ray along +x, counted. */
export function inside(s: Soup, p: Vec3): boolean {
  // A hair off the axis, so the ray never runs down a shared edge.
  const dir: Vec3 = [1, 1.3e-5, 0.7e-5];
  let crossings = 0;
  for (let t = 0; t < s.idx.length / 3; t++) {
    const b = t * 6;
    // The ray leans a hair off x, so a box is widened a little more than it ever leans.
    if (s.boxes[b + 3]! < p[0] || s.boxes[b + 1]! > p[1] + 0.01 || s.boxes[b + 4]! < p[1] - 0.01 || s.boxes[b + 2]! > p[2] + 0.01 || s.boxes[b + 5]! < p[2] - 0.01) continue;
    const a = corner(s.pos, s.idx, t, 0, s.stride), q = corner(s.pos, s.idx, t, 1, s.stride), c = corner(s.pos, s.idx, t, 2, s.stride);
    const e1: Vec3 = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], e2: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const h = cross(dir, e2);
    const det = dot(e1, h);
    if (Math.abs(det) < 1e-14) continue;
    const f = 1 / det;
    const sv: Vec3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const u = f * dot(sv, h);
    if (u < 0 || u > 1) continue;
    const qv = cross(sv, e1);
    const v = f * dot(dir, qv);
    if (v < 0 || u + v > 1) continue;
    if (f * dot(e2, qv) > 0) crossings++;
  }
  return crossings % 2 === 1;
}

/** The closest point of triangle abc to p (Ericson, Real-Time Collision Detection 5.1.5), as its
 *  distance squared. */
function distance2(p: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const sub = (x: Vec3, y: Vec3): Vec3 => [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  const at = (q: Vec3) => {
    const w = sub(p, q);
    return dot(w, w);
  };
  const along = (o: Vec3, e: Vec3, k: number): Vec3 => [o[0] + e[0] * k, o[1] + e[1] * k, o[2] + e[2] * k];
  if (d1 <= 0 && d2 <= 0) return at(a);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return at(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(along(a, ab, d1 / (d1 - d3)));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return at(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(along(a, ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return at(along(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))));
  const den = 1 / (va + vb + vc);
  const v = vb * den, w = vc * den;
  return at([a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]);
}

/** Whether every point of the surface is at least `room` mm from p. */
export function clearOf(s: Soup, p: Vec3, room: number): boolean {
  const r2 = room * room;
  for (let t = 0; t < s.idx.length / 3; t++) {
    const b = t * 6;
    if (s.boxes[b]! > p[0] + room || s.boxes[b + 3]! < p[0] - room || s.boxes[b + 1]! > p[1] + room || s.boxes[b + 4]! < p[1] - room || s.boxes[b + 2]! > p[2] + room || s.boxes[b + 5]! < p[2] - room) continue;
    if (distance2(p, corner(s.pos, s.idx, t, 0, s.stride), corner(s.pos, s.idx, t, 1, s.stride), corner(s.pos, s.idx, t, 2, s.stride)) < r2) return false;
  }
  return true;
}

/** The covert mark's voids for a model as it hangs: up to `count` sub-millimetre bubbles, the same
 *  for the same seed and model, each inside the model just behind the flat side and at least 0.6 mm
 *  of material from every surface. A model too thin for them gets fewer. */
export function buriedVoids(s: Soup, seed: string, box: Placed['box'], count = 7): { at: Vec3; d: number }[] {
  const rnd = prng(seed);
  const out: { at: Vec3; d: number }[] = [];
  for (let i = 0; i < 12 * count && out.length < count; i++) {
    const d = 0.5 + rnd() * 0.2;
    const at: Vec3 = [box.u0 + rnd() * (box.u1 - box.u0), -(0.95 + rnd() * 1.6), box.v0 + rnd() * (box.v1 - box.v0)];
    if (inside(s, at) && clearOf(s, at, d / 2 + 0.6)) out.push({ at, d });
  }
  return out;
}

/** The face of the model nearest a point on it: its outward direction. */
export function faceAt(s: Soup, p: Vec3): Vec3 | null {
  let best = Infinity, normal: Vec3 | null = null;
  for (let t = 0; t < s.idx.length / 3; t++) {
    const b = t * 6;
    const gap = Math.max(s.boxes[b]! - p[0], p[0] - s.boxes[b + 3]!, s.boxes[b + 1]! - p[1], p[1] - s.boxes[b + 4]!, s.boxes[b + 2]! - p[2], p[2] - s.boxes[b + 5]!, 0);
    if (gap * gap >= best) continue;
    const d2 = distance2(p, corner(s.pos, s.idx, t, 0, s.stride), corner(s.pos, s.idx, t, 1, s.stride), corner(s.pos, s.idx, t, 2, s.stride));
    if (d2 >= best) continue;
    const n = areaVector(s.pos, s.idx, t, s.stride);
    if (Math.hypot(n[0], n[1], n[2]) < 1e-12) continue;
    best = d2;
    normal = unit(n);
  }
  return normal;
}
