// Normals for the picture of a mesh. A corner takes the average of the faces round it that lie
// within the crease angle, each weighted by its size: a big flat face next to a rounded edge then
// stays flat to the eye, which an even average does not give.
export interface Surface {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
}

export function smoothSurface(positions: Float32Array, indices: Uint32Array, creaseDeg = 35): Surface {
  const nt = indices.length / 3;
  const face = new Float32Array(nt * 3); // length = twice the area
  for (let t = 0; t < nt; t++) {
    const a = indices[t * 3]! * 3;
    const b = indices[t * 3 + 1]! * 3;
    const c = indices[t * 3 + 2]! * 3;
    const ux = positions[b]! - positions[a]!, uy = positions[b + 1]! - positions[a + 1]!, uz = positions[b + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!, vy = positions[c + 1]! - positions[a + 1]!, vz = positions[c + 2]! - positions[a + 2]!;
    face[t * 3] = uy * vz - uz * vy;
    face[t * 3 + 1] = uz * vx - ux * vz;
    face[t * 3 + 2] = ux * vy - uy * vx;
  }
  const len = new Float32Array(nt);
  for (let t = 0; t < nt; t++) len[t] = Math.hypot(face[t * 3]!, face[t * 3 + 1]!, face[t * 3 + 2]!) || 1e-12;
  const nv = positions.length / 3;
  const start = new Uint32Array(nv + 1);
  for (const v of indices) start[v + 1]!++;
  for (let v = 0; v < nv; v++) start[v + 1]! += start[v]!;
  const fill = start.slice();
  const round = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) round[fill[indices[i]!]!++] = Math.floor(i / 3);
  const cos = Math.cos((creaseDeg * Math.PI) / 180);
  const pos: number[] = [];
  const nor: number[] = [];
  const out = new Uint32Array(indices.length);
  const seen = new Map<string, number>();
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i]!;
    const t = Math.floor(i / 3);
    let x = 0, y = 0, z = 0;
    for (let n = start[v]!; n < start[v + 1]!; n++) {
      const o = round[n]!;
      const d = (face[t * 3]! * face[o * 3]! + face[t * 3 + 1]! * face[o * 3 + 1]! + face[t * 3 + 2]! * face[o * 3 + 2]!) / (len[t]! * len[o]!);
      if (d < cos) continue;
      x += face[o * 3]!; y += face[o * 3 + 1]!; z += face[o * 3 + 2]!;
    }
    const l = Math.hypot(x, y, z) || 1;
    x /= l; y /= l; z /= l;
    const key = `${v},${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`;
    let at = seen.get(key);
    if (at === undefined) {
      at = pos.length / 3;
      seen.set(key, at);
      pos.push(positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!);
      nor.push(x, y, z);
    }
    out[i] = at;
  }
  return { positions: Float32Array.from(pos), normals: Float32Array.from(nor), indices: out };
}
