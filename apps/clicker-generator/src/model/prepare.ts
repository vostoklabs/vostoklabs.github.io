// Turn a parsed file into the one solid every cut is made from.
//
//   weld → orient → validate → union overlapping shells → repair → simplify → set down
//
// Runs once per upload, in the worker. The result is cached there and every rebuild is a
// transform of it plus the cutter, so none of this is paid twice.
import { flipAll, manifoldFromMesh, signedVolume, simplifySolid, unionShells, vertexBounds, weldMesh, type ModelMesh } from '@vostok/export/read';
export { manifoldFromMesh as toManifold, signedVolume, weldMesh as weld };
import type { ModelInfo } from './types';
import { remeshByVoxels } from './repair';

type Wasm = any;
type Solid = any;

/** Triangles the cutters work on. Past this a rebuild stops feeling live: a boolean against the
 *  model costs 70–250 ms at 50–150k triangles in the worker and 1.5–3.9 s at a million,
 *  and a cut is three or four of them. */
export const TRIANGLE_BUDGET = 100_000;

export interface PreparedModel {
  solid: Solid;
  info: ModelInfo;
}

export function prepareModel(wasm: Wasm, raw: ModelMesh, name: string): PreparedModel {
  const notes: string[] = [];
  const fileTriangles = Math.floor(raw.indices.length / 3);
  const welded = weldMesh(raw.positions, raw.indices);
  if (welded.triangles < 4) throw new Error('This file has no solid in it.');

  // A closed mesh wound inside-out has a negative volume; flipping it is lossless.
  if (signedVolume(welded.positions, welded.indices) < 0) {
    flipAll(welded.indices);
    notes.push('The model was inside-out; it has been turned the right way.');
  }

  const longest = Math.max(...vertexBounds(welded.positions));
  if (!(longest > 0)) throw new Error('This model has no size.');

  let solid = manifoldFromMesh(wasm, welded.positions, welded.indices);
  if (solid) {
    // A huge upload is brought down before the shells are joined: the union's cost scales with
    // what it is given, and nothing it would join is finer than the simplify tolerance anyway.
    if (solid.numTri() > 2 * TRIANGLE_BUDGET) solid = simplifySolid(solid, 2 * TRIANGLE_BUDGET, longest);
    const merged = unionShells(wasm, solid);
    if (merged !== solid) {
      solid.delete();
      solid = merged;
      notes.push('Overlapping parts were joined into one solid.');
    }
  } else {
    solid = remeshByVoxels(wasm, welded.positions, welded.indices);
    notes.push('The model had holes or broken faces, so it was rebuilt as a closed solid. Tiny details may be softer.');
  }

  if (solid.numTri() > TRIANGLE_BUDGET) {
    solid = simplifySolid(solid, TRIANGLE_BUDGET, longest);
    notes.push(`Simplified from ${fileTriangles.toLocaleString('en')} to ${solid.numTri().toLocaleString('en')} triangles.`);
  }

  // Set it down: X/Y centred, bottom on Z 0.
  const bb = solid.boundingBox();
  const centred = solid.translate([-(bb.min[0] + bb.max[0]) / 2, -(bb.min[1] + bb.max[1]) / 2, -bb.min[2]]);
  solid.delete();

  return {
    solid: centred,
    info: {
      name,
      fileTriangles,
      triangles: centred.numTri(),
      sizeMm: [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]],
      notes,
    },
  };
}
