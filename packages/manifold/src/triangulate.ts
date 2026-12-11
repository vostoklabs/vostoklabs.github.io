/*
  `triangulate(polygons, epsilon, allowConvex)` without the leak.

  The glue's `Module.triangulate` copies the rings in through `polygons2vec`, which leaves its
  first copy of every ring behind (16 bytes a vertex, as `new CrossSection(rings)` does), and
  reads the triangles out of the vector `_Triangulate` returns without ever deleting it. This
  builds the same input through the same embind vectors, frees each one, and frees the result.
  If a later manifold moves those pieces it falls back to the glue: leaking, never wrong.
*/

type Pt = readonly number[] | { readonly x: number; readonly y: number };

/**
 * Triangulate polygons wound CCW, holes CW: index triples into the points, numbered across the
 * rings in order. The same triangles as the glue's `triangulate`.
 */
export function triangulate(
  wasm: any,
  rings: readonly (readonly Pt[])[],
  epsilon = -1,
  allowConvex = true,
): [number, number, number][] {
  if (typeof wasm._Triangulate !== 'function' || typeof wasm.Vector2_vec2 !== 'function') {
    return wasm.triangulate(rings, epsilon, allowConvex);
  }
  const list = new wasm.Vector2_vec2();
  let tris: any;
  try {
    for (const r of rings) {
      const ring = new wasm.Vector_vec2();
      try {
        for (const p of r) ring.push_back(Array.isArray(p) ? { x: p[0], y: p[1] } : p);
        list.push_back(ring);
      } finally {
        ring.delete();
      }
    }
    tris = wasm._Triangulate(list, epsilon, allowConvex);
  } finally {
    list.delete();
  }
  try {
    const out: [number, number, number][] = [];
    for (let i = 0, n = tris.size(); i < n; i++) {
      const t = tris.get(i);
      out.push([t[0], t[1], t[2]]);
    }
    return out;
  } finally {
    tris.delete();
  }
}
