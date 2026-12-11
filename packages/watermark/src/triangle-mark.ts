/*
  The triangle watermark: the covert provenance mark (invariant #2) drawn in the triangles of a
  flat face instead of cut into the solid.

  A flat face can be split into triangles any number of ways without changing the shape at all.
  This takes the outermost face looking one way (by default the face on the bed) and splits a
  patch of it again, so the Vostok V stands out as a field of small cells among the face's few
  large triangles. The shape, its volume, its slices and its print are exactly what they were;
  the V shows only where the triangles themselves are drawn, in a wireframe or line view of the
  file. Unlike a void there is nothing in a section view to spot and delete.

  Each cell's diagonal is drawn from a seed, so the same seed gives the same mesh forever and a
  file can be matched to the build that made it. As in the void watermark, the logo's numbers,
  the order of the cells and the draws must never change: a different pattern needs a different
  seed, never different code.

  Pure: no WASM, no DOM. The caller passes Manifold's `triangulate` (ear clipping with holes),
  which splits the ring between the V and the face's own edges.
*/

import { prng } from './index';

export type Vec3 = readonly [number, number, number];
type V2 = [number, number];

/** Manifold's `triangulate`: polygons wound CCW (holes CW) in; index triples into the points,
 *  numbered across the polygons in order, out. */
export type Triangulate = (polygons: V2[][], epsilon?: number) => [number, number, number][];

export interface TriangleMesh {
  /** xyz triples, mm. */
  vertProperties: Float32Array;
  /** Triangle indices into `vertProperties`, wound outward. */
  triVerts: Uint32Array;
}

export interface TriangleMarkOptions {
  /** Manifold's `triangulate` (the WASM module's `triangulate`). */
  triangulate: Triangulate;
  /** Draws every cell's diagonal. The same seed gives the same mesh forever. */
  seed: string;
  /** The outward normal of the face to mark: the outermost face looking this way. Default
   *  `[0, 0, -1]`, the face on the bed. */
  normal?: Vec3;
  /** Where the V's middle goes, projected onto the face. Default: the middle of the face's
   *  bounds. */
  center?: Vec3;
  /** Width of the V, mm. Default 16. */
  width?: number;
  /** Narrowest V tried when the face has no flat room for `width`, mm. Default half of it. */
  minWidth?: number;
  /** Edge of one cell of the V, mm. Default 0.4. */
  cell?: number;
}

export interface TriangleMarkResult extends TriangleMesh {
  /** Width of the V as placed, mm: smaller than asked when the face had no room. */
  width: number;
  /** Triangles in the V's grids of cells: the last `cells` triangles of `triVerts`. */
  cells: number;
}

// The Vostok V in its SVG's units (y down), the same shapes as the credit logo: the solid arm and
// the four bars of the hatched arm. The solid arm's left edge has a kink 0.5 % of the width deep;
// it is drawn straight here, well under one cell.
const LOGO_W = 568.55431;
const LOGO_H = 524.21602;
const V_PIECES: readonly (readonly V2[])[] = [
  [[385.471, 8.276], [556.514, 8.276], [361.64, 515.941], [195.65, 515.941]],
  [[255.292, 225.733], [172.297, 455.106], [148.945, 394.271], [231.94, 164.898]],
  [[208.588, 104.064], [125.593, 333.437], [102.241, 272.602], [185.236, 43.229]],
  [[152.519, 8.276], [78.889, 211.768], [55.537, 150.933], [107.155, 8.276]],
  [[61.79, 8.276], [32.184, 90.099], [8.832, 29.264], [16.426, 8.276]],
];

/** How far a vertex may sit off the face and still be on it, mm. */
const PLANE_EPS = 1e-3;

/**
 * Draw the Vostok V into a flat face of a closed mesh, as triangles only. Returns the new mesh,
 * or null when the face has no flat room for even `minWidth` (the caller then marks the file
 * another way). The input is never changed. The output is the same closed shape: every edge of
 * the face's outline is kept, and every new triangle lies in the face and faces the same way.
 */
export function triangleMark(mesh: TriangleMesh, opts: TriangleMarkOptions): TriangleMarkResult | null {
  const n = unit(opts.normal ?? [0, 0, -1]);
  const [U, V] = basis(n);
  const P = mesh.vertProperties;
  const T = mesh.triVerts;
  const nv = P.length / 3;

  // 1. The face: triangles whose corners all sit on the outermost plane looking along n, and
  //    which face the same way. Points are read in the face's own (u, v), with u × v = n, so the
  //    V reads the right way round from outside.
  let d = -Infinity;
  for (let i = 0; i < nv; i++) d = Math.max(d, dot3(P, i, n));
  const uv = new Float64Array(nv * 2);
  const onPlane = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) {
    uv[2 * i] = dot3(P, i, U);
    uv[2 * i + 1] = dot3(P, i, V);
    onPlane[i] = Math.abs(dot3(P, i, n) - d) < PLANE_EPS ? 1 : 0;
  }
  // Points of the face that share a position are one point (a mesh may carry a seam).
  const canon = new Uint32Array(nv);
  const seen = new Map<string, number>();
  for (let i = 0; i < nv; i++) {
    canon[i] = i;
    if (!onPlane[i]) continue;
    const key = `${Math.round(uv[2 * i]! * 1e4)},${Math.round(uv[2 * i + 1]! * 1e4)}`;
    const first = seen.get(key);
    if (first === undefined) seen.set(key, i);
    else canon[i] = first;
  }
  const face: number[] = [];
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (let t = 0; t < T.length / 3; t++) {
    const a = T[3 * t]!, b = T[3 * t + 1]!, c = T[3 * t + 2]!;
    if (!onPlane[a] || !onPlane[b] || !onPlane[c]) continue;
    if (area2(uv, a, b, c) <= 1e-9) continue; // faces the other way, or no area
    face.push(t);
    for (const i of [a, b, c]) {
      uMin = Math.min(uMin, uv[2 * i]!); uMax = Math.max(uMax, uv[2 * i]!);
      vMin = Math.min(vMin, uv[2 * i + 1]!); vMax = Math.max(vMax, uv[2 * i + 1]!);
    }
  }
  if (!face.length) return null;
  const cu = opts.center ? opts.center[0] * U[0] + opts.center[1] * U[1] + opts.center[2] * U[2] : (uMin + uMax) / 2;
  const cv = opts.center ? opts.center[0] * V[0] + opts.center[1] * V[1] + opts.center[2] * V[2] : (vMin + vMax) / 2;

  // 2. The largest V the face has flat room for, from `width` down to `minWidth`.
  const want = opts.width ?? 16;
  const least = opts.minWidth ?? want / 2;
  for (let w = want; w >= least - 1e-9; w *= 0.85) {
    const placed = place(mesh, opts, { n, U, V, d, uv, canon, face, cu, cv, width: w });
    if (placed) return placed;
  }
  return null;
}

interface Frame {
  n: Vec3;
  U: Vec3;
  V: Vec3;
  d: number;
  uv: Float64Array;
  canon: Uint32Array;
  face: number[];
  cu: number;
  cv: number;
  width: number;
}

function place(mesh: TriangleMesh, opts: TriangleMarkOptions, f: Frame): TriangleMarkResult | null {
  const { uv, canon, face, cu, cv, width } = f;
  const T = mesh.triVerts;
  const s = width / LOGO_W;
  const margin = Math.max(1.2, width * 0.1);
  const hx = (LOGO_W * s) / 2 + margin;
  const hy = (LOGO_H * s) / 2 + margin;
  // The patch: every face triangle that reaches into the V's box, the V and a margin of flat face
  // round it. The face must cover all of the box.
  const box = { u0: cu - hx, u1: cu + hx, v0: cv - hy, v1: cv + hy };
  const patch: number[] = [];
  let covered = 0;
  for (const t of face) {
    const a = T[3 * t]!, b = T[3 * t + 1]!, c = T[3 * t + 2]!;
    const overlap = clippedArea(uv, [a, b, c], box);
    if (overlap > 1e-9) {
      patch.push(t);
      covered += overlap;
    }
  }
  const boxArea = (box.u1 - box.u0) * (box.v1 - box.v0);
  if (Math.abs(covered - boxArea) > boxArea * 1e-5 + 1e-4) return null;

  // 3. The patch's outline, by the face's own points: an edge of a patch triangle whose twin is
  //    not in the patch. Outer outlines come out CCW, holes CW, as triangulate takes them.
  const half = new Set<string>();
  for (const t of patch) for (let k = 0; k < 3; k++) half.add(`${canon[T[3 * t + k]!]},${canon[T[3 * t + ((k + 1) % 3)]!]}`);
  const next = new Map<number, number>();
  for (const t of patch) {
    for (let k = 0; k < 3; k++) {
      const a = canon[T[3 * t + k]!]!, b = canon[T[3 * t + ((k + 1) % 3)]!]!;
      if (half.has(`${b},${a}`)) continue;
      if (next.has(a)) return null; // two outlines touch at a point: leave this face alone
      next.set(a, b);
    }
  }
  const loops: number[][] = [];
  const done = new Set<number>();
  for (const start of next.keys()) {
    if (done.has(start)) continue;
    const loop: number[] = [];
    let at = start;
    while (!done.has(at)) {
      done.add(at);
      loop.push(at);
      const to = next.get(at);
      if (to === undefined) return null;
      at = to;
    }
    if (at !== start) return null;
    loops.push(loop);
  }

  // 4. New points, the V's: kept in (u, v), given their 3D place at the end.
  const added: V2[] = [];
  const base = mesh.vertProperties.length / 3;
  const addPoint = (p: V2) => base + added.push(p) - 1;

  // Each piece of the V: its outline by its four corners, so the face round it stays a few large
  // triangles and the V's edge stays a straight line; inside, one cell in, a grid of cells, each
  // split along a seeded diagonal; between the two, a band the triangulator fills.
  const rng = prng(opts.seed);
  const cell = opts.cell ?? 0.4;
  const vTris: number[] = [];
  const outlines: number[][] = [];
  const bands: number[][][] = [];
  for (const piece of V_PIECES) {
    let q = piece.map(([x, y]): V2 => [cu + (x - LOGO_W / 2) * s, cv + (LOGO_H / 2 - y) * s]);
    if (polyArea(q) < 0) q = [q[0]!, q[3]!, q[2]!, q[1]!];
    const [q0, q1, q2, q3] = q as [V2, V2, V2, V2];
    const lu = Math.max(dist(q0, q1), dist(q3, q2));
    const lw = Math.max(dist(q1, q2), dist(q0, q3));
    const inset = Math.min(cell, 0.2 * Math.min(lu, lw));
    const a0 = inset / lu, b0 = inset / lw;
    const bilerp = (a: number, b: number): V2 => [
      (1 - a) * (1 - b) * q0[0] + a * (1 - b) * q1[0] + a * b * q2[0] + (1 - a) * b * q3[0],
      (1 - a) * (1 - b) * q0[1] + a * (1 - b) * q1[1] + a * b * q2[1] + (1 - a) * b * q3[1],
    ];
    const nu = Math.max(1, Math.ceil((lu - 2 * inset) / cell));
    const nw = Math.max(1, Math.ceil((lw - 2 * inset) / cell));
    const id: number[] = [];
    for (let j = 0; j <= nw; j++) {
      for (let i = 0; i <= nu; i++) {
        id.push(addPoint(bilerp(a0 + (1 - 2 * a0) * (i / nu), b0 + (1 - 2 * b0) * (j / nw))));
      }
    }
    const at = (i: number, j: number) => id[j * (nu + 1) + i]!;
    for (let j = 0; j < nw; j++) {
      for (let i = 0; i < nu; i++) {
        const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), e = at(i, j + 1);
        if (rng() < 0.5) vTris.push(a, b, c, a, c, e);
        else vTris.push(a, b, e, b, c, e);
      }
    }
    // The grid's rim, CCW: along j = 0, up i = nu, back along j = nw, down i = 0.
    const rim: number[] = [];
    for (let i = 0; i < nu; i++) rim.push(at(i, 0));
    for (let j = 0; j < nw; j++) rim.push(at(nu, j));
    for (let i = nu; i > 0; i--) rim.push(at(i, nw));
    for (let j = nw; j > 0; j--) rim.push(at(0, j));
    const outline = [q0, q1, q2, q3].map(addPoint);
    outlines.push(outline);
    bands.push([outline, rim.reverse()]);
  }

  const pointOf = (i: number): V2 => (i >= base ? added[i - base]! : [uv[2 * i]!, uv[2 * i + 1]!]);

  // 5. Split what is left: the patch less the V, and each band.
  const outer = fill(opts.triangulate, [...loops, ...outlines.map((r) => [...r].reverse())], pointOf);
  if (!outer) return null;
  const rims: number[] = [];
  for (const band of bands) {
    const t = fill(opts.triangulate, band, pointOf);
    if (!t) return null;
    rims.push(...t);
  }

  // 6. The new mesh: every triangle outside the patch as it was, then the patch's new ones.
  const drop = new Set(patch);
  const kept: number[] = [];
  for (let t = 0; t < T.length / 3; t++) if (!drop.has(t)) kept.push(T[3 * t]!, T[3 * t + 1]!, T[3 * t + 2]!);
  // The V's cells last, so a reader can find them by `cells`.
  const triVerts = Uint32Array.from([...kept, ...outer, ...rims, ...vTris]);
  const vertProperties = new Float32Array(mesh.vertProperties.length + added.length * 3);
  vertProperties.set(mesh.vertProperties);
  const { U, V, n, d } = f;
  added.forEach(([u, v], k) => {
    const o = mesh.vertProperties.length + 3 * k;
    vertProperties[o] = U[0] * u + V[0] * v + n[0] * d;
    vertProperties[o + 1] = U[1] * u + V[1] * v + n[1] * d;
    vertProperties[o + 2] = U[2] * u + V[2] * v + n[2] * d;
  });
  return { vertProperties, triVerts, width, cells: vTris.length / 3 };
}

/** Triangulate polygons given as point numbers; the triangles come back as point numbers, CCW.
 *  Null when the triangulation does not cover the polygons exactly. */
function fill(triangulate: Triangulate, rings: number[][], pointOf: (i: number) => V2): number[] | null {
  const flat = rings.flat();
  let tris: [number, number, number][];
  try {
    tris = triangulate(rings.map((r) => r.map(pointOf)));
  } catch {
    return null;
  }
  let want = 0;
  for (const r of rings) want += polyArea(r.map(pointOf));
  let got = 0;
  const out: number[] = [];
  for (const [a, b, c] of tris) {
    const ia = flat[a], ib = flat[b], ic = flat[c];
    if (ia === undefined || ib === undefined || ic === undefined) return null;
    const t = polyArea([pointOf(ia), pointOf(ib), pointOf(ic)]);
    if (t < -1e-9) return null;
    got += t;
    out.push(ia, ib, ic);
  }
  return Math.abs(got - want) <= Math.abs(want) * 1e-6 + 1e-6 ? out : null;
}

// --- small geometry --------------------------------------------------------------------------

function unit(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Two unit vectors in the face with u × v = n. */
function basis(n: Vec3): [Vec3, Vec3] {
  const helper: Vec3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = unit(cross(helper, n));
  return [u, cross(n, u)];
}

function dot3(P: Float32Array, i: number, v: Vec3): number {
  return P[3 * i]! * v[0] + P[3 * i + 1]! * v[1] + P[3 * i + 2]! * v[2];
}

/** Twice the signed area of a triangle of face points. */
function area2(uv: Float64Array, a: number, b: number, c: number): number {
  const ax = uv[2 * a]!, ay = uv[2 * a + 1]!;
  return (uv[2 * b]! - ax) * (uv[2 * c + 1]! - ay) - (uv[2 * c]! - ax) * (uv[2 * b + 1]! - ay);
}

/** Signed area, positive when CCW. */
function polyArea(p: readonly V2[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i]!, [x1, y1] = p[(i + 1) % p.length]!;
    a += x0 * y1 - x1 * y0;
  }
  return a / 2;
}

function dist(a: V2, b: V2): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function lerp2(a: V2, b: V2, t: number): V2 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Area of a CCW triangle of face points inside an axis-aligned box. */
function clippedArea(uv: Float64Array, tri: number[], box: { u0: number; u1: number; v0: number; v1: number }): number {
  let poly: V2[] = tri.map((i) => [uv[2 * i]!, uv[2 * i + 1]!]);
  const edges: [number, number, number][] = [
    [1, 0, box.u0], [-1, 0, -box.u1], [0, 1, box.v0], [0, -1, -box.v1],
  ];
  for (const [a, b, c] of edges) {
    const out: V2[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
      const dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
      if (dp >= 0) out.push(p);
      if (dp >= 0 !== dq >= 0) out.push(lerp2(p, q, dp / (dp - dq)));
    }
    poly = out;
    if (!poly.length) return 0;
  }
  return polyArea(poly);
}
