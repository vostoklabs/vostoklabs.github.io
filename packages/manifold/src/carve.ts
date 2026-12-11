/*
  A small sphere taken out of a closed mesh, mesh in and mesh out: the void watermark's cut made
  on a finished file's mesh, when the solid it came from is long gone. Everything made on the way
  is freed, the failures included.
*/
import { solidFromMesh, withScope } from './index';

/** A triangle mesh with xyz only, three floats a vertex. */
export interface PlainMesh {
  vertProperties: Float32Array;
  triVerts: Uint32Array;
}

/**
 * `mesh` less a sphere of diameter `d` round `at`, as a new mesh with xyz only; `mesh` itself is
 * untouched. A mesh whose triangles do not share their corners (one whose other properties were
 * stripped off) is merged first. Throws, leaving nothing behind, when the mesh does not close.
 */
export function carveSphere(wasm: any, mesh: PlainMesh, at: readonly [number, number, number], d: number, segments = 10): PlainMesh {
  return withScope((keep) => {
    const solid = keep(solidOf(wasm, mesh));
    const ball = keep(keep(wasm.Manifold.sphere(d / 2, segments)).translate(at));
    const g = keep(solid.subtract(ball)).getMesh();
    const np: number = g.numProp;
    const n = g.vertProperties.length / np;
    const P = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) P.set(g.vertProperties.subarray(i * np, i * np + 3), i * 3);
    return { vertProperties: P, triVerts: Uint32Array.from(g.triVerts) };
  });
}

function solidOf(wasm: any, mesh: PlainMesh): any {
  try {
    return solidFromMesh(wasm, { numProp: 3, vertProperties: mesh.vertProperties, triVerts: mesh.triVerts });
  } catch (err) {
    const m = new wasm.Mesh({ numProp: 3, vertProperties: mesh.vertProperties, triVerts: mesh.triVerts });
    if (!m.merge()) throw err;
    return solidFromMesh(wasm, m);
  }
}
