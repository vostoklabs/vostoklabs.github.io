// Seam-constrained B-spline pulling: closes edge gaps between free-form sheets and rigid
// analytic/swept neighbours without shattering smooth faces into triangles.
//
// After `buildBrep` constructs the shared 3D edge curves (`BEdge.curve`), any height-field
// B-spline face (`s.graph`) that stands off its incident 3D edges by more than `tol` has its
// height net re-solved with strong boundary weight on dense samples of those shared 3D edge
// curves, pulling the sheet's rim onto the exact B-Rep wires while preserving interior smoothness.

import { type V3, dot, sub } from './linalg';
import { basisAt } from './bspline';
import { type BSplineFace, bsplineDistance } from './freeform';
import { type Mesh, triCentroid, triVerts, vtx } from './mesh';
import { type Region, steinerChordVerts } from './segment';
import { facetAllowance } from './sheetcheck';
import { spanOf } from './meet';
import { statedTolerance } from './check';
import { type Brep } from './topology';

const EDGE_WEIGHT = 24;
const MAX_INTERIOR_DRIFT = 0.025;

function chol(A: Float64Array, n: number): boolean {
  for (let j = 0; j < n; j++) {
    let s = A[j * n + j];
    for (let k = 0; k < j; k++) s -= A[j * n + k] ** 2;
    if (!(s > 1e-300)) return false;
    const d = Math.sqrt(s);
    A[j * n + j] = d;
    for (let i = j + 1; i < n; i++) {
      let v = A[i * n + j];
      for (let k = 0; k < j; k++) v -= A[i * n + k] * A[j * n + k];
      A[i * n + j] = v / d;
    }
  }
  return true;
}

function cholBack(L: Float64Array, n: number, b: Float64Array): Float64Array {
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let v = b[i];
    for (let k = 0; k < i; k++) v -= L[i * n + k] * y[k];
    y[i] = v / L[i * n + i];
  }
  for (let i = n - 1; i >= 0; i--) {
    let v = y[i];
    for (let k = i + 1; k < n; k++) v -= L[k * n + i] * y[k];
    y[i] = v / L[i * n + i];
  }
  return y;
}

const greville = (U: number[], n: number) =>
  Array.from({ length: n }, (_, i) => (U[i + 1] + U[i + 2] + U[i + 3]) / 3);

export function pullBsplineSeams(m: Mesh, regions: Region[], brep: Brep, tol: number): { brep: Brep; pulled: number } {
  const trisByFace = brep.facets?.tris;
  if (!trisByFace) return { brep, pulled: 0 };

  // Group incident B-Rep edges per face.
  const edgesOf: number[][] = brep.faces.map(() => []);
  brep.edges.forEach((e, ei) => {
    edgesOf[e.faces[0]].push(ei);
    if (e.faces[1] !== e.faces[0]) edgesOf[e.faces[1]].push(ei);
  });

  let pulledCount = 0;
  for (let fi = 0; fi < brep.faces.length; fi++) {
    const surf = brep.faces[fi].surf;
    if (surf.kind !== 'bspline' || !surf.graph || surf.pipe) continue;
    const inc = edgesOf[fi];
    if (!inc.length) continue;

    // Sample all incident 3D edge curves densely.
    const edgeSamples: V3[] = [];
    let oldWorstGap = 0;
    for (const ei of inc) {
      const e = brep.edges[ei];
      const sp = spanOf(e.curve, brep.vertices[e.v0], brep.vertices[e.v1], e.v0 === e.v1);
      const steps = Math.min(64, Math.max(10, Math.ceil(sp.length / 0.3)));
      for (let k = 0; k <= steps; k++) {
        const t = sp.t0 + ((sp.t1 - sp.t0) * k) / steps;
        const p = sp.at(t);
        edgeSamples.push(p);
        const d = Math.abs(bsplineDistance(surf, p));
        if (d > oldWorstGap) oldWorstGap = d;
      }
    }
    if (oldWorstGap <= tol) continue;

    const g = surf.graph;
    const nu = surf.ctrl.length;
    const nv = surf.ctrl[0]?.length ?? 0;
    if (nu < 4 || nv < 4 || nu * nv > 900) continue;
    const N = nu * nv;
    const wx = g.hi[0] - g.lo[0], wy = g.hi[1] - g.lo[1];
    if (!(wx > 0 && wy > 0)) continue;

    const toUVZ = (p: V3): [number, number, number] | null => {
      const d = sub(p, g.c);
      const u = (dot(d, g.e1) - g.lo[0]) / wx;
      const v = (dot(d, g.e2) - g.lo[1]) / wy;
      if (u < -0.02 || u > 1.02 || v < -0.02 || v > 1.02) return null;
      return [Math.max(0, Math.min(1, u)), Math.max(0, Math.min(1, v)), dot(d, g.n)];
    };

    const edgeUVZ: [number, number, number][] = [];
    let outOfDomain = false;
    for (const p of edgeSamples) {
      const q = toUVZ(p);
      if (!q) { outOfDomain = true; break; }
      edgeUVZ.push(q);
    }
    if (outOfDomain || !edgeUVZ.length) continue;

    const faceTris = trisByFace[fi] ?? [];
    const allVs = [...new Set(faceTris.flatMap((t) => triVerts(m, t)))];
    const steiner = steinerChordVerts(m, faceTris, 2e-4);
    const vs = steiner.size && allVs.length - steiner.size >= 4 ? allVs.filter((v) => !steiner.has(v)) : allVs;
    const vertPts = vs.map((v) => vtx(m.pos, v));
    const vertUVZ: [number, number, number][] = [];
    for (const p of vertPts) {
      const q = toUVZ(p);
      if (q) vertUVZ.push(q);
    }
    if (vertUVZ.length < 4) continue;

    const A = new Float64Array(N * N);
    const b = new Float64Array(N);
    const U = surf.knotsU, V = surf.knotsV;
    const addData = (u: number, v: number, zv: number, weight: number) => {
      const bu = basisAt(nu, 3, U, u);
      const bv = basisAt(nv, 3, V, v);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const I = (bu.first + i) * nv + bv.first + j;
        const w = weight * bu.w[i] * bv.w[j];
        b[I] += w * zv;
        for (let i2 = 0; i2 < 4; i2++) for (let j2 = 0; j2 < 4; j2++) {
          A[I * N + (bu.first + i2) * nv + bv.first + j2] += w * bu.w[i2] * bv.w[j2];
        }
      }
    };

    for (const [u, v, z] of vertUVZ) addData(u, v, z, 1);
    // Anchor facet centroids & edge midpoints lightly (as `heightSheet` does) so tall ruled/wall
    // sheets with vertices only at top and bottom cannot hourglass inward at mid-height.
    const softPts: V3[] = [];
    for (const t of faceTris) {
      const [a, b2, c2] = triVerts(m, t).map((vi) => vtx(m.pos, vi));
      softPts.push(triCentroid(m, t));
      softPts.push([(a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2, (a[2] + b2[2]) / 2]);
      softPts.push([(b2[0] + c2[0]) / 2, (b2[1] + c2[1]) / 2, (b2[2] + c2[2]) / 2]);
      softPts.push([(c2[0] + a[0]) / 2, (c2[1] + a[1]) / 2, (c2[2] + a[2]) / 2]);
    }
    for (const sp of softPts) {
      const q = toUVZ(sp);
      if (q) addData(q[0], q[1], q[2], 0.15);
    }
    for (const [u, v, z] of edgeUVZ) addData(u, v, z, EDGE_WEIGHT);

    const lam = 2e-4 * (vertUVZ.length + EDGE_WEIGHT * edgeUVZ.length) / N;
    const w2 = [1, -2, 1];
    const bend = (ids: number[]) => {
      for (let a = 0; a < 3; a++) for (let c2 = 0; c2 < 3; c2++) A[ids[a] * N + ids[c2]] += lam * w2[a] * w2[c2];
    };
    for (let i = 0; i < nu; i++) for (let j = 0; j + 2 < nv; j++) bend([i * nv + j, i * nv + j + 1, i * nv + j + 2]);
    for (let j = 0; j < nv; j++) for (let i = 0; i + 2 < nu; i++) bend([i * nv + j, (i + 1) * nv + j, (i + 2) * nv + j]);

    if (!chol(A, N)) continue;
    const z = cholBack(A, N, b);

    const gu = greville(U, nu), gv = greville(V, nv);
    const ctrl = gu.map((u, i) => gv.map((v, j) => {
      const x = g.lo[0] + u * wx, y = g.lo[1] + v * wy, h = z[i * nv + j];
      return [
        g.c[0] + g.e1[0] * x + g.e2[0] * y + g.n[0] * h,
        g.c[1] + g.e1[1] * x + g.e2[1] * y + g.n[1] * h,
        g.c[2] + g.e1[2] * x + g.e2[2] * y + g.n[2] * h,
      ];
    }));
    const candidate: BSplineFace = { ...surf, ctrl };

    let newWorstGap = 0;
    for (const p of edgeSamples) {
      const d = Math.abs(bsplineDistance(candidate, p));
      if (d > newWorstGap) newWorstGap = d;
    }
    if (!(newWorstGap < 0.85 * oldWorstGap)) continue;

    let newVertErr = 0;
    const maxVertAllow = Math.max(MAX_INTERIOR_DRIFT, 1.35 * (regions[fi]?.err ?? 0));
    let driftTooHigh = false;
    for (const p of vertPts) {
      const d = Math.abs(bsplineDistance(candidate, p));
      if (d > maxVertAllow) { driftTooHigh = true; break; }
      if (d > newVertErr) newVertErr = d;
    }
    if (driftTooHigh) continue;

    // Verify interior facet centroids & midpoints do not bulge/hourglass past facet allowance.
    const allowed = facetAllowance(m, faceTris);
    let swells = false;
    for (let ti = 0; ti < faceTris.length; ti++) {
      const c = triCentroid(m, faceTris[ti]);
      if (Math.abs(bsplineDistance(candidate, c)) > allowed[ti]) { swells = true; break; }
    }
    if (swells) continue;

    brep.faces[fi].surf = candidate;
    if (regions[fi] && regions[fi].surf === surf) {
      regions[fi].surf = candidate;
      regions[fi].err = newVertErr;
    }
    pulledCount++;
  }

  if (pulledCount > 0) {
    // Shallow-clone `brep` so `measure(brep)`'s WeakMap re-evaluates edge gaps against the pulled surfaces.
    const next: Brep = { ...brep, faces: [...brep.faces] };
    next.tolerance = statedTolerance(next, tol);
    return { brep: next, pulled: pulledCount };
  }
  return { brep, pulled: 0 };
}
