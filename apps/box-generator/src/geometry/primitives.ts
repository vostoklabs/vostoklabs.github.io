import { fitWeights, handles, type Layout } from '@vostok/layout';
import { csOf, extrude, type Keep, type Ring } from '@vostok/manifold';
import { circleRing as shapesCircleRing, rectRing as shapesRectRing, roundedRectRing as shapesRoundedRectRing } from '@vostok/shapes';
import { markSeed, polarVoids } from '@vostok/watermark';

export const SQRT2 = Math.SQRT2;
export const LAYER = 0.2;
export const discRing = shapesCircleRing;

/** Snap a height or depth up to whole 0.2 mm print layers. */
export const snapLayers = (mm: number) => Math.ceil(mm / LAYER - 1e-6) * LAYER;

/** How deep the lid is carved or inlaid, given what its face allows and what was asked for. The
 *  grip grooves and the colour change by height use the same depth, so all three meet on one
 *  print layer. */
export const carveDepthOf = (maxDepth: number, asked = 0.6) => Math.min(maxDepth, Math.max(LAYER, snapLayers(asked)));

/** Signed area of a 2D ring (> 0 for CCW). */
export function ringArea(r: readonly [number, number][]): number {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i]!;
    const q = r[(i + 1) % r.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** Ensure a 2D ring is wound CCW (positive) or CW (negative). */
export function windRing(r: Ring, ccw = true): Ring {
  const a = ringArea(r);
  if (Math.abs(a) < 1e-12) return r;
  return (a > 0) === ccw ? r : r.slice().reverse();
}

/** Axis-aligned CCW rectangle ring from bounds [x0..x1] x [y0..y1], backed by @vostok/shapes. */
export function rectBoxRing(x0: number, x1: number, y0: number, y1: number): Ring {
  return shapesRectRing(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1));
}

/** 8-point CCW 45-degree chamfered rectangle (exact octagon). Degrades to 4-pt rect when c <= 0. */
export function chamferedRectRing(x0: number, x1: number, y0: number, y1: number, c: number): Ring {
  const loX = Math.min(x0, x1);
  const hiX = Math.max(x0, x1);
  const loY = Math.min(y0, y1);
  const hiY = Math.max(y0, y1);
  const maxC = Math.min(hiX - loX, hiY - loY) * 0.49;
  const ch = Math.max(0, Math.min(c, maxC));
  if (ch <= 1e-4) return rectBoxRing(loX, hiX, loY, hiY);
  return [
    [loX + ch, loY],
    [hiX - ch, loY],
    [hiX, loY + ch],
    [hiX, hiY - ch],
    [hiX - ch, hiY],
    [loX + ch, hiY],
    [loX, hiY - ch],
    [loX, loY + ch],
  ];
}

/** CCW rounded rectangle ring from bounds [x0..x1] x [y0..y1], backed by @vostok/shapes. */
export function roundedBoxRing(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  r: number,
  cornerSegs = 6,
): Ring {
  const loX = Math.min(x0, x1);
  const hiX = Math.max(x0, x1);
  const loY = Math.min(y0, y1);
  const hiY = Math.max(y0, y1);
  const w = hiX - loX;
  const h = hiY - loY;
  return shapesRoundedRectRing(w, h, Math.max(0, r), cornerSegs, [(loX + hiX) / 2, (loY + hiY) / 2]);
}

/** Sample a circular arc from startDeg to endDeg (degrees). Includes both endpoints when inclusive. */
export function arcPoints(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  segs = 14,
  includeStart = true,
  includeEnd = true,
): Ring {
  const pts: Ring = [];
  const i0 = includeStart ? 0 : 1;
  const i1 = includeEnd ? segs : segs - 1;
  for (let i = i0; i <= i1; i++) {
    const deg = startDeg + ((endDeg - startDeg) * i) / segs;
    const rad = (deg * Math.PI) / 180;
    pts.push([cx + r * Math.cos(rad), cy + r * Math.sin(rad)]);
  }
  return pts;
}

/** Extrude 2D XY rings along +Z from z0 to z1. Single ring is auto-wound CCW; multi-ring expects outer CCW, holes CW. */
export function extrudeZ(
  wasm: any,
  keep: Keep,
  rings: Ring | Ring[],
  z0: number,
  z1: number,
  rule: 'Positive' | 'EvenOdd' = 'Positive',
): any {
  // Heights on the float32 grid the lofts are built on (a mesh holds float32): otherwise a band
  // stacked on a loft at a height such as 0.35 sits a few nanometres off it, the union keeps the
  // two as touching shells, and a slicer draws the face between them across the part.
  const lo = Math.fround(Math.min(z0, z1));
  const hi = Math.fround(Math.max(z0, z1));
  const h = hi - lo;
  if (h <= 1e-6) return keep(wasm.Manifold.union([]));
  const isMulti = Array.isArray(rings[0]?.[0]);
  const list: Ring[] = isMulti ? (rings as Ring[]) : [windRing(rings as Ring, true)];
  const cs = keep(csOf(wasm, list, rule));
  if (cs.isEmpty()) return keep(wasm.Manifold.union([]));
  const m = keep(extrude(wasm, cs, h));
  return Math.abs(lo) > 1e-9 ? keep(m.translate([0, 0, lo])) : m;
}

/**
 * Extrude 2D YZ rings (points as [y, z]) along +X from x0 to x1.
 * Maps local (u=y, v=z, w=x-x0) -> world (w+x0, u, v) via rotate([90, 0, 90]).
 */
export function extrudeX(
  wasm: any,
  keep: Keep,
  yzRings: Ring | Ring[],
  x0: number,
  x1: number,
  rule: 'Positive' | 'EvenOdd' = 'Positive',
): any {
  const lo = Math.min(x0, x1);
  const hi = Math.max(x0, x1);
  const h = hi - lo;
  if (h <= 1e-6) return keep(wasm.Manifold.union([]));
  const isMulti = Array.isArray(yzRings[0]?.[0]);
  const list: Ring[] = isMulti ? (yzRings as Ring[]) : [windRing(yzRings as Ring, true)];
  const cs = keep(csOf(wasm, list, rule));
  if (cs.isEmpty()) return keep(wasm.Manifold.union([]));
  const m = keep(extrude(wasm, cs, h));
  const rot = keep(m.rotate([90, 0, 90]));
  return Math.abs(lo) > 1e-9 ? keep(rot.translate([lo, 0, 0])) : rot;
}

/**
 * Extrude 2D XZ rings (points as [x, z]) along +Y from y0 to y1.
 * Maps local (u=x, v=-z, w=y-y0) -> world (u, w+y0, -(-z)) = (x, y, z) via rotate([-90, 0, 0]).
 */
export function extrudeY(
  wasm: any,
  keep: Keep,
  xzRings: Ring | Ring[],
  y0: number,
  y1: number,
  rule: 'Positive' | 'EvenOdd' = 'Positive',
): any {
  const lo = Math.min(y0, y1);
  const hi = Math.max(y0, y1);
  const h = hi - lo;
  if (h <= 1e-6) return keep(wasm.Manifold.union([]));
  const isMulti = Array.isArray(xzRings[0]?.[0]);
  const rawList: Ring[] = isMulti ? (xzRings as Ring[]) : [windRing(xzRings as Ring, true)];
  // Flipping v -> -v reverses 2D orientation, so reverse each ring to preserve Positive fill rule!
  const flipped: Ring[] = rawList.map((r) => r.map(([x, z]): [number, number] => [x, -z]).reverse());
  const cs = keep(csOf(wasm, flipped, rule));
  if (cs.isEmpty()) return keep(wasm.Manifold.union([]));
  const m = keep(extrude(wasm, cs, h));
  const rot = keep(m.rotate([-90, 0, 0]));
  return Math.abs(lo) > 1e-9 ? keep(rot.translate([0, lo, 0])) : rot;
}

/**
 * Watertight 2-section loft between two matching N-vertex 3D convex/star-shaped rings.
 * Automatically verifies signed volume > 0 so normals always point outward.
 */
export function loftRings3D(
  wasm: any,
  keep: Keep,
  ptsA: readonly [number, number, number][],
  ptsB: readonly [number, number, number][],
): any {
  const n = ptsA.length;
  if (n < 3 || ptsB.length !== n) {
    throw new Error(`loftRings3D requires matching rings with >= 3 vertices (got ${n} and ${ptsB.length})`);
  }
  const verts = new Float32Array(n * 2 * 3);
  for (let i = 0; i < n; i++) {
    const a = ptsA[i]!;
    const b = ptsB[i]!;
    verts[i * 3] = a[0];
    verts[i * 3 + 1] = a[1];
    verts[i * 3 + 2] = a[2];
    verts[(n + i) * 3] = b[0];
    verts[(n + i) * 3 + 1] = b[1];
    verts[(n + i) * 3 + 2] = b[2];
  }

  const tris: number[] = [];
  // Bottom cap (A): fan from 0
  for (let i = 1; i < n - 1; i++) {
    tris.push(0, i + 1, i);
  }
  // Top cap (B): fan from n
  for (let i = 1; i < n - 1; i++) {
    tris.push(n, n + i, n + i + 1);
  }
  // Side quads
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tris.push(i, j, n + j);
    tris.push(i, n + j, n + i);
  }

  // Compute signed volume * 6; if negative, flip every triangle so outward normals are guaranteed.
  let vol6 = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const ia = tris[t]! * 3;
    const ib = tris[t + 1]! * 3;
    const ic = tris[t + 2]! * 3;
    const ax = verts[ia]!, ay = verts[ia + 1]!, az = verts[ia + 2]!;
    const bx = verts[ib]!, by = verts[ib + 1]!, bz = verts[ib + 2]!;
    const cx = verts[ic]!, cy = verts[ic + 1]!, cz = verts[ic + 2]!;
    vol6 +=
      ax * (by * cz - bz * cy) +
      ay * (bz * cx - bx * cz) +
      az * (bx * cy - by * cx);
  }
  if (vol6 < 0) {
    for (let t = 0; t < tris.length; t += 3) {
      const tmp = tris[t + 1]!;
      tris[t + 1] = tris[t + 2]!;
      tris[t + 2] = tmp;
    }
  }

  const mesh = new wasm.Mesh({
    numProp: 3,
    vertProperties: verts,
    triVerts: new Uint32Array(tris),
  });
  mesh.merge();
  return keep(new wasm.Manifold(mesh));
}

/** Exact 2-section loft along Z between matching XY rings at zA and zB. */
export function loftZ(wasm: any, keep: Keep, ringA: Ring, zA: number, ringB: Ring, zB: number): any {
  const a = windRing(ringA, true).map(([x, y]): [number, number, number] => [x, y, zA]);
  const b = windRing(ringB, true).map(([x, y]): [number, number, number] => [x, y, zB]);
  return loftRings3D(wasm, keep, a, b);
}

/** Exact 2-section loft along X between matching YZ rings ([y, z]) at xA and xB. */
export function loftX(wasm: any, keep: Keep, yzA: Ring, xA: number, yzB: Ring, xB: number): any {
  const a = windRing(yzA, true).map(([y, z]): [number, number, number] => [xA, y, z]);
  const b = windRing(yzB, true).map(([y, z]): [number, number, number] => [xB, y, z]);
  return loftRings3D(wasm, keep, a, b);
}

/** Exact 2-section loft along Y between matching XZ rings ([x, z]) at yA and yB. */
export function loftY(wasm: any, keep: Keep, xzA: Ring, yA: number, xzB: Ring, yB: number): any {
  const a = windRing(xzA, true).map(([x, z]): [number, number, number] => [x, yA, z]);
  const b = windRing(xzB, true).map(([x, z]): [number, number, number] => [x, yB, z]);
  return loftRings3D(wasm, keep, a, b);
}

/** Axis-aligned box from [x0..x1] x [y0..y1] x [z0..z1]. */
export function box(
  wasm: any,
  keep: Keep,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
): any {
  return extrudeZ(wasm, keep, rectBoxRing(x0, x1, y0, y1), z0, z1);
}

/** Cylinder aligned along X from x0 to x1, centered at (cy, cz). */
export function cylinderX(
  wasm: any,
  keep: Keep,
  r: number,
  x0: number,
  x1: number,
  cy: number,
  cz: number,
  segs = 28,
): any {
  return extrudeX(wasm, keep, discRing(cy, cz, r, segs), x0, x1);
}

/** Batch union of non-null solids (single pass, far faster than pairwise chaining). */
export function unionAll(wasm: any, keep: Keep, solids: any[]): any {
  const valid = solids.filter((s) => s && !s.isEmpty());
  if (valid.length === 0) return keep(wasm.Manifold.union([]));
  if (valid.length === 1) return valid[0];
  return keep(wasm.Manifold.union(valid));
}

/** Subtract a list of cutter solids from `base` in one batch union + subtract. */
export function subtractAll(wasm: any, keep: Keep, base: any, cutters: any[]): any {
  const valid = cutters.filter((s) => s && !s.isEmpty());
  if (valid.length === 0) return base;
  const tool = valid.length === 1 ? valid[0] : keep(wasm.Manifold.union(valid));
  return keep(base.subtract(tool));
}

/**
 * Build an internal compartment divider grid (cols x rows) cleanly cropped to the cavity ring
 * and slightly embedded into the walls & floor for a solid, watertight boolean join.
 */
export function buildDividerGrid(
  wasm: any,
  keep: Keep,
  opts: {
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    zFloor: number;
    zTop: number;
    cols: number;
    rows: number;
    layout?: Layout | null;
    wallThickness: number;
    /** Cavity clip ring (grown by ~0.4 mm so dividers bond into outer walls cleanly). */
    clipRing: Ring;
  },
): any | null {
  const { x0, x1, y0, y1, zFloor, zTop, cols, rows, layout, wallThickness, clipRing } = opts;
  if (zTop - zFloor <= 1.0) return null;

  const spanX = x1 - x0;
  const spanY = y1 - y0;
  const bars: any[] = [];
  const halfT = wallThickness / 2;
  const pad = 1.0; // embed slightly into floor/walls before clipping

  if (layout) {
    const interior = { x: 0, y: 0, w: spanX, d: spanY };
    const rules = { divider: wallThickness, minSection: 6 };
    const fitted = fitWeights(layout, interior, rules);
    const list = handles(fitted, interior, rules);
    if (list.length === 0) return null;
    for (const h of list) {
      const s = h.spans;
      if (h.axis === 'x') {
        const bx0 = x0 + s.x;
        const bx1 = bx0 + s.w;
        const topPad = s.y <= 0.05 ? pad : halfT;
        const botPad = s.y + s.d >= spanY - 0.05 ? pad : halfT;
        const by1 = y1 - s.y + topPad;
        const by0 = y1 - (s.y + s.d) - botPad;
        bars.push(box(wasm, keep, bx0, bx1, by0, by1, zFloor - 0.4, zTop));
      } else {
        const leftPad = s.x <= 0.05 ? pad : halfT;
        const rightPad = s.x + s.w >= spanX - 0.05 ? pad : halfT;
        const bx0 = x0 + s.x - leftPad;
        const bx1 = x0 + s.x + s.w + rightPad;
        const by1 = y1 - s.y;
        const by0 = y1 - (s.y + s.d);
        bars.push(box(wasm, keep, bx0, bx1, by0, by1, zFloor - 0.4, zTop));
      }
    }
  } else {
    if (cols <= 1 && rows <= 1) return null;
    for (let c = 1; c < cols; c++) {
      const cx = x0 + (spanX * c) / cols;
      bars.push(box(wasm, keep, cx - halfT, cx + halfT, y0 - pad, y1 + pad, zFloor - 0.4, zTop));
    }
    for (let r = 1; r < rows; r++) {
      const cy = y0 + (spanY * r) / rows;
      bars.push(box(wasm, keep, x0 - pad, x1 + pad, cy - halfT, cy + halfT, zFloor - 0.4, zTop));
    }
  }

  const rawGrid = unionAll(wasm, keep, bars);
  const clipSolid = extrudeZ(wasm, keep, clipRing, zFloor - 0.5, zTop + 0.5);
  return keep(rawGrid.intersect(clipSolid));
}

/**
 * Embed the covert forensic void constellation inside a guaranteed solid floor region
 * (Invariant #2). Active in production builds; skipped when disabled in tests/dev.
 */
export function applyWatermarkVoids(
  wasm: any,
  keep: Keep,
  solid: any,
  opts: {
    cx: number;
    cy: number;
    zFloor: number;
    maxRadius: number;
    enabled: boolean;
  },
): any {
  if (!opts.enabled || opts.zFloor < 1.2 || opts.maxRadius < 3.5) return solid;
  const seeds = ['vostok-box-v1', markSeed()].filter(Boolean);
  const cutters: any[] = [];
  const zMin = 0.45;
  const zSpan = Math.max(0.15, opts.zFloor - 0.9);
  const rMax = Math.min(opts.maxRadius, 12);

  for (const seed of seeds) {
    const voids = polarVoids(seed, {
      count: 6,
      minGapDeg: 35,
      r: [1.5, Math.max(1.0, rMax - 1.5)],
      z: [zMin, zSpan],
      d: [0.65, 0.35],
    });
    for (const v of voids) {
      const rad = (v.thetaDeg * Math.PI) / 180;
      const vx = opts.cx + v.r * Math.cos(rad);
      const vy = opts.cy + v.r * Math.sin(rad);
      const sp = keep(wasm.Manifold.sphere(v.d / 2, 10));
      cutters.push(keep(sp.translate([vx, vy, v.z])));
    }
  }
  return subtractAll(wasm, keep, solid, cutters);
}

/** Extract flat transferable mesh buffers from a Manifold solid. */
export function manifoldToBuffers(solid: any): { vertProperties: Float32Array; triVerts: Uint32Array } {
  const mesh = solid.getMesh();
  const stride = mesh.numProp;
  const count = mesh.vertProperties.length / stride;
  const verts = new Float32Array(count * 3);
  for (let i = 0, j = 0; i < mesh.vertProperties.length; i += stride, j += 3) {
    verts[j] = mesh.vertProperties[i];
    verts[j + 1] = mesh.vertProperties[i + 1];
    verts[j + 2] = mesh.vertProperties[i + 2];
  }
  return {
    vertProperties: verts,
    triVerts: new Uint32Array(mesh.triVerts),
  };
}
