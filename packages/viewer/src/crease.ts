// A part's triangles as a three.js geometry, for a part that names its own crease angle
// (`ViewerPart.crease`). A part that names none is built by mesh.ts, as it always was.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { stridedPositions } from './mesh';

/** A triangle whose height over its longest edge is under this (mm) is what a boolean leaves
 *  along an edge: far too thin to see, and its direction is rounding noise. */
const SLIVER_HEIGHT = 1e-3;

/** The geometry for a part's triangles, with normals split at edges of `crease` degrees and
 *  more: a part with a shallow ramp on a flat wall asks for an angle under the ramp's, so the
 *  wall is not shaded as part of one curve with it. A part's `uv` (2 floats a vertex, in vertex
 *  order) stays with its vertices. Three vertices a triangle, in the part's own triangle order. */
export function creasedGeometry(
  part: { positions: Float32Array; indices: Uint32Array; stride?: number; uv?: Float32Array },
  crease: number,
): THREE.BufferGeometry {
  const source = stridedPositions(part.positions, part.stride);
  const corners = part.indices.length;
  const positions = new Float32Array(corners * 3);
  const uv = part.uv ? new Float32Array(corners * 2) : null;
  for (let i = 0; i < corners; i++) {
    const v = part.indices[i]!;
    positions[i * 3] = source[v * 3]!;
    positions[i * 3 + 1] = source[v * 3 + 1]!;
    positions[i * 3 + 2] = source[v * 3 + 2]!;
    if (uv) {
      uv[i * 2] = part.uv![v * 2]!;
      uv[i * 2 + 1] = part.uv![v * 2 + 1]!;
    }
  }
  /* A sliver's normal points anywhere, and creasing averages it into every face it touches that
     happens to lie within the crease angle: at a low angle one hair of a triangle on the edge of
     a flat wall shades the whole wall as if it leaned. Closed to a point, it has no normal to
     give and draws what it drew before, nothing. The triangle stays in its place in the list. */
  for (let o = 0; o < positions.length; o += 9) {
    const ax = positions[o]!, ay = positions[o + 1]!, az = positions[o + 2]!;
    const ux = positions[o + 3]! - ax, uy = positions[o + 4]! - ay, uz = positions[o + 5]! - az;
    const vx = positions[o + 6]! - ax, vy = positions[o + 7]! - ay, vz = positions[o + 8]! - az;
    const twiceArea = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const longest = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(vx - ux, vy - uy, vz - uz));
    if (twiceArea < SLIVER_HEIGHT * longest) {
      positions[o + 3] = positions[o + 6] = ax;
      positions[o + 4] = positions[o + 7] = ay;
      positions[o + 5] = positions[o + 8] = az;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // Not indexed, so the normals are set on this geometry itself and it comes back.
  return toCreasedNormals(geo, (crease * Math.PI) / 180);
}
