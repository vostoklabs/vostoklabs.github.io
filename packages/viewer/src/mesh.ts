// A part's triangles as a three.js geometry: the one place the viewer turns a mesh it is handed
// into something it draws. Apart from the renderer, so node can test it (tests/).
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { cavityShade } from './surface';

/** The relief's shading, worked out in ./surface (no three there, so a worker can run it). */
export { cavityShade };

/** xyz alone from vertices that carry `stride` floats each, xyz first (a manifold mesh's
 *  `numProp`). At 3 the array itself comes back, not a copy. */
export function stridedPositions(positions: Float32Array, stride = 3): Float32Array {
  if (stride === 3) return positions;
  const count = Math.floor(positions.length / stride);
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    out[i * 3] = positions[i * stride]!;
    out[i * 3 + 1] = positions[i * stride + 1]!;
    out[i * 3 + 2] = positions[i * stride + 2]!;
  }
  return out;
}

/** The geometry for a part's triangles, with crease-split normals: domes and round walls stay
 *  smooth, hard edges (35 degrees and more) stay crisp. A part's `uv` (2 floats a vertex, in
 *  vertex order) stays with its vertices. With `cavity`, the grey factors of its relief
 *  (`cavityShade`) go in a `color` attribute, for a material drawn with `vertexColors`.
 *
 *  With `normals` (a surface worked out ahead, `creasedSurface`), the triangles are drawn as they
 *  are with those normals and `shade` as the `color` attribute: no crease and no shading here,
 *  and `cavity` is not read. */
export function partGeometry(part: { positions: Float32Array; indices: Uint32Array; stride?: number; uv?: Float32Array; cavity?: boolean; normals?: Float32Array; shade?: Float32Array }): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const xyz = stridedPositions(part.positions, part.stride);
  geo.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  if (part.normals) {
    // Worked out ahead (`creasedSurface`, in a worker): drawn as they are, nothing creased here.
    geo.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3));
    if (part.uv) geo.setAttribute('uv', new THREE.BufferAttribute(part.uv, 2));
    if (part.shade) geo.setAttribute('color', new THREE.BufferAttribute(part.shade, 3));
    geo.setIndex(new THREE.BufferAttribute(part.indices, 1));
    return geo;
  }
  // Before the normals are creased: that splits every attribute by the same indices.
  if (part.uv) geo.setAttribute('uv', new THREE.BufferAttribute(part.uv, 2));
  if (part.cavity) {
    const factor = cavityShade(xyz, part.indices);
    const grey = new Float32Array(factor.length * 3);
    for (let v = 0; v < factor.length; v++) grey[v * 3] = grey[v * 3 + 1] = grey[v * 3 + 2] = factor[v]!;
    geo.setAttribute('color', new THREE.BufferAttribute(grey, 3));
  }
  geo.setIndex(new THREE.BufferAttribute(part.indices, 1));
  const creased = toCreasedNormals(geo, (35 * Math.PI) / 180);
  geo.dispose();
  return creased;
}
