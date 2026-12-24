/*
  manifold-3d's JS glue, less its leaks.

  manifold-3d 3.5.1 wraps its embind classes in a layer of JS (`Module.setup()` in manifold.js),
  and five of its conveniences leave WASM memory behind on every call. The heap never shrinks,
  so a generator that rebuilds on every slider step grows until the tab is reloaded.

  - `new CrossSection(rings, rule)`, and everything that builds one from rings for you
    (`CrossSection.ofPolygons`, `Manifold.extrude(rings, …)`, `cs.add(rings)` and the other
    booleans): `polygons2vec` copies each ring into a vector, pushes that into the list BY COPY,
    and never frees the first copy. 16 bytes a vertex.
  - `cs.toPolygons()`: `vec2polygons` takes a copy of each ring and never frees it. 16 bytes a
    vertex.
  - `cs.extrude(…)`, and `Manifold.extrude(cs, …)`, which calls it: `this._ToPolygons()` is
    handed to `_Extrude` and never freed, 16 bytes a vertex; and with `center` the uncentred
    solid is dropped without a `delete()` — the whole mesh, 864 KB for one 1 000-vertex ring.
  - `cs.revolve(…)`, and `Manifold.revolve(cs, …)`: the same `_ToPolygons()` left unfreed.
  - `triangulate(rings, …)`: the rings copied in as `new CrossSection` does, and the triangles'
    vector never freed. Its twin is in triangulate.ts.

  These do what the glue does, through the same embind pieces, and free what it forgets. If a
  later manifold moves those pieces they fall back to the glue: leaking, never wrong. The
  vendored no-eval build (packages/manifold-noeval) carries the identical glue, so they are
  right for both. `slice()`, `project()`, `decompose()`, `offset()` and the booleans between
  two CrossSections or Manifolds are clean already — as long as every result, the ones in the
  middle of a chain included, is deleted.

  `pnpm check:manifold` fails the build when app code calls the leaky five directly.

  Two more go wrong only when they fail, and failing is a normal step for a generator that builds
  its own meshes: `Manifold.ofMesh(mesh)` (and `new Manifold(mesh)`) throws on a mesh that does
  not close WITHOUT freeing the solid it has just made; `solid.warp(fn)` leaves the kernel's work
  behind when `fn` throws, and hands back an empty solid, silently, when `fn` leaves a vertex
  that is not a number. `solidFromMesh` and `warp` below free them and throw instead.
  `refine(n)` and `refineToLength(mm)` have no glue around them: they are clean.
*/

/** A point as the glue takes one. */
type Pt = readonly number[] | { readonly x: number; readonly y: number };

/** A ring as `toPolygons()` hands one back — structurally @vostok/export's `CutRing`. */
export type Ring = [number, number][];

const FILL_RULE = { EvenOdd: 0, NonZero: 1, Positive: 2, Negative: 3 } as const;
export type FillRule = keyof typeof FILL_RULE;

const isPoint = (p: any): boolean => typeof p?.[0] === 'number' || typeof p?.x === 'number';

/**
 * `new CrossSection(rings, rule)` without the leak. Takes what the glue takes — a list of rings,
 * or one ring on its own — with points as `[x, y]` or `{ x, y }`.
 *
 * The embind class under the glue's wrapper is the constructor of the wrapper's prototype's
 * prototype: `setup()` builds it that way.
 */
export function csOf(wasm: any, rings: readonly (readonly Pt[])[] | readonly Pt[], rule: FillRule = 'Positive'): any {
  const proto = Object.getPrototypeOf(wasm.CrossSection.prototype);
  if (typeof proto?._ToPolygons !== 'function' || typeof wasm.Vector2_vec2 !== 'function') return new wasm.CrossSection(rings, rule);
  const list = new wasm.Vector2_vec2();
  try {
    for (const r of (isPoint(rings[0]) ? [rings] : rings) as readonly (readonly Pt[])[]) {
      const ring = new wasm.Vector_vec2();
      try {
        for (const p of r) ring.push_back(Array.isArray(p) ? { x: p[0], y: p[1] } : p);
        list.push_back(ring);
      } finally {
        ring.delete();
      }
    }
    return new proto.constructor(list, FILL_RULE[rule]);
  } finally {
    list.delete();
  }
}

/** `cs.toPolygons()` without the leak. */
export function ringsOf(cs: any): Ring[] {
  if (typeof cs._ToPolygons !== 'function') return cs.toPolygons();
  const list = cs._ToPolygons();
  try {
    const out: Ring[] = [];
    for (let i = 0, n = list.size(); i < n; i++) {
      const ring = list.get(i);
      try {
        const pts: Ring = [];
        for (let j = 0, m = ring.size(); j < m; j++) {
          const p = ring.get(j);
          pts.push([p.x, p.y]);
        }
        out.push(pts);
      } finally {
        ring.delete();
      }
    }
    return out;
  } finally {
    list.delete();
  }
}

/**
 * `cs.extrude(height, nDivisions, twistDegrees, scaleTop, center)` — and so
 * `Manifold.extrude(cs, …)` — without the leak. The solid is new; `cs` is untouched.
 */
export function extrude(
  wasm: any,
  cs: any,
  height: number,
  nDivisions = 0,
  twistDegrees = 0,
  scaleTop: readonly number[] = [1, 1],
  center = false,
): any {
  if (typeof cs._ToPolygons !== 'function' || typeof wasm._Extrude !== 'function') {
    return cs.extrude(height, nDivisions, twistDegrees, scaleTop, center);
  }
  const polys = cs._ToPolygons();
  let solid: any;
  try {
    solid = wasm._Extrude(polys, height, nDivisions, twistDegrees, { x: scaleTop[0], y: scaleTop[1] });
  } finally {
    polys.delete();
  }
  if (!center) return solid;
  try {
    return solid.translate([0, 0, -height / 2]);
  } finally {
    solid.delete();
  }
}

/**
 * `cs.revolve(circularSegments, revolveDegrees)` — and so `Manifold.revolve(cs, …)` — without
 * the leak: the glue hands `this._ToPolygons()` to `_Revolve` and never frees it, 16 bytes a
 * vertex. The solid is new; `cs` is untouched.
 */
export function revolve(wasm: any, cs: any, circularSegments = 0, revolveDegrees = 360): any {
  if (typeof cs._ToPolygons !== 'function' || typeof wasm._Revolve !== 'function') {
    return cs.revolve(circularSegments, revolveDegrees);
  }
  const polys = cs._ToPolygons();
  try {
    return wasm._Revolve(polys, circularSegments, revolveDegrees);
  } finally {
    polys.delete();
  }
}

/** A triangle mesh as manifold takes one: `numProp` floats a vertex, x y z first. */
export interface MeshData {
  numProp?: number;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
  mergeFromVert?: Uint32Array;
  mergeToVert?: Uint32Array;
}

/**
 * `Manifold.ofMesh(mesh)` without the leak: the solid, which the caller owns, or a throw of the
 * glue's own `ManifoldError` (its `code` says why) with nothing left behind.
 *
 * The glue's `ofMesh` makes the solid, reads its status and throws, never freeing it: a whole
 * solid's worth of heap for every mesh that does not close. Takes a glue `Mesh` or the plain
 * `{ numProp, vertProperties, triVerts }` one is made from. Made through the embind class under
 * the glue's wrapper, the route `csOf` takes; if a later manifold moves it, this falls back to the
 * glue: leaking on a failure, never wrong.
 */
export function solidFromMesh(wasm: any, mesh: MeshData): any {
  const m = mesh instanceof wasm.Mesh ? mesh : new wasm.Mesh({ numProp: 3, ...mesh });
  const proto = Object.getPrototypeOf(wasm.Manifold.prototype);
  if (typeof proto?._GetMeshJS !== 'function') return wasm.Manifold.ofMesh(m);
  const solid = new proto.constructor(m);
  const status = solid.status();
  if (status !== 'NoError') {
    solid.delete();
    throw new wasm.ManifoldError(status);
  }
  return solid;
}

/**
 * `solid.warp(fn)` without the leak: a new solid with every vertex moved by `fn`, which changes
 * the `[x, y, z]` it is handed in place. `solid` is untouched.
 *
 * The glue's warp turns a vertex that is not a number into an empty solid without a word, and
 * `fn` throwing inside the kernel's loop leaves the kernel's own work behind. Here a vertex `fn`
 * cannot place, or a throw, keeps that vertex where it was so the kernel finishes cleanly; then
 * the result is freed and the first problem thrown.
 */
export function warp(solid: any, fn: (v: number[]) => void): any {
  let problem: unknown = null;
  const out = solid.warp((v: number[]) => {
    if (problem) return;
    const [x, y, z] = v as [number, number, number];
    try {
      fn(v);
      if (!Number.isFinite(v[0]) || !Number.isFinite(v[1]) || !Number.isFinite(v[2])) {
        problem = new Error(`warp moved (${x}, ${y}, ${z}) to a point that is not a number`);
      }
    } catch (e) {
      problem = e;
    }
    if (problem) {
      v[0] = x;
      v[1] = y;
      v[2] = z;
    }
  });
  if (problem) {
    out.delete();
    throw problem;
  }
  return out;
}

/** Anything manifold hands out that has to be freed: the WASM heap only grows. */
export type Keep = <M extends { delete(): void }>(m: M) => M;

/**
 * Run `fn`, then free everything it passed to `keep`, even when it throws. A rebuild keeps each
 * intermediate as it makes it (`const a = keep(cs.offset(d))`) and returns plain data, so a chain
 * whose middle nobody named is freed too. Four generators and @vostok/laser each carried a copy.
 */
export function withScope<T>(fn: (keep: Keep) => T): T {
  const created: { delete(): void }[] = [];
  const keep: Keep = (m) => {
    created.push(m);
    return m;
  };
  try {
    return fn(keep);
  } finally {
    for (const m of created) {
      try {
        m.delete();
      } catch {
        /* already freed */
      }
    }
  }
}

/**
 * The solid to subtract from an extruded part to chamfer the edge of its `footprint` by `r`.
 *
 * One sloped face by a scaled extrusion, not a staircase of offsets: the band between `outer` and
 * the footprint tapering inward, so it removes a triangle `r` wide and `r` tall at every point of
 * the edge. `outer` is the footprint grown a little past the wall, so the cutter never shares a
 * face with it (coplanar faces z-fight in a preview); the caller grows it the way it grows the
 * rest of its sections. The cutter stands on z = 0, `r` + 0.02 mm tall and narrowing as it rises:
 * moved to `top - r` it chamfers a top edge, and mirrored in z a bottom one.
 *
 * The taper scales the footprint about the middle of its bounds, so on a shape far from convex
 * it is an approximation, as it always was in the generators that drew it this way. The caller
 * owns the result; everything made on the way is freed here.
 */
export function chamferCutter(wasm: any, footprint: any, outer: any, r: number): any {
  const b = footprint.bounds();
  const W = b.max[0] - b.min[0];
  const H = b.max[1] - b.min[1];
  const cx = (b.min[0] + b.max[0]) / 2;
  const cy = (b.min[1] + b.max[1]) / 2;
  const scaleX = W > 0.01 ? Math.max(0.01, (W - 2 * r) / W) : 1;
  const scaleY = H > 0.01 ? Math.max(0.01, (H - 2 * r) / H) : 1;
  return withScope((keep) => {
    // Centred first, so the extrusion's top scale pivots about the footprint's middle.
    const centeredOuter = keep(outer.translate([-cx, -cy]));
    const centeredFp = keep(footprint.translate([-cx, -cy]));
    const boundingVolume = keep(extrude(wasm, centeredOuter, r + 0.02));
    const partVolume = keep(extrude(wasm, centeredFp, r + 0.02, 0, 0, [scaleX, scaleY]));
    return keep(boundingVolume.subtract(partVolume)).translate([cx, cy, 0]);
  });
}

export { triangulate } from './triangulate';
export { bendSteps, loftSolid } from './loft';
export type { Level, Step } from './loft';
export { bevelExtrude, fillSectionHoles } from './solids';
export { carveSphere } from './carve';
export type { PlainMesh } from './carve';
