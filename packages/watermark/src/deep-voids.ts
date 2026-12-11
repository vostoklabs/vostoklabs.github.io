/*
  Deep voids: the void watermark (invariant #2) placed where a model is thickest.

  A void near a face shows on the print: the slicer prints round it and the face over it bumps.
  Here a void goes only where it has `shell` mm of plastic on every side, and as deep in the
  plastic as it can go, so no face of the print changes. Where that is depends on the model, so
  it is measured, by a grid whose every inside point gets its distance to the outside (a distance
  transform). A coarse grid over the whole model finds where it is thickest; a fine one in a small
  cube round each of those places, and round points the seed picks on the surface, finds the
  spots. The deepest spots of all the cubes, far enough apart and each checked exactly against
  every triangle, take the voids: a latch block or a corner before the middle of a flat floor.
  Both grids have a fixed number of points, so a big model costs no more than a small one.

  The same mesh and seed give the same voids. Pure: no WASM; the caller subtracts the spheres.
*/

import { prng } from './index';
import type { TriangleMesh } from './triangle-mark';

export interface DeepVoid {
  x: number;
  y: number;
  z: number;
  /** Sphere diameter, mm. */
  d: number;
  /** Distance from the centre to the nearest face, mm. */
  clearance: number;
}

export interface DeepVoidSpec {
  /** Voids to place. Fewer come back when the model has fewer deep spots far enough apart. */
  count: number;
  /** Sphere diameter, mm. */
  d: number;
  /** Least plastic between a void and any face of the model, mm. */
  shell: number;
  /** Least distance between two voids' centres, mm. */
  minGap: number;
  /** Voids placed already (another seed's): the new ones keep `minGap` from them too. */
  avoid?: readonly DeepVoid[];
}

/** Side of the cube searched finely, mm. */
const WINDOW = 12;
/** Grid step inside it, mm. */
const STEP = 0.25;
/** Most points of the coarse grid over the whole model. */
const COARSE_POINTS = 3e5;
/** Cubes round the thickest places the coarse grid finds. */
const DEEP_WINDOWS = 16;
/** Cubes round points the seed picks on the surface, for a model too thin for the coarse grid. */
const SURFACE_WINDOWS = 24;
/** Most spots one cube offers, `minGap` apart. */
const PER_WINDOW = 4;
/** Most spots checked exactly against every triangle. */
const CHECKS = 120;

/**
 * Voids for `seed` in the thickest plastic of a closed mesh: none for an empty seed (that tier
 * is off), fewer than `count` when the model has no more spots with `d / 2 + shell` of plastic
 * all round, `minGap` apart.
 */
export function deepVoids(mesh: TriangleMesh, seed: string, spec: DeepVoidSpec): DeepVoid[] {
  const P = mesh.vertProperties;
  const T = mesh.triVerts;
  const nTri = T.length / 3;
  if (!seed || !nTri) return [];
  const need = spec.d / 2 + spec.shell;

  // Surface points are picked by area, so every square millimetre is as likely as any other.
  const cum = new Float64Array(nTri);
  let total = 0;
  for (let t = 0; t < nTri; t++) {
    const a = T[3 * t]! * 3, b = T[3 * t + 1]! * 3, c = T[3 * t + 2]! * 3;
    const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
    const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
    total += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    cum[t] = total;
  }

  const apart = (p: readonly number[], q: readonly number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!) >= spec.minGap;

  // Where to look finely: the thickest places first (equally thick ones in an order the seed
  // draws), half a cube apart, then points on the surface.
  const rng = prng(seed);
  const centres: [number, number, number][] = [];
  const coarse = depths(mesh, coarseGrid(P)).map((s) => ({ ...s, key: rng() }));
  coarse.sort((a, b) => b.depth - a.depth || a.key - b.key);
  for (const { p } of coarse) {
    if (centres.length === DEEP_WINDOWS) break;
    if (centres.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) >= WINDOW / 2)) centres.push(p);
  }
  for (let w = 0; w < SURFACE_WINDOWS; w++) centres.push(surfacePoint(P, T, cum, total, rng));

  // Every cube's deepest spots, then all of them deepest first (a tie keeps the order above).
  const spots: Spot[] = [];
  for (const centre of centres) {
    const own: Spot[] = [];
    const fine = depths(mesh, cubeGrid(centre)).filter((s) => s.depth >= need);
    fine.sort((a, b) => b.depth - a.depth);
    for (const s of fine) {
      if (own.length === PER_WINDOW) break;
      if (own.every((o) => apart(o.p, s.p))) own.push(s);
    }
    spots.push(...own);
  }
  spots.sort((a, b) => b.depth - a.depth);

  const placed: DeepVoid[] = [];
  const taken = (spec.avoid ?? []).map((v) => [v.x, v.y, v.z]);
  let checks = 0;
  for (const { p } of spots) {
    if (placed.length === spec.count || checks === CHECKS) break;
    if (!taken.every((q) => apart(p, q))) continue;
    checks++;
    const clearance = distanceToSurface(mesh, p, need);
    if (clearance < need) continue;
    placed.push({ x: p[0], y: p[1], z: p[2], d: spec.d, clearance });
    taken.push(p);
  }
  return placed;
}

interface Spot {
  p: [number, number, number];
  /** Distance to the outside, measured on the grid. */
  depth: number;
}

/** A point on the surface, drawn by area. */
function surfacePoint(P: Float32Array, T: Uint32Array, cum: Float64Array, total: number, rng: () => number): [number, number, number] {
  const r = rng() * total;
  let lo = 0, hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid]! < r) lo = mid + 1;
    else hi = mid;
  }
  const a = T[3 * lo]! * 3, b = T[3 * lo + 1]! * 3, c = T[3 * lo + 2]! * 3;
  const s = Math.sqrt(rng()), u = rng();
  const wa = 1 - s, wb = s * (1 - u), wc = s * u;
  return [0, 1, 2].map((i) => wa * P[a + i]! + wb * P[b + i]! + wc * P[c + i]!) as [number, number, number];
}

/** A grid over a box: its first point, its points along each axis, its step. */
interface Grid {
  o: [number, number, number];
  n: [number, number, number];
  s: number;
}

// A tiny shift keeps a grid's lines off the model's edges and vertices.
const JITTER = [1.2345e-3, 2.0986e-3, 2.8394e-3];

/** The fine grid: a cube of side WINDOW round `centre`. */
function cubeGrid(centre: readonly number[]): Grid {
  const n = Math.round(WINDOW / STEP) + 1;
  const o = [0, 1, 2].map((a) => centre[a]! - WINDOW / 2 + STEP * JITTER[a]!) as Grid['o'];
  return { o, n: [n, n, n], s: STEP };
}

/** The coarse grid: the whole model and a step of margin round it, at most COARSE_POINTS points. */
function coarseGrid(P: Float32Array): Grid {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a]!, P[i + a]!);
      hi[a] = Math.max(hi[a]!, P[i + a]!);
    }
  }
  const size = [0, 1, 2].map((a) => hi[a]! - lo[a]!);
  const s = Math.max(STEP, Math.cbrt((size[0]! * size[1]! * size[2]!) / COARSE_POINTS));
  const o = [0, 1, 2].map((a) => lo[a]! - s + s * JITTER[a]!) as Grid['o'];
  const n = size.map((l) => Math.ceil(l / s) + 3) as Grid['n'];
  return { o, n, s };
}

/**
 * Every grid point inside the model, in grid order, with its depth: its distance to the nearest
 * outside point of the grid, less half a step, and never more than its distance to the grid's own
 * faces (what lies past them is not looked at).
 */
function depths(mesh: TriangleMesh, { o, n, s }: Grid): Spot[] {
  const P = mesh.vertProperties;
  const T = mesh.triVerts;
  const [nx, ny, nz] = n;
  const [ox, oy, oz] = o;
  const index = (i: number, j: number, k: number) => (k * ny + j) * nx + i;

  // The triangles over the grid's footprint, in buckets of B × B columns.
  const B = 8;
  const bx = Math.ceil(nx / B), by = Math.ceil(ny / B);
  const buckets: number[][] = Array.from({ length: bx * by }, () => []);
  for (let t = 0; t < T.length / 3; t++) {
    const a = T[3 * t]! * 3, b = T[3 * t + 1]! * 3, c = T[3 * t + 2]! * 3;
    const i0 = Math.floor((Math.min(P[a]!, P[b]!, P[c]!) - ox) / s), i1 = Math.ceil((Math.max(P[a]!, P[b]!, P[c]!) - ox) / s);
    const j0 = Math.floor((Math.min(P[a + 1]!, P[b + 1]!, P[c + 1]!) - oy) / s), j1 = Math.ceil((Math.max(P[a + 1]!, P[b + 1]!, P[c + 1]!) - oy) / s);
    if (i1 < 0 || j1 < 0 || i0 > nx - 1 || j0 > ny - 1) continue;
    for (let bj = Math.max(0, Math.floor(j0 / B)); bj <= Math.min(by - 1, Math.floor(j1 / B)); bj++) {
      for (let bi = Math.max(0, Math.floor(i0 / B)); bi <= Math.min(bx - 1, Math.floor(i1 / B)); bi++) buckets[bj * bx + bi]!.push(t);
    }
  }

  // Inside: a vertical line crosses a closed surface an even number of times, and the stretches
  // between the 1st and 2nd crossing, the 3rd and 4th, ... are inside.
  const inside = new Uint8Array(nx * ny * nz);
  const zs: number[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const px = ox + i * s, py = oy + j * s;
      zs.length = 0;
      for (const t of buckets[Math.floor(j / B) * bx + Math.floor(i / B)]!) {
        const a = T[3 * t]! * 3, b = T[3 * t + 1]! * 3, c = T[3 * t + 2]! * 3;
        const ax = P[a]!, ay = P[a + 1]!, bxx = P[b]!, byy = P[b + 1]!, cx = P[c]!, cy = P[c + 1]!;
        const d = (byy - cy) * (ax - cx) + (cx - bxx) * (ay - cy);
        if (Math.abs(d) < 1e-12) continue; // stands on edge seen from above
        const l1 = ((byy - cy) * (px - cx) + (cx - bxx) * (py - cy)) / d;
        const l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        zs.push(l1 * P[a + 2]! + l2 * P[b + 2]! + l3 * P[c + 2]!);
      }
      if (!zs.length || zs.length % 2) continue; // nothing here, or not closed: count it outside
      zs.sort((p, q) => p - q);
      for (let m = 0; m < zs.length; m += 2) {
        const k0 = Math.max(0, Math.ceil((zs[m]! - oz) / s)), k1 = Math.min(nz - 1, Math.floor((zs[m + 1]! - oz) / s));
        for (let k = k0; k <= k1; k++) inside[index(i, j, k)] = 1;
      }
    }
  }

  // Squared distance, in steps, from each inside point to the nearest outside one, one axis at a
  // time (the exact transform).
  const dist = new Float32Array(nx * ny * nz);
  for (let q = 0; q < dist.length; q++) dist[q] = inside[q] ? 1e20 : 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) edt1d(dist, index(0, j, k), 1, nx);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) edt1d(dist, index(i, 0, k), nx, ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) edt1d(dist, index(i, j, 0), nx * ny, nz);

  const out: Spot[] = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = index(i, j, k);
    if (!inside[q]) continue;
    const border = Math.min(i, j, k, nx - 1 - i, ny - 1 - j, nz - 1 - k) * s;
    out.push({ depth: Math.min(Math.sqrt(dist[q]!) * s - s / 2, border), p: [ox + i * s, oy + j * s, oz + k * s] });
  }
  return out;
}

// One line of the squared Euclidean distance transform, in place (Felzenszwalb and
// Huttenlocher's lower envelope of parabolas).
const f: number[] = [];
const v: number[] = [];
const zb: number[] = [];
function edt1d(a: Float32Array, start: number, stride: number, len: number) {
  for (let u = 0; u < len; u++) f[u] = a[start + u * stride]!;
  let k = 0;
  v[0] = 0;
  zb[0] = -Infinity;
  zb[1] = Infinity;
  for (let q = 1; q < len; q++) {
    let sct = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    while (sct <= zb[k]!) {
      k--;
      sct = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    }
    k++;
    v[k] = q;
    zb[k] = sct;
    zb[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < len; q++) {
    while (zb[k + 1]! < q) k++;
    a[start + q * stride] = (q - v[k]!) * (q - v[k]!) + f[v[k]!]!;
  }
}

/** Distance from p to the nearest triangle, stopping as soon as it is known to be under `cap`. */
function distanceToSurface(mesh: TriangleMesh, p: readonly number[], cap: number): number {
  const P = mesh.vertProperties;
  const T = mesh.triVerts;
  let best = Infinity;
  for (let t = 0; t < T.length; t += 3) {
    const d = pointTriangle(p, P, T[t]! * 3, T[t + 1]! * 3, T[t + 2]! * 3);
    if (d < best) {
      best = d;
      if (best < cap) return best;
    }
  }
  return best;
}

/** Distance from p to a triangle: the closest point by region (Ericson, Real-Time Collision Detection 5.1.5). */
function pointTriangle(p: readonly number[], P: Float32Array, ia: number, ib: number, ic: number): number {
  const ax = P[ia]!, ay = P[ia + 1]!, az = P[ia + 2]!;
  const abx = P[ib]! - ax, aby = P[ib + 1]! - ay, abz = P[ib + 2]! - az;
  const acx = P[ic]! - ax, acy = P[ic + 1]! - ay, acz = P[ic + 2]! - az;
  const apx = p[0]! - ax, apy = p[1]! - ay, apz = p[2]! - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return Math.hypot(apx, apy, apz);
  const bpx = p[0]! - P[ib]!, bpy = p[1]! - P[ib + 1]!, bpz = p[2]! - P[ib + 2]!;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return Math.hypot(bpx, bpy, bpz);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const w = d1 / (d1 - d3);
    return Math.hypot(apx - w * abx, apy - w * aby, apz - w * abz);
  }
  const cpx = p[0]! - P[ic]!, cpy = p[1]! - P[ic + 1]!, cpz = p[2]! - P[ic + 2]!;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return Math.hypot(cpx, cpy, cpz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return Math.hypot(apx - w * acx, apy - w * acy, apz - w * acz);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const qx = P[ib]! + w * (P[ic]! - P[ib]!), qy = P[ib + 1]! + w * (P[ic + 1]! - P[ib + 1]!), qz = P[ib + 2]! + w * (P[ic + 2]! - P[ib + 2]!);
    return Math.hypot(p[0]! - qx, p[1]! - qy, p[2]! - qz);
  }
  const denom = 1 / (va + vb + vc);
  const vv = vb * denom, ww = vc * denom;
  return Math.hypot(apx - abx * vv - acx * ww, apy - aby * vv - acy * ww, apz - abz * vv - acz * ww);
}
