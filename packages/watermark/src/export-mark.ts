/*
  The covert mark (invariant #2) on the meshes of a finished file. Two marks, as the 3D Box
  Generator carries them:

  - one void, 0.01 mm across, the smallest there is, in the thickest plastic of the biggest part
    that has room for it, with 0.8 mm of plastic on every side (`deepVoids`), so no face of the
    print changes;
  - the Vostok V in the triangles of the face on the bed of the biggest part with flat room for
    it (`triangleMark`): the shape and the print unchanged, seen only in a wireframe view. 16 mm
    down to 8 mm where a part has the room, as on the box; on a narrow bed (a hook, a pointed
    bauble's foot) 7 mm down to 4 mm, in cells half the size so the hatched arm still reads.
    A part with no flat room on its bed at all (a comb of thin strips, an open bell) carries the
    void alone.

  For the file only, never the preview: finding the thickest plastic takes about a second. Pure:
  the caller passes the two steps that need the WASM.
*/
import { deepVoids, type DeepVoid } from './deep-voids';
import { triangleMark, type TriangleMesh, type Triangulate } from './triangle-mark';

export interface ExportMarkOptions {
  /** The same seed gives the same marks forever. Empty: no mark (that tier is off). */
  seed: string;
  /** Manifold's `triangulate` (the leak-free one in @vostok/manifold). */
  triangulate: Triangulate;
  /** `mesh` less the void's sphere, a closed mesh again (`carveSphere` in @vostok/manifold). */
  carve: (mesh: TriangleMesh, at: DeepVoid) => TriangleMesh;
}

export interface ExportMarkResult {
  /** The meshes in the order given; the ones not marked are the very same objects. */
  meshes: TriangleMesh[];
  /** The mesh holding the void, -1 for none. */
  voidIn: number;
  /** The mesh with the V, -1 for none. */
  vIn: number;
}

/** The void: one, the smallest, deep in the plastic. */
const VOID = { count: 1, d: 0.01, shell: 0.8, minGap: 0 } as const;
/** Biggest parts searched for the void, each about a second. */
const VOID_TRIES = 3;
/** The V: the box's sizes first, then a small one in finer cells for a narrow bed. */
const V_SIZES = [{}, { width: 6.8, minWidth: 4, cell: 0.2 }] as const;

/** Both marks on `meshes`, the biggest part first. */
export function markExport(meshes: readonly TriangleMesh[], opts: ExportMarkOptions): ExportMarkResult {
  const out = meshes.slice();
  const result: ExportMarkResult = { meshes: out, voidIn: -1, vIn: -1 };
  if (!opts.seed) return result;
  const biggest = out
    .map((m, i) => ({ i, v: volumeOf(m) }))
    .sort((a, b) => b.v - a.v || a.i - b.i)
    .map((x) => x.i);
  for (const i of biggest.slice(0, VOID_TRIES)) {
    const [v] = deepVoids(out[i]!, opts.seed, VOID);
    if (!v) continue;
    try {
      out[i] = opts.carve(out[i]!, v);
    } catch {
      // The part does not close: the next part, never a broken file.
      continue;
    }
    result.voidIn = i;
    break;
  }
  v: for (const size of V_SIZES) {
    for (const i of biggest) {
      const marked = triangleMark(out[i]!, { triangulate: opts.triangulate, seed: opts.seed, ...size });
      if (!marked) continue;
      out[i] = { vertProperties: marked.vertProperties, triVerts: marked.triVerts };
      result.vIn = i;
      break v;
    }
  }
  return result;
}

/** A closed mesh's volume, mm³. */
function volumeOf(m: TriangleMesh): number {
  const P = m.vertProperties, T = m.triVerts;
  let v = 0;
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t]! * 3, b = T[t + 1]! * 3, c = T[t + 2]! * 3;
    v += P[a]! * (P[b + 1]! * P[c + 2]! - P[b + 2]! * P[c + 1]!) - P[a + 1]! * (P[b]! * P[c + 2]! - P[b + 2]! * P[c]!) + P[a + 2]! * (P[b]! * P[c + 1]! - P[b + 1]! * P[c]!);
  }
  return Math.abs(v) / 6;
}
