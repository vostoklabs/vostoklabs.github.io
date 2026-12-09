// A model file made into one solid that hooks can be grown onto: weld, turn the right way out,
// join overlapping shells, simplify. Runs once per file, in the worker.
//
// Adapted from the clicker's Model mode (apps/clicker-generator/src/model/prepare.ts). One named
// difference: a mesh with holes is refused rather than rebuilt by voxels, because the rebuild
// leaves no face flat, and a flat side is what the hooks go on. The model stays where its file
// put it: which way it hangs is decided per build (`orient.ts`).
import { flipAll, manifoldFromMesh, signedVolume, simplifySolid, unionShells, vertexBounds, weldMesh, type ModelMesh } from '@vostok/export/read';
export { signedVolume, weldMesh as weld };

type Wasm = any;
type Solid = any;

/** Triangles a rebuild works on: each one is two booleans against the model, and past this a
 *  click on a hook stops feeling live. */
export const TRIANGLE_BUDGET = 100_000;

/** What the customer is told about their file. */
export interface ModelInfo {
  name: string;
  triangles: number;
  /** Size as it was drawn, mm. */
  size: [number, number, number];
  /** What was done to it on the way in, in a sentence each. */
  notes: string[];
}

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
    notes.push('It was inside-out, and has been turned the right way.');
  }
  const longest = Math.max(...vertexBounds(welded.positions));
  if (!(longest > 0)) throw new Error('This model has no size.');

  let solid = manifoldFromMesh(wasm, welded.positions, welded.indices);
  if (!solid) throw new Error('This model has holes or broken faces. Repair it in your slicer, then bring it again.');
  if (solid.numTri() > 2 * TRIANGLE_BUDGET) solid = simplifySolid(solid, 2 * TRIANGLE_BUDGET, longest);
  const merged = unionShells(wasm, solid);
  if (merged !== solid) {
    solid.delete();
    solid = merged;
    notes.push('Overlapping parts were joined into one solid.');
  }
  if (solid.numTri() > TRIANGLE_BUDGET) {
    solid = simplifySolid(solid, TRIANGLE_BUDGET, longest);
    notes.push(`Simplified from ${fileTriangles.toLocaleString('en')} to ${solid.numTri().toLocaleString('en')} triangles.`);
  }
  const bb = solid.boundingBox();
  return {
    solid,
    info: { name, triangles: solid.numTri(), size: [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]], notes },
  };
}
