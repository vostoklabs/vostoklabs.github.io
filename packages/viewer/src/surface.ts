// A part's surface worked out ahead of the stage: crease-split normals and the shading of its own
// relief. Plain arrays in, plain arrays out, no three.js and no page, so a worker can do it beside
// the geometry it builds and hand the result over with the mesh (`ViewerPart.normals`); the stage
// then draws it as it is, with nothing to work out on the main thread.

/** How cavity shading (`cavityShade`) reads a surface: the passes of neighbour averaging that make
 *  the surface around each vertex, how far (mm) below or above it a vertex must lie for the full
 *  effect, that full effect (the share of the light taken away or added), and the bounds the
 *  result is held to. */
const CAVITY = { passes: 14, reach: 0.9, darken: 0.55, lighten: 0.18, min: 0.45, max: 1.18 } as const;

/**
 * A grey factor per vertex that shades a surface by its own relief: below 1 where a vertex lies
 * below the surface around it (a groove), above 1 where it stands above it (a crest), 1 on a
 * smooth surface. `xyz` holds 3 floats a vertex, in millimetres; `indices` the triangles.
 *
 * The surface around a vertex is a copy of the positions smoothed `CAVITY.passes` times, each
 * vertex moved to the average of the vertices it shares a triangle with; a vertex's depth is how
 * far that smoothed copy lies above it along its normal (area-weighted over its triangles). It
 * is read across shared vertices only: where triangles share none, nothing is shaded (every
 * factor is 1).
 */
export function cavityShade(xyz: Float32Array, indices: Uint32Array): Float32Array {
  const count = Math.floor(xyz.length / 3);
  const corners = indices.length - (indices.length % 3);
  const normal = new Float32Array(count * 3);

  // Neighbour rows, compressed: row v is ids[at[v] .. at[v + 1]). Each corner gives its vertex the
  // other two of its triangle, so first count them, then fill.
  const at = new Uint32Array(count + 1);
  for (let k = 0; k < corners; k++) at[indices[k]! + 1]! += 2;
  for (let v = 0; v < count; v++) at[v + 1]! += at[v]!;
  const ids = new Uint32Array(at[count]!);
  const fill = at.slice(0, count);
  for (let k = 0; k < corners; k += 3) {
    const a = indices[k]!, b = indices[k + 1]!, c = indices[k + 2]!;
    ids[fill[a]!++] = b;
    ids[fill[a]!++] = c;
    ids[fill[b]!++] = c;
    ids[fill[b]!++] = a;
    ids[fill[c]!++] = a;
    ids[fill[c]!++] = b;
    // A triangle's cross product is twice its area along its normal: summed, an area-weighted normal.
    const a3 = a * 3, b3 = b * 3, c3 = c * 3;
    const ux = xyz[b3]! - xyz[a3]!, uy = xyz[b3 + 1]! - xyz[a3 + 1]!, uz = xyz[b3 + 2]! - xyz[a3 + 2]!;
    const wx = xyz[c3]! - xyz[a3]!, wy = xyz[c3 + 1]! - xyz[a3 + 1]!, wz = xyz[c3 + 2]! - xyz[a3 + 2]!;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    normal[a3]! += nx;
    normal[a3 + 1]! += ny;
    normal[a3 + 2]! += nz;
    normal[b3]! += nx;
    normal[b3 + 1]! += ny;
    normal[b3 + 2]! += nz;
    normal[c3]! += nx;
    normal[c3 + 1]! += ny;
    normal[c3 + 2]! += nz;
  }
  // A neighbour across an edge came from both triangles on it: keep it once, each row packed down
  // in place (a row never ends past where it started).
  let packed = 0;
  for (let v = 0; v < count; v++) {
    const from = at[v]!, to = at[v + 1]!, first = packed;
    at[v] = first;
    for (let i = from; i < to; i++) {
      const u = ids[i]!;
      let seen = u === v;
      for (let j = first; j < packed && !seen; j++) seen = ids[j] === u;
      if (!seen) ids[packed++] = u;
    }
  }
  at[count] = packed;

  let src = xyz.slice(0, count * 3);
  let dst = new Float32Array(count * 3);
  for (let pass = 0; pass < CAVITY.passes; pass++) {
    for (let v = 0; v < count; v++) {
      const from = at[v]!, to = at[v + 1]!, v3 = v * 3;
      if (from === to) {
        dst[v3] = src[v3]!;
        dst[v3 + 1] = src[v3 + 1]!;
        dst[v3 + 2] = src[v3 + 2]!;
        continue;
      }
      let x = 0, y = 0, z = 0;
      for (let i = from; i < to; i++) {
        const u = ids[i]! * 3;
        x += src[u]!;
        y += src[u + 1]!;
        z += src[u + 2]!;
      }
      const share = 1 / (to - from);
      dst[v3] = x * share;
      dst[v3 + 1] = y * share;
      dst[v3 + 2] = z * share;
    }
    [src, dst] = [dst, src];
  }

  const factor = new Float32Array(count);
  for (let v = 0; v < count; v++) {
    const v3 = v * 3;
    const nx = normal[v3]!, ny = normal[v3 + 1]!, nz = normal[v3 + 2]!;
    const length = Math.hypot(nx, ny, nz);
    if (length === 0) {
      factor[v] = 1;
      continue;
    }
    // How far the surface around lies above the vertex: positive in a groove, negative on a crest.
    const depth = ((src[v3]! - xyz[v3]!) * nx + (src[v3 + 1]! - xyz[v3 + 1]!) * ny + (src[v3 + 2]! - xyz[v3 + 2]!) * nz) / length;
    const f = depth > 0
      ? 1 - CAVITY.darken * Math.min(depth / CAVITY.reach, 1)
      : 1 + CAVITY.lighten * Math.min(-depth / CAVITY.reach, 1);
    factor[v] = Math.min(CAVITY.max, Math.max(CAVITY.min, f));
  }
  return factor;
}

/** A part's surface, ready to draw: what `creasedSurface` gives and `ViewerPart` takes. */
export interface Surface {
  /** xyz, 3 floats a vertex. */
  positions: Float32Array;
  indices: Uint32Array;
  /** Unit normals, 3 floats a vertex. */
  normals: Float32Array;
  /** The relief's shading as a grey, 3 floats a vertex (the same three), multiplied into the
   *  part's colour: with `cavity` only. */
  shade?: Float32Array;
  /** 2 floats a vertex, when the part had them. */
  uv?: Float32Array;
}

export interface SurfaceOptions {
  /** Floats a vertex in the positions handed in, xyz first. Default 3. */
  stride?: number;
  /** Shade the surface by its own relief (`cavityShade`), as `ViewerPart.cavity` does. Default false. */
  cavity?: boolean;
  /** A picture's uv, 2 floats a vertex, kept with its vertices. */
  uv?: Float32Array;
  /** Faces meeting at this many degrees or more keep a hard edge. Default 35, the viewer's own. */
  creaseDeg?: number;
}

/**
 * A mesh's surface as the viewer draws it: domes and round walls smooth, hard edges (35 degrees
 * and more) crisp. Each vertex's corners take the average of the face normals round it that lie
 * within the crease angle of their own face, as the viewer's own path does; a vertex whose corners
 * come out alike stays one vertex, and one where an edge is hard is split into a vertex for each
 * side of it. Neighbours are found by index, so two vertices at one place that the triangles do
 * not share are two sides of a seam. With `cavity`, the grey of each vertex's relief.
 *
 * The arrays handed in are read, never changed or kept.
 */
export function creasedSurface(positions: Float32Array, indices: Uint32Array, opts: SurfaceOptions = {}): Surface {
  const stride = opts.stride ?? 3;
  const count = Math.floor(positions.length / stride);
  const xyz = new Float32Array(count * 3);
  for (let v = 0; v < count; v++) {
    xyz[v * 3] = positions[v * stride]!;
    xyz[v * 3 + 1] = positions[v * stride + 1]!;
    xyz[v * 3 + 2] = positions[v * stride + 2]!;
  }
  const tris = Math.floor(indices.length / 3);
  const creaseDot = Math.cos(((opts.creaseDeg ?? 35) * Math.PI) / 180);

  // Each face's unit normal, as three.js's crease works it out: (c - b) x (a - b).
  const face = new Float32Array(tris * 3);
  for (let f = 0; f < tris; f++) {
    const a = indices[f * 3]! * 3, b = indices[f * 3 + 1]! * 3, c = indices[f * 3 + 2]! * 3;
    const ux = xyz[c]! - xyz[b]!, uy = xyz[c + 1]! - xyz[b + 1]!, uz = xyz[c + 2]! - xyz[b + 2]!;
    const wx = xyz[a]! - xyz[b]!, wy = xyz[a + 1]! - xyz[b + 1]!, wz = xyz[a + 2]! - xyz[b + 2]!;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz);
    if (l > 0) {
      face[f * 3] = nx / l;
      face[f * 3 + 1] = ny / l;
      face[f * 3 + 2] = nz / l;
    }
  }

  // The faces round each vertex, compressed: vertex v's are faces[at[v] .. at[v + 1]), and the
  // corner each one has there.
  const at = new Uint32Array(count + 1);
  for (let k = 0; k < tris * 3; k++) at[indices[k]! + 1]!++;
  for (let v = 0; v < count; v++) at[v + 1]! += at[v]!;
  const faces = new Uint32Array(tris * 3);
  const fill = at.slice(0, count);
  for (let k = 0; k < tris * 3; k++) faces[fill[indices[k]!]!++] = k;

  // Each corner's normal, and the vertex it is drawn with: one per distinct normal at a vertex.
  const cornerVertex = new Uint32Array(tris * 3);
  const outN: number[] = [];
  const outFrom: number[] = [];
  for (let v = 0; v < count; v++) {
    const from = at[v]!, to = at[v + 1]!;
    const n = to - from;
    if (n === 0) continue;
    const first = outFrom.length;
    for (let i = 0; i < n; i++) {
      const fi = Math.floor(faces[from + i]! / 3) * 3;
      const fx = face[fi]!, fy = face[fi + 1]!, fz = face[fi + 2]!;
      let x = 0, y = 0, z = 0;
      for (let j = 0; j < n; j++) {
        const gj = Math.floor(faces[from + j]! / 3) * 3;
        const gx = face[gj]!, gy = face[gj + 1]!, gz = face[gj + 2]!;
        if (fx * gx + fy * gy + fz * gz > creaseDot) {
          x += gx;
          y += gy;
          z += gz;
        }
      }
      const l = Math.hypot(x, y, z) || 1;
      x /= l;
      y /= l;
      z /= l;
      // The same normal as a vertex already made for this one: drawn with it.
      let o = first;
      for (; o < outFrom.length; o++) if (outN[o * 3] === x && outN[o * 3 + 1] === y && outN[o * 3 + 2] === z) break;
      if (o === outFrom.length) {
        outFrom.push(v);
        outN.push(x, y, z);
      }
      cornerVertex[faces[from + i]!] = o;
    }
  }

  const made = outFrom.length;
  const out: Surface = { positions: new Float32Array(made * 3), indices: cornerVertex, normals: new Float32Array(outN) };
  const shade = opts.cavity ? cavityShade(xyz, indices) : null;
  if (shade) out.shade = new Float32Array(made * 3);
  if (opts.uv) out.uv = new Float32Array(made * 2);
  for (let o = 0; o < made; o++) {
    const v = outFrom[o]!;
    out.positions[o * 3] = xyz[v * 3]!;
    out.positions[o * 3 + 1] = xyz[v * 3 + 1]!;
    out.positions[o * 3 + 2] = xyz[v * 3 + 2]!;
    if (shade) out.shade![o * 3] = out.shade![o * 3 + 1] = out.shade![o * 3 + 2] = shade[v]!;
    if (opts.uv) {
      out.uv![o * 2] = opts.uv[v * 2]!;
      out.uv![o * 2 + 1] = opts.uv[v * 2 + 1]!;
    }
  }
  return out;
}

/** A surface's arrays, for a worker's transfer list: they move rather than being copied. */
export function surfaceBuffers(s: Surface): ArrayBuffer[] {
  return [s.positions, s.indices, s.normals, ...(s.shade ? [s.shade] : []), ...(s.uv ? [s.uv] : [])].map((a) => a.buffer as ArrayBuffer);
}
