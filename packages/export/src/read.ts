// Reading a model file: STL (binary and ASCII), OBJ and 3MF, as one triangle list in millimetres.
//
// The writers' other half, for a generator that starts from someone's model (the clicker's
// Model mode) or from a bundled asset (the MX switch). No DOM and no three.js, so it runs in a
// worker: fflate to unzip, and plain string scanning. Its own module, with no import but
// fflate, so a worker that reads models carries nothing else of this package.
//
// Colours, materials, UVs and object names are dropped: everything in the file is the shape.
import { strFromU8, unzipSync } from 'fflate';

export type ModelFormat = 'stl' | 'obj' | '3mf';

/** A model as one triangle list. */
export interface ModelMesh {
  /** xyz per vertex, millimetres. */
  positions: Float32Array;
  /** Three vertex indices per triangle. */
  indices: Uint32Array;
}

/** The format a file's name says it is, by its extension, or null. */
export function modelFormatOf(name: string): ModelFormat | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return ext === 'stl' || ext === 'obj' || ext === '3mf' ? ext : null;
}

/**
 * Read a model file: by its name's extension, or for a name without one, by its first bytes.
 *
 * Every coordinate is read as a double and scaled to millimetres (and placed, in a 3MF) before
 * it is rounded to a float once. Rounding first and scaling or placing after moves a vertex of a
 * file in any unit but millimetres, or of a part placed by a transform, by a unit in the last
 * place, and a solid made from it is no longer the same solid. A -0 in the file is kept where no
 * transform moves it. Each file of a 3MF is read in its own unit, and a placement in the unit of
 * the file that wrote it.
 *
 * STL and OBJ come back as written (an STL as a triangle soup, three vertices per triangle);
 * welding, repair and orientation are the caller's business. A file with no triangles throws,
 * with a sentence a person can read, and so does a binary STL whose size does not match the
 * triangle count in its header.
 */
export function readModel(bytes: Uint8Array | ArrayBuffer, name: string): ModelMesh {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const format = modelFormatOf(name) ?? sniff(data);
  if (format === '3mf') return read3mf(data);
  if (format === 'obj') return readObj(data);
  return readStl(data);
}

/** A name with no useful extension: a zip is a 3MF, a line starting "v " is an OBJ. */
function sniff(data: Uint8Array): ModelFormat {
  if (data[0] === 0x50 && data[1] === 0x4b) return '3mf';
  const text = new TextDecoder().decode(data.subarray(0, 512));
  if (/^\s*(#.*\n\s*)*(v|o|g|mtllib)\s/m.test(text) && !/^\s*solid\s/.test(text)) return 'obj';
  return 'stl';
}

/** Three vertex indices per triangle for a soup: 0, 1, 2, 3… */
function soupIndices(vertexCount: number): Uint32Array {
  const indices = new Uint32Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) indices[i] = i;
  return indices;
}

// ---------------------------------------------------------------------------------------- STL

function readStl(data: Uint8Array): ModelMesh {
  // A binary STL's size is fixed by its triangle count, and that is the only reliable test:
  // plenty of binary files begin their 80-byte header with "solid", and some ASCII writers
  // leave out the closing "endsolid".
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let damaged: string | null = null;
  if (data.byteLength >= 84) {
    const count = view.getUint32(80, true);
    const size = 84 + count * 50;
    if (size === data.byteLength) {
      if (count === 0) throw new Error('This STL has no triangles in it.');
      const positions = new Float32Array(count * 9);
      for (let t = 0; t < count; t++) {
        // 12 bytes of facet normal first: never trusted, the winding says which way is out.
        const at = 84 + t * 50 + 12;
        for (let k = 0; k < 9; k++) positions[t * 9 + k] = view.getFloat32(at + k * 4, true);
      }
      return { positions, indices: soupIndices(count * 3) };
    }
    // Not the size a binary STL of that count is, so it is read as text. Only if no triangle is
    // found there does a zero byte in the first 84 say what happened: a binary STL's count has
    // one (its top byte, below 16.7 million triangles), so it was a binary file that lost bytes
    // or gained some. Text can hold one too (a writer that pads its "solid" line with zeros), so
    // the zero byte never decides on its own.
    if (data.subarray(0, 84).includes(0)) {
      damaged = `This binary STL is damaged: its header gives ${count} triangles, which take ${size} bytes, but the file is ${data.byteLength} bytes.`;
    }
  }
  const text = new TextDecoder().decode(data);
  const coords: number[] = [];
  const vertex = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;
  for (let m = vertex.exec(text); m; m = vertex.exec(text)) coords.push(+m[1]!, +m[2]!, +m[3]!);
  coords.length -= coords.length % 9;
  if (!coords.length) throw new Error(damaged ?? 'This STL has no triangles in it.');
  return { positions: Float32Array.from(coords), indices: soupIndices(coords.length / 3) };
}

// ---------------------------------------------------------------------------------------- OBJ

function readObj(data: Uint8Array): ModelMesh {
  const text = new TextDecoder().decode(data);
  const coords: number[] = [];
  const triangles: number[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('v ')) {
      const p = line.split(/\s+/);
      coords.push(+p[1]!, +p[2]!, +p[3]!);
    } else if (line.startsWith('f ')) {
      const written = coords.length / 3;
      const corners: number[] = [];
      for (const token of line.split(/\s+/).slice(1)) {
        const v = parseInt(token, 10); // "7/2/5" is vertex 7
        if (!Number.isFinite(v) || v === 0) continue;
        corners.push(v > 0 ? v - 1 : written + v); // a negative index counts back from the last vertex
      }
      // A polygon, fanned from its first corner: right for the convex faces OBJ writers make.
      for (let i = 1; i + 1 < corners.length; i++) triangles.push(corners[0]!, corners[i]!, corners[i + 1]!);
    }
  }
  if (!triangles.length) throw new Error('This OBJ has no faces in it.');
  return { positions: Float32Array.from(coords), indices: Uint32Array.from(triangles) };
}

// ---------------------------------------------------------------------------------------- 3MF

const MM_PER_UNIT: Record<string, number> = {
  micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000,
};

/** A 3MF transform: twelve numbers, row-major 4x3, a point taken as [x y z 1] times it. */
type Transform = readonly number[];
const IDENTITY: Transform = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const isIdentity = (t: Transform) => t.every((v, i) => v === IDENTITY[i]);

function transformOf(attr: string | undefined): Transform {
  if (!attr) return IDENTITY;
  const n = attr.trim().split(/\s+/).map(Number);
  return n.length === 12 && n.every(Number.isFinite) ? n : IDENTITY;
}

/** `first`, then `then`: the transform that does both. */
function compose(first: Transform, then: Transform): Transform {
  const out: number[] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      let v = row === 3 ? then[9 + col]! : 0;
      for (let k = 0; k < 3; k++) v += first[row * 3 + k]! * then[k * 3 + col]!;
      out.push(v);
    }
  }
  return out;
}

interface Ref {
  id: string;
  /** The model file it lives in (the production extension's `p:path`), or null for this one. */
  path: string | null;
  transform: Transform;
}
interface ModelPart {
  /** Millimetres per unit of this file. */
  scale: number;
  /** Object id -> its vertices, as written (doubles), and its triangles. */
  meshes: Map<string, { coords: number[]; triangles: number[] }>;
  /** Object id -> the objects it is made of. */
  components: Map<string, Ref[]>;
  /** What the file builds. */
  items: Ref[];
}

/** An attribute of a tag's attribute text, by name, in double quotes or single: XML takes both. */
const ATTR = new Map<string, RegExp>();
function attrOf(tag: string, name: string): string | undefined {
  let re = ATTR.get(name);
  if (!re) ATTR.set(name, (re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)));
  const m = re.exec(tag);
  return m ? (m[1] ?? m[2]) : undefined;
}

function readModelPart(xml: string): ModelPart {
  const unit = (attrOf(/<model\b([^>]*)>/.exec(xml)?.[1] ?? '', 'unit') || 'millimeter').toLowerCase();
  const part: ModelPart = { scale: MM_PER_UNIT[unit] ?? 1, meshes: new Map(), components: new Map(), items: [] };
  const objects = /<object\b([^>]*)>([\s\S]*?)<\/object>/g;
  for (let m = objects.exec(xml); m; m = objects.exec(xml)) {
    const id = attrOf(m[1]!, 'id');
    if (id === undefined) continue;
    const body = m[2]!;
    if (/<mesh\b/.test(body)) {
      const coords: number[] = [];
      const vertices = /<vertex\b([^>]*)>/g;
      for (let v = vertices.exec(body); v; v = vertices.exec(body)) {
        coords.push(+(attrOf(v[1]!, 'x') ?? 0), +(attrOf(v[1]!, 'y') ?? 0), +(attrOf(v[1]!, 'z') ?? 0));
      }
      const triangles: number[] = [];
      const tris = /<triangle\b([^>]*)>/g;
      for (let t = tris.exec(body); t; t = tris.exec(body)) {
        triangles.push(+(attrOf(t[1]!, 'v1') ?? 0), +(attrOf(t[1]!, 'v2') ?? 0), +(attrOf(t[1]!, 'v3') ?? 0));
      }
      part.meshes.set(id, { coords, triangles });
    }
    const refs: Ref[] = [];
    const components = /<component\b([^>]*)>/g;
    for (let c = components.exec(body); c; c = components.exec(body)) {
      const of = attrOf(c[1]!, 'objectid');
      if (of !== undefined) refs.push({ id: of, path: attrOf(c[1]!, 'p:path') ?? null, transform: transformOf(attrOf(c[1]!, 'transform')) });
    }
    if (refs.length) part.components.set(id, refs);
  }
  const build = /<build\b[^>]*>([\s\S]*?)<\/build>/.exec(xml)?.[1] ?? '';
  const items = /<item\b([^>]*)>/g;
  for (let m = items.exec(build); m; m = items.exec(build)) {
    const id = attrOf(m[1]!, 'objectid');
    if (id !== undefined) part.items.push({ id, path: attrOf(m[1]!, 'p:path') ?? null, transform: transformOf(attrOf(m[1]!, 'transform')) });
  }
  return part;
}

function read3mf(data: Uint8Array): ModelMesh {
  let zip: Record<string, Uint8Array>;
  try {
    zip = unzipSync(data);
  } catch {
    throw new Error('This 3MF could not be opened — it is not a valid zip.');
  }
  const keyOf = (path: string) => path.replace(/^\//, '').toLowerCase();
  const parts = new Map<string, ModelPart>();
  for (const [path, entry] of Object.entries(zip)) {
    if (path.toLowerCase().endsWith('.model')) parts.set(keyOf(path), readModelPart(strFromU8(entry)));
  }
  // The root model is the one the package's relationships name; in practice that is always
  // 3D/3dmodel.model, and the first model found covers the rest.
  const root = parts.get('3d/3dmodel.model') ?? [...parts.values()][0];
  if (!root) throw new Error('This 3MF has no model in it.');

  const coords: number[] = [];
  const triangles: number[] = [];
  /** A transform written in one file's unit, in another's: its turn has no unit, its shift is a
   *  length. Between files of one unit it is the transform itself. */
  const inUnitOf = (t: Transform, from: ModelPart, to: ModelPart): Transform => {
    if (from.scale === to.scale) return t;
    const k = from.scale / to.scale;
    return [...t.slice(0, 9), t[9]! * k, t[10]! * k, t[11]! * k];
  };
  /** Emit object `id` of `file`, placed by `written`: a transform in the unit of `from`, the file
   *  that wrote it (the root for a build item, the object's owner for a component). */
  const emit = (from: ModelPart, file: string | null, id: string, written: Transform, depth: number) => {
    if (depth > 16) return; // a component cycle would never end
    const part = (file && parts.get(file)) || root;
    const t = inUnitOf(written, from, part);
    const mesh = part.meshes.get(id);
    if (mesh) {
      const first = coords.length / 3;
      const s = part.scale;
      const c = mesh.coords;
      if (isIdentity(t)) {
        for (let i = 0; i < c.length; i++) coords.push(c[i]! * s);
      } else {
        for (let i = 0; i < c.length; i += 3) {
          const x = c[i]!, y = c[i + 1]!, z = c[i + 2]!;
          coords.push(
            (x * t[0]! + y * t[3]! + z * t[6]! + t[9]!) * s,
            (x * t[1]! + y * t[4]! + z * t[7]! + t[10]!) * s,
            (x * t[2]! + y * t[5]! + z * t[8]! + t[11]!) * s,
          );
        }
      }
      for (const v of mesh.triangles) triangles.push(first + v);
    }
    for (const ref of part.components.get(id) ?? []) {
      emit(part, ref.path ? keyOf(ref.path) : file, ref.id, compose(ref.transform, t), depth + 1);
    }
  };
  const items = root.items.length ? root.items : [...root.meshes.keys()].map((id) => ({ id, path: null, transform: IDENTITY }));
  for (const item of items) emit(root, item.path ? keyOf(item.path) : null, item.id, item.transform, 0);
  if (!triangles.length) throw new Error('This 3MF has no triangles in it.');
  // The one rounding: everything above is in doubles.
  return { positions: Float32Array.from(coords), indices: Uint32Array.from(triangles) };
}

/**
 * Weld vertices that sit at exactly the same position — an STL is a triangle soup, three fresh
 * vertices per triangle, and a closed surface only exists once they are shared. Exact, not
 * epsilon: `Mesh.merge()` closes the near-misses afterwards, and an epsilon weld here would also
 * pinch together features that are merely close. Degenerate and non-finite triangles are dropped,
 * and unreferenced vertices are compacted out.
 */
export function weldMesh(pos: Float32Array, idx: Uint32Array): { positions: Float32Array; indices: Uint32Array; triangles: number } {
  const n = pos.length / 3;
  const bits = new Uint32Array(n * 3);
  const f = new Float32Array(1);
  const u = new Uint32Array(f.buffer);
  for (let i = 0; i < n * 3; i++) {
    f[0] = pos[i] === 0 ? 0 : pos[i]!; // -0 and +0 are one position
    bits[i] = u[0]!;
  }
  let size = 1;
  while (size < n * 2) size <<= 1;
  const table = new Int32Array(size).fill(-1);
  const remap = new Uint32Array(n);
  const outBits = new Uint32Array(n * 3);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const a = bits[i * 3]!;
    const b = bits[i * 3 + 1]!;
    const c = bits[i * 3 + 2]!;
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & (size - 1);
    for (;;) {
      const j = table[h]!;
      if (j < 0) {
        table[h] = count;
        outBits[count * 3] = a;
        outBits[count * 3 + 1] = b;
        outBits[count * 3 + 2] = c;
        remap[i] = count++;
        break;
      }
      if (outBits[j * 3] === a && outBits[j * 3 + 1] === b && outBits[j * 3 + 2] === c) {
        remap[i] = j;
        break;
      }
      h = (h + 1) & (size - 1);
    }
  }
  const positions = new Float32Array(new Uint32Array(outBits.buffer, 0, count * 3).slice().buffer);
  const finite = (v: number) =>
    Number.isFinite(positions[v * 3]) && Number.isFinite(positions[v * 3 + 1]) && Number.isFinite(positions[v * 3 + 2]);
  const tris = new Uint32Array(idx.length);
  let t = 0;
  for (let i = 0; i + 2 < idx.length; i += 3) {
    if (idx[i]! >= n || idx[i + 1]! >= n || idx[i + 2]! >= n) continue;
    const a = remap[idx[i]!]!;
    const b = remap[idx[i + 1]!]!;
    const c = remap[idx[i + 2]!]!;
    if (a === b || b === c || a === c) continue;
    if (!finite(a) || !finite(b) || !finite(c)) continue;
    tris[t++] = a;
    tris[t++] = b;
    tris[t++] = c;
  }
  // Keep only vertices a face still uses: `ofMesh` rejects a mesh for an unreferenced non-finite vertex.
  const keep = new Int32Array(count).fill(-1);
  let used = 0;
  for (let i = 0; i < t; i++) if (keep[tris[i]!]! < 0) keep[tris[i]!] = used++;
  const compact = new Float32Array(used * 3);
  for (let v = 0; v < count; v++) {
    const k = keep[v]!;
    if (k < 0) continue;
    compact[k * 3] = positions[v * 3]!;
    compact[k * 3 + 1] = positions[v * 3 + 1]!;
    compact[k * 3 + 2] = positions[v * 3 + 2]!;
  }
  for (let i = 0; i < t; i++) tris[i] = keep[tris[i]!]!;
  return { positions: compact, indices: tris.slice(0, t), triangles: t / 3 };
}

/** Signed volume of a closed triangle mesh; negative means wound inside-out. */
export function signedVolume(pos: Float32Array, idx: Uint32Array): number {
  let v = 0;
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = idx[i]! * 3;
    const b = idx[i + 1]! * 3;
    const c = idx[i + 2]! * 3;
    v += pos[a]! * (pos[b + 1]! * pos[c + 2]! - pos[b + 2]! * pos[c + 1]!)
      - pos[a + 1]! * (pos[b]! * pos[c + 2]! - pos[b + 2]! * pos[c]!)
      + pos[a + 2]! * (pos[b]! * pos[c + 1]! - pos[b + 1]! * pos[c]!);
  }
  return v / 6;
}

/** Reverse the winding of every triangle in place. */
export function flipAll(idx: Uint32Array): void {
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const t = idx[i + 1]!;
    idx[i + 1] = idx[i + 2]!;
    idx[i + 2] = t;
  }
}

/** Extent of a vertex list on each axis. */
export function vertexBounds(pos: Float32Array): [number, number, number] {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i]! < x0) x0 = pos[i]!; if (pos[i]! > x1) x1 = pos[i]!;
    if (pos[i + 1]! < y0) y0 = pos[i + 1]!; if (pos[i + 1]! > y1) y1 = pos[i + 1]!;
    if (pos[i + 2]! < z0) z0 = pos[i + 2]!; if (pos[i + 2]! > z1) z1 = pos[i + 2]!;
  }
  return pos.length ? [x1 - x0, y1 - y0, z1 - z0] : [0, 0, 0];
}

/** Make a Manifold, or null when the mesh is not a closed, consistently wound surface. */
export function manifoldFromMesh(wasm: any, positions: Float32Array, indices: Uint32Array): any | null {
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices });
  mesh.merge();
  let solid: any | null = null;
  try {
    solid = wasm.Manifold.ofMesh(mesh);
  } catch {
    return null;
  }
  if (solid.status() !== 'NoError' || solid.isEmpty()) {
    solid.delete();
    return null;
  }
  return solid;
}

/** Join shells that overlap, unless any part is a cavity (negative volume). */
export function unionShells(wasm: any, solid: any): any {
  const parts: any[] = solid.decompose();
  try {
    if (parts.length < 2) return solid;
    if (parts.some((p) => p.volume() <= 0)) return solid;
    return wasm.Manifold.union(parts);
  } finally {
    for (const p of parts) p.delete();
  }
}

/** Simplify a Manifold solid to `budget` triangles with the smallest tolerance that gets there. Consumes `solid`. */
export function simplifySolid(solid: any, budget: number, longest: number): any {
  const unit = longest / 60;
  let out = solid;
  for (const t of [0.02, 0.05, 0.1, 0.2, 0.4]) {
    const next = out.simplify(t * unit);
    out.delete();
    out = next;
    if (out.numTri() <= budget) break;
  }
  return out;
}
