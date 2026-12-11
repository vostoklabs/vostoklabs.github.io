// Gauss-map linear extrusion recovery for smooth curved walls.
//
// Many mechanical brackets, clips, hooks and enclosures have curved 2D sketch profiles extruded
// linearly along an axis (`SURFACE_OF_LINEAR_EXTRUSION`). Unlike `profile.ts`, which only finds
// extrusions after `segment.ts` decomposes a wall into coaxial cylinders with ring-aligned edges,
// this pass inspects the Gauss map (unit triangle normals) of any smooth unlabelled wall directly:
// if all normals lie on one great circle (orthogonal to a single vector `a`), the entire wall is
// a true linear extrusion along `a` and is fitted with one clean cubic B-spline profile.

import { type V3, dot, eigSym3, madd, normalize, sub } from './linalg';
import { type Spline, basisAt } from './bspline';
import { type Mesh, triCentroid, triNormal, triVerts, vtx } from './mesh';
import { type Region, type SegmentOptions, steinerChordVerts } from './segment';
import { type Cylinder, type Plane, type Surface, distance, fitPlane, normalAt } from './surfaces';
import { extrusionAxes, sweptDistance, sweptNormal, type Extrusion } from './swept';
import { fitCircle } from './frames';
import { pieces } from './features';
import { facetAllowance } from './sheetcheck';

const SMOOTH_COS = Math.cos((28 * Math.PI) / 180);
/** Tighter angle threshold when joining already-proven `plane` facets so 22.5° `$fn = 8` slot tips stay distinct. */
const PLANE_SMOOTH_COS = Math.cos((19 * Math.PI) / 180);
/** Maximum 2D cross-section width (mm) of a CSG boolean chord-crossing micro-jag tooth. */
const MAX_JAG_WIDTH = 0.055;
/** Maximum allowed |n · a| (RMS and worst non-sliver) for true translational invariance. */
const MAX_AXIS_RMS = 0.008;
const MAX_AXIS_WORST = 0.038;
/** Minimum turn across the cross-section so flat planes stay `plane`, not `extrusion`. */
const MIN_CURVE_SPREAD = 0.008;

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

const uniformKnots = (n: number): number[] => {
  const U = [0, 0, 0, 0];
  for (let i = 1; i < n - 3; i++) U.push(i / (n - 3));
  U.push(1, 1, 1, 1);
  return U;
};

/** Fit one (or two half-loop) linear extrusion / cylinder / plane faces to a ruled wall patch. */
function fitExtrudedPatches(
  m: Mesh,
  tris: number[],
  opt: SegmentOptions,
  jagTris?: Set<number>,
  depth = 0,
): Region[] | null {
  const primaryTris = jagTris && jagTris.size ? tris.filter((t) => !jagTris.has(t)) : tris;
  if (primaryTris.length < 4) return null;
  let totalArea = 0;
  const N = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const t of primaryTris) {
    const w = m.area[t];
    if (!(w > 0)) continue;
    totalArea += w;
    const nx = m.normal[t * 3], ny = m.normal[t * 3 + 1], nz = m.normal[t * 3 + 2];
    N[0] += w * nx * nx; N[1] += w * nx * ny; N[2] += w * nx * nz;
    N[3] += w * ny * nx; N[4] += w * ny * ny; N[5] += w * ny * nz;
    N[6] += w * nz * nx; N[7] += w * nz * ny; N[8] += w * nz * nz;
  }
  if (!(totalArea > 0)) return null;
  const eig = eigSym3(N);
  // Smallest eigenvalue gives the candidate extrusion axis; middle eigenvalue measures cross-curve spread.
  if (eig.values[0] / totalArea > MAX_AXIS_RMS * MAX_AXIS_RMS * 2) return null;
  const a = normalize(eig.vectors[0]);

  const allPrimaryVs = [...new Set(primaryTris.flatMap((t) => triVerts(m, t)))];
  const steiner = steinerChordVerts(m, primaryTris, opt.eps);
  const vs = steiner.size && allPrimaryVs.length - steiner.size >= 6
    ? allPrimaryVs.filter((v) => !steiner.has(v))
    : allPrimaryVs;

  const jagVerts: V3[] = [];
  if (jagTris && jagTris.size) {
    const primarySet = new Set(allPrimaryVs);
    const seenJagV = new Set<number>();
    for (const t of jagTris) {
      for (const v of triVerts(m, t)) {
        if (!primarySet.has(v) && !seenJagV.has(v)) {
          seenJagV.add(v);
          jagVerts.push(vtx(m.pos, v));
        }
      }
    }
  }

  // If a micro-jag-bridged wall is actually flat, recover it as one exact Plane; if it is a gentle
  // 3–5 facet circular arc (small normal variance but curved sagitta > pTol), continue to Cylinder fit.
  if (eig.values[1] / totalArea < MIN_CURVE_SPREAD) {
    if (jagTris && jagTris.size && vs.length >= 4) {
      const pPts = vs.map((v) => vtx(m.pos, v));
      const pl: Plane = fitPlane(pPts);
      let pErr = 0;
      let pOk = true;
      const pTol = Math.max(opt.eps * 4, 1e-3);
      for (const p of pPts) {
        const d = Math.abs(distance(pl, p));
        if (d > pTol) { pOk = false; break; }
        if (d > pErr) pErr = d;
      }
      if (pOk) {
        for (const p of jagVerts) {
          if (Math.abs(distance(pl, p)) > MAX_JAG_WIDTH) { pOk = false; break; }
        }
      }
      if (pOk) return [{ tris, surf: pl, err: pErr }];
    }
    if (!jagTris || !jagTris.size || eig.values[1] / totalArea < 5e-5) return null;
  }
  const hasJags = !!(jagTris && jagTris.size);
  if (primaryTris.length < (hasJags ? 4 : 6) || vs.length < 6) return null;

  let weightedSq = 0;
  let worstDot = 0;
  const meanArea = totalArea / primaryTris.length;
  for (const t of primaryTris) {
    const w = m.area[t];
    if (w < 0.02 * meanArea) continue; // ignore degenerate boundary slivers in worst-angle check
    const d = Math.abs(dot(triNormal(m, t), a));
    weightedSq += w * d * d;
    if (d > worstDot) worstDot = d;
  }
  if (Math.sqrt(weightedSq / totalArea) > MAX_AXIS_RMS || worstDot > MAX_AXIS_WORST) return null;

  const pts = vs.map((v) => vtx(m.pos, v));
  const o: V3 = [0, 0, 0];
  for (const p of pts) { o[0] += p[0] / pts.length; o[1] += p[1] / pts.length; o[2] += p[2] / pts.length; }

  let zMin = Infinity, zMax = -Infinity;
  for (const p of pts) {
    const z = dot(sub(p, o), a);
    if (z < zMin) zMin = z;
    if (z > zMax) zMax = z;
  }
  if (zMax - zMin <= 4 * opt.eps) return null;

  const { e1, e2 } = extrusionAxes(a);
  const vToLocal = new Map<number, [number, number]>();
  const raw2d: [number, number][] = pts.map((p, idx) => {
    const rel = sub(p, o);
    const q: [number, number] = [dot(rel, e1), dot(rel, e2)];
    vToLocal.set(vs[idx], q);
    return q;
  });

  // Merge vertices at the same 2D cross-section station (top & bottom of an extrusion rule) and
  // build the 2D station adjacency graph from projected triangle edges.
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
  for (const [x, y] of raw2d) {
    if (x < xMin) xMin = x; if (x > xMax) xMax = x;
    if (y < yMin) yMin = y; if (y > yMax) yMax = y;
  }
  const span2d = Math.hypot(xMax - xMin, yMax - yMin);
  if (span2d <= 4 * opt.eps) return null;
  const mergeR = Math.max(opt.eps * 2, 1e-3 * span2d);
  const stations: { x: number; y: number; count: number }[] = [];
  const stationOf = new Map<number, number>();
  vs.forEach((v, idx) => {
    const [x, y] = raw2d[idx];
    let hit = -1;
    let bestD = mergeR;
    for (let s = 0; s < stations.length; s++) {
      const d = Math.hypot(stations[s].x - x, stations[s].y - y);
      if (d <= bestD) { bestD = d; hit = s; }
    }
    if (hit < 0) {
      hit = stations.length;
      stations.push({ x, y, count: 1 });
    } else {
      const st = stations[hit];
      st.x = (st.x * st.count + x) / (st.count + 1);
      st.y = (st.y * st.count + y) / (st.count + 1);
      st.count++;
    }
    stationOf.set(v, hit);
  });
  if ((steiner.size || (jagTris && jagTris.size)) && stations.length > 0) {
    const extraVs = new Set<number>(steiner);
    if (jagTris && jagTris.size) for (const t of jagTris) for (const v of triVerts(m, t)) extraVs.add(v);
    for (const v of extraVs) {
      if (stationOf.has(v)) continue;
      const rel = sub(vtx(m.pos, v), o);
      const x = dot(rel, e1), y = dot(rel, e2);
      let best = 0, bestD = Infinity;
      for (let s = 0; s < stations.length; s++) {
        const d = Math.hypot(stations[s].x - x, stations[s].y - y);
        if (d < bestD) { bestD = d; best = s; }
      }
      stationOf.set(v, best);
    }
  }
  if (stations.length < (hasJags ? 4 : 5)) return null;

  // Order stations along an open 1D chain using shortest-edge MST + diameter path walk.
  const mS = stations.length;
  const adjS: Set<number>[] = Array.from({ length: mS }, () => new Set());
  for (const t of tris) {
    const [v0, v1, v2] = triVerts(m, t);
    const s0 = stationOf.get(v0)!, s1 = stationOf.get(v1)!, s2 = stationOf.get(v2)!;
    if (s0 !== s1) { adjS[s0].add(s1); adjS[s1].add(s0); }
    if (s1 !== s2) { adjS[s1].add(s2); adjS[s2].add(s1); }
    if (s2 !== s0) { adjS[s2].add(s0); adjS[s0].add(s2); }
  }

  // BFS from 0 to find one endpoint of the 2D curve, then BFS from that endpoint to order stations.
  const farthestFrom = (start: number): { end: number; dist: Int32Array; parent: Int32Array } => {
    const dist = new Int32Array(mS).fill(-1);
    const parent = new Int32Array(mS).fill(-1);
    dist[start] = 0;
    const q = [start];
    let end = start;
    for (let i = 0; i < q.length; i++) {
      const u = q[i];
      if (dist[u] > dist[end]) end = u;
      for (const w of adjS[u]) {
        if (dist[w] < 0) { dist[w] = dist[u] + 1; parent[w] = u; q.push(w); }
      }
    }
    return { end, dist, parent };
  };
  const b1 = farthestFrom(0);
  // Disconnected 2D projection => not a single wall.
  for (let i = 0; i < mS; i++) if (b1.dist[i] < 0) return null;
  const b2 = farthestFrom(b1.end);
  const spine: number[] = [];
  for (let cur = b2.end; cur >= 0; cur = b2.parent[cur]) spine.push(cur);
  spine.reverse();
  const splitClosedLoop = (): Region[] | null => {
    if (depth > 0 || mS < 6) return null;
    const P0 = stations[0], P1 = stations[b1.end];
    const nx = -(P1.y - P0.y), ny = P1.x - P0.x;
    if (Math.hypot(nx, ny) <= 4 * opt.eps) return null;
    const mx = (P0.x + P1.x) / 2, my = (P0.y + P1.y) / 2;
    // Group coplanar triangles so no quad strip is split diagonally across the seam.
    const tIdx = new Map(tris.map((t, i) => [t, i]));
    const uf = tris.map((_, i) => i);
    const find = (i: number): number => (uf[i] === i ? i : (uf[i] = find(uf[i])));
    tris.forEach((t, i) => {
      const nt = triNormal(m, t);
      for (let k = 0; k < 3; k++) {
        const j = tIdx.get(m.adj[t * 3 + k]);
        if (j !== undefined && dot(nt, triNormal(m, tris[j])) > 1 - 1e-4) uf[find(i)] = find(j);
      }
    });
    const sideOfRoot = new Map<number, boolean>();
    const byRoot = new Map<number, number[]>();
    tris.forEach((t, i) => {
      const r = find(i);
      let list = byRoot.get(r);
      if (!list) byRoot.set(r, (list = []));
      list.push(t);
    });
    for (const [r, rTris] of byRoot) {
      let cx = 0, cy = 0;
      for (const t of rTris) {
        const rel = sub(triCentroid(m, t), o);
        cx += dot(rel, e1) / rTris.length;
        cy += dot(rel, e2) / rTris.length;
      }
      sideOfRoot.set(r, (cx - mx) * nx + (cy - my) * ny >= 0);
    }
    const halfA: number[] = [], halfB: number[] = [];
    tris.forEach((t, i) => (sideOfRoot.get(find(i)) ? halfA : halfB).push(t));
    if (halfA.length < 6 || halfB.length < 6) return null;
    if (pieces(m, halfA).length !== 1 || pieces(m, halfB).length !== 1) return null;
    const jagA = jagTris ? new Set(halfA.filter((t) => jagTris.has(t))) : undefined;
    const jagB = jagTris ? new Set(halfB.filter((t) => jagTris.has(t))) : undefined;
    const fitA = fitExtrudedPatches(m, halfA, opt, jagA, depth + 1);
    if (!fitA) return null;
    const fitB = fitExtrudedPatches(m, halfB, opt, jagB, depth + 1);
    if (!fitB) return null;
    return [...fitA, ...fitB];
  };

  if (spine.length < 4) return null;
  // Closed loops (e.g. smooth oval/petal tubes with no sharp corner) split into two open half-walls.
  if (adjS[spine[0]].has(spine[spine.length - 1]) && spine.length > 4) return splitClosedLoop();

  // Assign each station a 1D parameter along the polygonal spine via orthogonal projection onto spine segments.
  const cumLen = new Float64Array(spine.length);
  for (let i = 1; i < spine.length; i++) {
    const A = stations[spine[i - 1]], B = stations[spine[i]];
    cumLen[i] = cumLen[i - 1] + Math.hypot(B.x - A.x, B.y - A.y);
  }
  const totalLen = cumLen[spine.length - 1];
  if (!(totalLen > 4 * opt.eps)) return null;

  const paramOfStation = new Float64Array(mS);
  for (let s = 0; s < mS; s++) {
    const P = stations[s];
    let bestD = Infinity, bestS = 0;
    for (let i = 0; i + 1 < spine.length; i++) {
      const A = stations[spine[i]], B = stations[spine[i + 1]];
      const dx = B.x - A.x, dy = B.y - A.y;
      const seg2 = dx * dx + dy * dy;
      const t = seg2 > 0 ? Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / seg2)) : 0;
      const d = Math.hypot(P.x - (A.x + t * dx), P.y - (A.y + t * dy));
      if (d < bestD) { bestD = d; bestS = (cumLen[i] + t * Math.sqrt(seg2)) / totalLen; }
    }
    // If a station sits far off the 1D spine, check if the 2D projection is a closed loop first.
    if (bestD > 0.05 * span2d + 4 * mergeR) return splitClosedLoop();
    paramOfStation[s] = bestS;
  }

  // Orient parameter 0 -> 1 so clockwise tangent `(dy, -dx)` matches the patch's outward 3D normals.
  let orientVote = 0;
  for (const t of primaryTris) {
    const n3 = triNormal(m, t);
    const n2x = dot(n3, e1), n2y = dot(n3, e2);
    const c = triCentroid(m, t);
    const rel = sub(c, o);
    const cx = dot(rel, e1), cy = dot(rel, e2);
    let nearIdx = 0, nearD = Infinity;
    for (let i = 0; i + 1 < spine.length; i++) {
      const A = stations[spine[i]], B = stations[spine[i + 1]];
      const d = Math.hypot(cx - (A.x + B.x) / 2, cy - (A.y + B.y) / 2);
      if (d < nearD) { nearD = d; nearIdx = i; }
    }
    const A = stations[spine[nearIdx]], B = stations[spine[nearIdx + 1]];
    const tx = B.x - A.x, ty = B.y - A.y;
    orientVote += m.area[t] * (n2x * ty - n2y * tx);
  }
  if (orientVote < 0) {
    for (let s = 0; s < mS; s++) paramOfStation[s] = 1 - paramOfStation[s];
  }

  const ordered = Array.from({ length: mS }, (_, s) => ({
    u: Math.max(0, Math.min(1, paramOfStation[s])),
    x: stations[s].x,
    y: stations[s].y,
    w: stations[s].count,
  })).sort((p, q) => p.u - q.u);
  // Stretch parameter range cleanly onto [0, 1].
  const u0 = ordered[0].u, u1 = ordered[ordered.length - 1].u;
  if (!(u1 - u0 > 1e-6)) return null;
  for (const p of ordered) p.u = (p.u - u0) / (u1 - u0);

  const allowed = facetAllowance(m, primaryTris);
  const sags = Array.from(allowed).sort((x, y) => x - y);
  const vertexTol = Math.max(opt.eps * 4, Math.min(8e-3, 0.35 * sags[sags.length >> 1]));

  // Prefer an exact analytic cylinder whenever the 2D cross-section stations lie on a circular arc.
  const circ = fitCircle(ordered.map((p) => [p.x, p.y] as [number, number]));
  if (circ && circ.r > 2 * opt.eps && circ.r <= 12 * span2d) {
    const cylOrigin = madd(madd(o, e1, circ.cr), e2, circ.ch);
    const cyl: Cylinder = { kind: 'cylinder', o: cylOrigin, a, r: circ.r };
    let cylErr = 0;
    let cylOk = true;
    for (const p of pts) {
      const d = Math.abs(distance(cyl, p));
      if (d > vertexTol) { cylOk = false; break; }
      if (d > cylErr) cylErr = d;
    }
    if (cylOk) {
      for (const p of jagVerts) {
        if (Math.abs(distance(cyl, p)) > MAX_JAG_WIDTH) { cylOk = false; break; }
      }
    }
    if (cylOk) {
      let senseVote = 0;
      for (const t of primaryTris) senseVote += m.area[t] * dot(triNormal(m, t), normalAt(cyl, triCentroid(m, t)));
      const sg = senseVote >= 0 ? 1 : -1;
      for (let ti = 0; ti < primaryTris.length; ti++) {
        const t = primaryTris[ti];
        const c = triCentroid(m, t);
        if (Math.abs(distance(cyl, c)) > allowed[ti]) { cylOk = false; break; }
        if (m.area[t] >= 0.02 * meanArea && sg * dot(triNormal(m, t), normalAt(cyl, c)) < 0.8) { cylOk = false; break; }
      }
      if (cylOk) return [{ tris, surf: cyl, err: cylErr }];
    }
  }

  // Try sparse-to-fine clamped cubic 2D B-splines and take the sparsest that holds vertices + facets.
  if (stations.length < 5 || primaryTris.length < 6) return null;
  for (const nCtrl of [4, 6, 8, 11, 15, 20, 28, 38]) {
    if (nCtrl > ordered.length + 1) break;
    const U = uniformKnots(nCtrl);
    const A = new Float64Array(nCtrl * nCtrl);
    const bx = new Float64Array(nCtrl);
    const by = new Float64Array(nCtrl);
    for (const pt of ordered) {
      const b = basisAt(nCtrl, 3, U, pt.u);
      for (let i = 0; i < 4; i++) {
        const I = b.first + i;
        const wi = pt.w * b.w[i];
        bx[I] += wi * pt.x;
        by[I] += wi * pt.y;
        for (let j = 0; j < 4; j++) A[I * nCtrl + b.first + j] += wi * b.w[j];
      }
    }
    const lam = 1e-5 * ordered.length / nCtrl;
    const w2 = [1, -2, 1];
    for (let i = 0; i + 2 < nCtrl; i++) {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) A[(i + r) * nCtrl + (i + c)] += lam * w2[r] * w2[c];
    }
    const Lx = A.slice();
    if (!chol(Lx, nCtrl)) continue;
    const cx = cholBack(Lx, nCtrl, bx);
    const cy = cholBack(Lx, nCtrl, by);
    const profile: Spline = {
      degree: 3,
      knots: U,
      ctrl: Array.from({ length: nCtrl }, (_, i) => [cx[i], cy[i]]),
    };
    const surf: Extrusion = { kind: 'extrusion', o, a, e1, e2, profile };

    let err = 0;
    let ok = true;
    for (const p of pts) {
      const d = Math.abs(sweptDistance(surf, p));
      if (d > vertexTol) { ok = false; break; }
      if (d > err) err = d;
    }
    if (!ok) continue;

    for (const p of jagVerts) {
      if (Math.abs(sweptDistance(surf, p)) > MAX_JAG_WIDTH) { ok = false; break; }
    }
    if (!ok) continue;

    let senseVote = 0;
    for (const t of primaryTris) senseVote += m.area[t] * dot(triNormal(m, t), sweptNormal(surf, triCentroid(m, t)));
    const sg = senseVote >= 0 ? 1 : -1;
    for (let ti = 0; ti < primaryTris.length; ti++) {
      const t = primaryTris[ti];
      const c = triCentroid(m, t);
      if (Math.abs(sweptDistance(surf, c)) > allowed[ti]) { ok = false; break; }
      if (m.area[t] >= 0.02 * meanArea && sg * dot(triNormal(m, t), sweptNormal(surf, c)) < 0.8) { ok = false; break; }
    }
    if (!ok) continue;

    return [{ tris, surf, err }];
  }
  return null;
}

/**
 * Replaces smooth free-form / fragmented-strip / CSG micro-jag walls whose normals all lie
 * orthogonal to one direction with clean `Cylinder`, `Plane`, or `SURFACE_OF_LINEAR_EXTRUSION` faces.
 */
export function gaussExtrusions(m: Mesh, rawFaces: Region[], opt: SegmentOptions): Region[] {
  if (opt.clean === false) return rawFaces;
  // Unpack small unproven 3-station cylinders that accidentally absorbed one primary facet + one 90°
  // CSG micro-jag tooth (3 cross-section points always define a tiny bogus circle of r ~ 0.3–0.5 mm).
  const faces: Region[] = [];
  for (const f of rawFaces) {
    if (!f.keep && f.surf?.kind === 'cylinder' && f.tris.length >= 3 && f.tris.length <= 10) {
      const ax = (f.surf as Cylinder).a;
      let lo = Infinity, hi = -Infinity;
      for (const t of f.tris) {
        for (let k = 0; k < 3; k++) {
          const v = m.tri[t * 3 + k] * 3;
          const z = m.pos[v] * ax[0] + m.pos[v + 1] * ax[1] + m.pos[v + 2] * ax[2];
          if (z < lo) lo = z;
          if (z > hi) hi = z;
        }
      }
      const span = hi - lo;
      if (span > 4 * opt.eps) {
        const idxMap = new Map(f.tris.map((t, i) => [t, i]));
        const uf = f.tris.map((_, i) => i);
        const find = (i: number): number => (uf[i] === i ? i : (uf[i] = find(uf[i])));
        f.tris.forEach((t, i) => {
          const nt = triNormal(m, t);
          for (let k = 0; k < 3; k++) {
            const j = idxMap.get(m.adj[t * 3 + k]);
            if (j !== undefined && dot(nt, triNormal(m, f.tris[j])) > 1 - 1e-4) uf[find(i)] = find(j);
          }
        });
        const strips = new Map<number, number[]>();
        f.tris.forEach((t, i) => {
          const r = find(i);
          let arr = strips.get(r);
          if (!arr) strips.set(r, (arr = []));
          arr.push(t);
        });
        if (strips.size >= 2) {
          let hasMicro = false, hasWide = false;
          for (const st of strips.values()) {
            const w = st.reduce((s, t) => s + m.area[t], 0) / span;
            if (w <= MAX_JAG_WIDTH) hasMicro = true;
            if (w >= 2.5 * MAX_JAG_WIDTH) hasWide = true;
          }
          if (hasMicro && hasWide) {
            for (const st of strips.values()) {
              const pts = [...new Set(st.flatMap((t) => triVerts(m, t)))].map((v) => vtx(m.pos, v));
              const pl = fitPlane(pts);
              let err = 0;
              for (const p of pts) err = Math.max(err, Math.abs(distance(pl, p)));
              faces.push({ tris: st, surf: pl, err });
            }
            continue;
          }
        }
      }
    }
    faces.push(f);
  }
  const nT = m.tri.length / 3;
  const nR = faces.length;
  const label = new Int32Array(nT).fill(-1);
  faces.forEach((f, i) => f.tris.forEach((t) => (label[t] = i)));

  const regArea = new Float64Array(nR);
  const meanRegArea = new Float64Array(nR);
  const regAxis: (V3 | null)[] = Array.from({ length: nR }, () => null);
  type RulingLink = { to: number; axis: V3; nFrom: V3; nTo: V3; len: number };
  const rulingMaps: Map<number, RulingLink>[] = Array.from({ length: nR }, () => new Map());

  for (let r = 0; r < nR; r++) {
    const f = faces[r];
    let sum = 0;
    for (const t of f.tris) sum += m.area[t];
    regArea[r] = sum;
    meanRegArea[r] = f.tris.length ? sum / f.tris.length : 0;
  }

  const maxRuling = new Float64Array(nR);
  for (let t = 0; t < nT; t++) {
    const la = label[t];
    if (la < 0) continue;
    const na = triNormal(m, t);
    for (let k = 0; k < 3; k++) {
      const w = m.adj[t * 3 + k];
      if (w < t || w < 0) continue;
      const lb = label[w];
      if (lb < 0 || lb === la) continue;
      const nb = triNormal(m, w);
      const va = m.tri[t * 3 + k], vb = m.tri[t * 3 + ((k + 1) % 3)];
      const edgeVec = sub(vtx(m.pos, vb), vtx(m.pos, va));
      const len = Math.hypot(edgeVec[0], edgeVec[1], edgeVec[2]);
      if (len <= 4 * opt.eps) continue;
      const axis: V3 = [edgeVec[0] / len, edgeVec[1] / len, edgeVec[2] / len];
      // A ruling edge between two extruded strips is orthogonal to both strips' normals.
      if (Math.abs(dot(na, axis)) > 0.025 || Math.abs(dot(nb, axis)) > 0.025) continue;
      if (len > maxRuling[la]) { maxRuling[la] = len; regAxis[la] = axis; }
      if (len > maxRuling[lb]) { maxRuling[lb] = len; regAxis[lb] = axis; }
      const prevA = rulingMaps[la].get(lb);
      if (!prevA || len > prevA.len) rulingMaps[la].set(lb, { to: lb, axis, nFrom: na, nTo: nb, len });
      const prevB = rulingMaps[lb].get(la);
      if (!prevB || len > prevB.len) rulingMaps[lb].set(la, { to: la, axis, nFrom: nb, nTo: na, len });
    }
  }
  const rulingLinks: RulingLink[][] = rulingMaps.map((mp) => [...mp.values()]);

  const regWidth = new Float64Array(nR);
  const stripWidth = new Float64Array(nR);
  const isJag = new Uint8Array(nR);
  const eligible = new Uint8Array(nR);
  for (let r = 0; r < nR; r++) {
    const f = faces[r];
    const ax = regAxis[r];
    let axialSpan = maxRuling[r];
    if (ax) {
      let lo = Infinity, hi = -Infinity;
      for (const t of f.tris) {
        for (let k = 0; k < 3; k++) {
          const v = m.tri[t * 3 + k] * 3;
          const z = m.pos[v] * ax[0] + m.pos[v + 1] * ax[1] + m.pos[v + 2] * ax[2];
          if (z < lo) lo = z;
          if (z > hi) hi = z;
        }
      }
      if (hi - lo > axialSpan) axialSpan = hi - lo;
    }
    regWidth[r] = axialSpan > 0 ? regArea[r] / axialSpan : 0;
    stripWidth[r] = f.surf?.kind === 'plane' || !f.surf
      ? regWidth[r]
      : (maxRuling[r] > 0 ? (2 * meanRegArea[r]) / maxRuling[r] : regWidth[r]);
    if (f.keep === 'round') continue;
    const k = f.surf?.kind;
    if (!f.keep && (!k || k === 'plane') && f.tris.length <= 8 && regWidth[r] > 0 && regWidth[r] <= MAX_JAG_WIDTH) {
      isJag[r] = 1;
      continue;
    }
    if (f.keep === 'main') {
      if (k === 'cylinder') eligible[r] = 1;
      continue;
    }
    if (!k || k === 'extrusion' || k === 'cylinder' || (k === 'plane' && f.tris.length <= 8)) {
      eligible[r] = 1;
    }
  }

  const regVertCache: (number[] | null)[] = Array.from({ length: nR }, () => null);
  const regVerts = (r: number): number[] => {
    let vs = regVertCache[r];
    if (!vs) {
      const s = new Set<number>();
      for (const t of faces[r].tris) {
        s.add(m.tri[t * 3]);
        s.add(m.tri[t * 3 + 1]);
        s.add(m.tri[t * 3 + 2]);
      }
      regVertCache[r] = vs = [...s];
    }
    return vs;
  };
  const fitsCylinder = (cyl: Cylinder, r: number, tol: number): boolean => {
    for (const v of regVerts(r)) {
      if (Math.abs(distance(cyl, vtx(m.pos, v))) > tol) return false;
    }
    return true;
  };
  const mainCylTol = Math.max(opt.eps * 8, 8e-3);
  const localCylTol = Math.max(opt.eps * 12, 1.5e-2);

  // Precompute micro-jag bridges (1..5 jag regions connecting two smooth-aligned primary regions).
  type Bridge = { target: number; jags: number[] };
  const jagBridges: Bridge[][] = Array.from({ length: nR }, () => []);
  for (let r0 = 0; r0 < nR; r0++) {
    if (!eligible[r0] || !(stripWidth[r0] > MAX_JAG_WIDTH)) continue;
    const seenTargets = new Set<number>();
    for (const firstLink of rulingLinks[r0]) {
      const j0 = firstLink.to;
      if (!isJag[j0]) continue;
      const refAxis = firstLink.axis;
      const nStart = firstLink.nFrom;
      // Short BFS up to 5 micro-jag regions along the shared extrusion axis.
      const queue: { cur: number; path: number[] }[] = [{ cur: j0, path: [j0] }];
      const seenJag = new Set<number>([j0]);
      while (queue.length) {
        const item = queue.shift()!;
        for (const lk of rulingLinks[item.cur]) {
          if (1 - Math.abs(dot(lk.axis, refAxis)) > 1e-3) continue;
          const nxt = lk.to;
          if (nxt === r0 || seenTargets.has(nxt)) continue;
          if (isJag[nxt]) {
            if (item.path.length < 5 && !seenJag.has(nxt)) {
              seenJag.add(nxt);
              queue.push({ cur: nxt, path: [...item.path, nxt] });
            }
          } else if (eligible[nxt] && stripWidth[nxt] > MAX_JAG_WIDTH) {
            const s0 = faces[r0].surf, s1 = faces[nxt].surf;
            const minCos = s0 && s1 && (s0.kind === 'plane' || s1.kind === 'plane') ? PLANE_SMOOTH_COS : SMOOTH_COS;
            if (dot(nStart, lk.nTo) < minCos) continue;
            if (Math.max(stripWidth[r0], stripWidth[nxt]) >= 8 * Math.max(1e-12, Math.min(stripWidth[r0], stripWidth[nxt]))) continue;
            seenTargets.add(nxt);
            jagBridges[r0].push({ target: nxt, jags: item.path });
          }
        }
      }
    }
  }

  const visitedReg = new Uint8Array(nR);
  const taken = new Uint8Array(nT);
  const built: Region[] = [];

  for (let seedReg = 0; seedReg < nR; seedReg++) {
    if (visitedReg[seedReg] || !eligible[seedReg]) continue;
    visitedReg[seedReg] = 1;
    const primaryRegs: number[] = [seedReg];
    const inGroup = new Set<number>([seedReg]);
    const jagRegs = new Set<number>();
    let hasFree = !faces[seedReg].surf;
    let hasExtrusion = faces[seedReg].surf?.kind === 'extrusion';
    let mainCyl: Cylinder | null =
      faces[seedReg].keep === 'main' && faces[seedReg].surf?.kind === 'cylinder'
        ? (faces[seedReg].surf as Cylinder)
        : null;

    const canAccept = (la: number, lb: number): boolean => {
      const sa = faces[la].surf, sb = faces[lb].surf;
      if (mainCyl && !fitsCylinder(mainCyl, lb, mainCylTol)) return false;
      if (faces[lb].keep === 'main' && sb?.kind === 'cylinder') {
        const candCyl = sb as Cylinder;
        for (const r of primaryRegs) if (!fitsCylinder(candCyl, r, mainCylTol)) return false;
      }
      if (sa && sb) {
        if (sa.kind === 'cylinder' && sb.kind !== 'extrusion' && !fitsCylinder(sa as Cylinder, lb, localCylTol)) return false;
        if (sb.kind === 'cylinder' && sa.kind !== 'extrusion' && !fitsCylinder(sb as Cylinder, la, localCylTol)) return false;
      }
      return true;
    };

    const addPrimary = (lb: number) => {
      visitedReg[lb] = 1;
      inGroup.add(lb);
      primaryRegs.push(lb);
      if (!faces[lb].surf) hasFree = true;
      if (faces[lb].surf?.kind === 'extrusion') hasExtrusion = true;
      if (!mainCyl && faces[lb].keep === 'main' && faces[lb].surf?.kind === 'cylinder') {
        mainCyl = faces[lb].surf as Cylinder;
      }
    };

    const linksBetween: { a: number; b: number; jags: number[] }[] = [];

    for (let qi = 0; qi < primaryRegs.length; qi++) {
      const la = primaryRegs[qi];
      // 1. Direct smooth neighbours across triangles.
      for (const t of faces[la].tris) {
        for (let k = 0; k < 3; k++) {
          const w = m.adj[t * 3 + k];
          if (w < 0) continue;
          const lb = label[w];
          if (lb < 0 || lb === la || !eligible[lb]) continue;
          const nd = dot(triNormal(m, t), triNormal(m, w));
          const sa = faces[la].surf, sb = faces[lb].surf;
          const minCos = sa && sb && (sa.kind === 'plane' || sb.kind === 'plane') ? PLANE_SMOOTH_COS : SMOOTH_COS;
          if (nd < minCos) continue;
          if (inGroup.has(lb)) {
            if (la < lb) linksBetween.push({ a: la, b: lb, jags: [] });
            continue;
          }
          if (visitedReg[lb]) continue;
          if (nd < 1 - 1e-4 && (sa?.kind === 'plane' || sb?.kind === 'plane')) {
            const a0 = meanRegArea[la], a1 = meanRegArea[lb];
            if (Math.max(a0, a1) >= 2 * Math.max(1e-12, Math.min(a0, a1))) continue;
          }
          if (sa?.kind === 'cylinder' || sb?.kind === 'cylinder') {
            const w0 = stripWidth[la] || meanRegArea[la], w1 = stripWidth[lb] || meanRegArea[lb];
            if (Math.max(w0, w1) >= 4 * Math.max(1e-12, Math.min(w0, w1))) continue;
          }
          if (!canAccept(la, lb)) continue;
          addPrimary(lb);
          linksBetween.push({ a: la, b: lb, jags: [] });
        }
      }
      // 2. Micro-jag bridged primary neighbours.
      for (const br of jagBridges[la]) {
        if (taken[faces[br.target].tris[0]] || br.jags.some((jr) => taken[faces[jr].tris[0]])) continue;
        if (inGroup.has(br.target)) {
          linksBetween.push({ a: la, b: br.target, jags: br.jags });
          for (const jr of br.jags) jagRegs.add(jr);
        } else if (!visitedReg[br.target] && canAccept(la, br.target)) {
          addPrimary(br.target);
          linksBetween.push({ a: la, b: br.target, jags: br.jags });
          for (const jr of br.jags) jagRegs.add(jr);
        }
      }
    }

    const trySubset = (subRegs: number[]): { fits: Region[]; patchTris: number[]; hasMain: boolean; subSet: Set<number> } | null => {
      const subSet = new Set(subRegs);
      const subJags = new Set<number>();
      for (const lk of linksBetween) {
        if (subSet.has(lk.a) && subSet.has(lk.b)) {
          for (const jr of lk.jags) subJags.add(jr);
        }
      }
      const subHasFree = subRegs.some((r) => !faces[r].surf);
      const subHasExt = subRegs.some((r) => faces[r].surf?.kind === 'extrusion');
      if (subRegs.length === 1 && !subHasFree && subJags.size === 0) return null;
      if (!subHasFree && subJags.size === 0 && !(subHasExt && subRegs.length >= 2) && subRegs.length < 3) return null;
      if (subJags.size === 0 && subRegs.every((r) => faces[r].surf?.kind === 'cylinder')) return null;

      const patchTris: number[] = [];
      for (const r of subRegs) for (const t of faces[r].tris) patchTris.push(t);
      const jagTriSet = new Set<number>();
      for (const jr of subJags) {
        for (const t of faces[jr].tris) {
          patchTris.push(t);
          jagTriSet.add(t);
        }
      }
      const hasMain = subRegs.some((r) => faces[r].keep === 'main');
      const fits = fitExtrudedPatches(m, patchTris, opt, jagTriSet);
      if (!fits) return null;
      if (hasMain && !fits.every((g) => g.surf?.kind === 'cylinder')) return null;
      return { fits, patchTris, hasMain, subSet };
    };

    let accepted = trySubset(primaryRegs);
    // If a long circular arc grabbed 1 tangent end-chord of an adjacent tight fillet (e.g. a 6.4° step
    // into an R = 0.35 mm octagon slot tip), peel degree-1 chain endpoints so the exact arc still heals.
    if (!accepted && primaryRegs.length >= 4) {
      const leavesOf = (regs: number[]): number[] => {
        const set = new Set(regs);
        const adjP = new Map<number, Set<number>>();
        for (const r of regs) adjP.set(r, new Set());
        for (const lk of linksBetween) {
          if (set.has(lk.a) && set.has(lk.b)) {
            adjP.get(lk.a)!.add(lk.b);
            adjP.get(lk.b)!.add(lk.a);
          }
        }
        return regs.filter((r) => adjP.get(r)!.size === 1);
      };
      const leaves = leavesOf(primaryRegs);
      for (const lf of leaves) {
        accepted = trySubset(primaryRegs.filter((r) => r !== lf));
        if (accepted) break;
      }
      if (!accepted && leaves.length === 2 && primaryRegs.length >= 5) {
        accepted = trySubset(primaryRegs.filter((r) => r !== leaves[0] && r !== leaves[1]));
      }
    }
    if (!accepted) continue;
    for (const r of primaryRegs) {
      if (!accepted.subSet.has(r)) visitedReg[r] = 0;
    }
    for (const t of accepted.patchTris) taken[t] = 1;
    for (const g of accepted.fits) built.push(accepted.hasMain ? { ...g, keep: 'main' } : g);
  }

  if (!built.length) return faces;
  const rest: Region[] = [];
  for (const f of faces) {
    const rem = f.tris.filter((t) => !taken[t]);
    if (!rem.length) continue;
    if (rem.length === f.tris.length) rest.push(f);
    else for (const part of pieces(m, rem)) rest.push({ ...f, tris: part });
  }
  return [...rest, ...built];
}
