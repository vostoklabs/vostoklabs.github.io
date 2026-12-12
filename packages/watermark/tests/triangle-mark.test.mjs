// The triangle watermark held to what it promises: the marked mesh is the same closed shape (every
// edge has its twin, the volume and the face's area are unchanged, Manifold accepts it), the V
// lies in the face and faces the same way, and the same seed gives the same V forever.
//
// Run: node packages/watermark/tests/triangle-mark.test.mjs   (esbuild bundles the TS source).
// Part of `pnpm --filter @vostok/watermark test`, so CI runs it.
import { build } from 'esbuild';
import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)).split('\\').join('/');
const tmp = `${here}.cache`;
mkdirSync(tmp, { recursive: true });
const outfile = `${tmp}/triangle-mark-${process.pid}.mjs`;
process.on('exit', () => rmSync(outfile, { force: true }));
await build({ entryPoints: [`${here}../src/index.ts`], outfile, bundle: true, platform: 'node', format: 'esm', logLevel: 'error' });
const W = await import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);

// The npm manifold, through the link pnpm makes for @vostok/laser, which depends on it. Never the
// store folder by name: its name carries a hash that differs from one install to the next.
const Module = (await import(pathToFileURL(`${here}../../laser/node_modules/manifold-3d/manifold.js`).href)).default;
const wasm = await Module();
wasm.setup();
const triangulate = (polys, eps) => wasm.triangulate(polys, eps);

let pass = 0;
const fails = [];
const check = (name, ok, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

// A box by hand, so the input never depends on a library: 8 corners, 12 outward triangles.
function boxMesh(x, y, z) {
  const v = [0, 0, 0, x, 0, 0, x, y, 0, 0, y, 0, 0, 0, z, x, 0, z, x, y, z, 0, y, z];
  const t = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  return { vertProperties: Float32Array.from(v), triVerts: Uint32Array.from(t) };
}

function meshOf(m) {
  const g = m.getMesh();
  const P = new Float32Array((g.vertProperties.length / g.numProp) * 3);
  for (let i = 0, j = 0; i < g.vertProperties.length; i += g.numProp, j += 3) P.set(g.vertProperties.subarray(i, i + 3), j);
  return { vertProperties: P, triVerts: Uint32Array.from(g.triVerts) };
}

const key = (P, i) => `${P[3 * i]},${P[3 * i + 1]},${P[3 * i + 2]}`;
/** Every edge, by position, has exactly one twin running the other way. */
function closed({ vertProperties: P, triVerts: T }) {
  const count = new Map();
  for (let t = 0; t < T.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const e = `${key(P, T[t + k])}|${key(P, T[t + ((k + 1) % 3)])}`;
      count.set(e, (count.get(e) ?? 0) + 1);
    }
  }
  for (const [e, c] of count) {
    const [a, b] = e.split('|');
    if (c !== 1 || count.get(`${b}|${a}`) !== 1) return false;
  }
  return true;
}
function volume({ vertProperties: P, triVerts: T }) {
  let v = 0;
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, c] = [T[t], T[t + 1], T[t + 2]].map((i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]);
    v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return v / 6;
}
/** The triangles with all corners at height z, and their summed normal z (signed area). */
function faceAt({ vertProperties: P, triVerts: T }, z) {
  let tris = 0, area = 0, flipped = 0;
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, c] = [T[t], T[t + 1], T[t + 2]].map((i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]);
    if ([a, b, c].some((p) => Math.abs(p[2] - z) > 1e-4)) continue;
    const nz = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    tris++;
    area += nz;
    if (Math.sign(nz) !== Math.sign(area)) flipped++;
  }
  return { tris, area, flipped };
}
function manifoldAccepts(mesh) {
  try {
    const m = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: mesh.vertProperties, triVerts: mesh.triVerts }));
    const ok = m.status() === 'NoError' && !m.isEmpty();
    const vol = m.volume();
    m.delete();
    return { ok, vol };
  } catch (e) {
    return { ok: false, vol: NaN, err: String(e) };
  }
}
/** FNV-1a over numbers: a short fingerprint of an index list. */
function fnv(list) {
  let h = 0x811c9dc5;
  for (const x of list) {
    h ^= x;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

// --- A plain box, marked on the face on the bed ----------------------------------------------
const box = boxMesh(40, 30, 10);
const marked = W.triangleMark(box, { triangulate, seed: 'test-seed' });
check('a 40 × 30 mm bottom takes a 16 mm V', marked !== null && marked.width === 16, marked && `width ${marked.width}`);
check('the marked mesh is closed: every edge has its twin', closed(marked));
check('the volume is unchanged', Math.abs(volume(marked) - volume(box)) < 1e-3, `${volume(marked)} vs ${volume(box)}`);
const bottom = faceAt(marked, 0);
check('the bottom keeps its area and every triangle faces down', Math.abs(bottom.area + 1200) < 1e-3 && bottom.flipped === 0, JSON.stringify(bottom));
check('the bottom is now hundreds of triangles, not 2', bottom.tris > 1000 && marked.cells > 1000, `${bottom.tris} on the face, ${marked.cells} in the V`);
check('nothing but the bottom changed', faceAt(marked, 10).tris === 2 && marked.triVerts.length / 3 - bottom.tris === 10);
const acc = manifoldAccepts(marked);
check('Manifold accepts the marked mesh, at the same volume', acc.ok && Math.abs(acc.vol - 12000) < 1e-2, JSON.stringify(acc));
check('the input is left as it was', box.triVerts.length === 36 && box.vertProperties.length === 24);

// --- The seed ---------------------------------------------------------------------------------
const again = W.triangleMark(box, { triangulate, seed: 'test-seed' });
check('the same seed gives the same mesh', Buffer.compare(Buffer.from(again.triVerts.buffer), Buffer.from(marked.triVerts.buffer)) === 0 && Buffer.compare(Buffer.from(again.vertProperties.buffer), Buffer.from(marked.vertProperties.buffer)) === 0);
const other = W.triangleMark(box, { triangulate, seed: 'other-seed' });
const vOf = (m) => Array.from(m.triVerts.subarray(m.triVerts.length - m.cells * 3));
check('another seed gives the same points but other diagonals', Buffer.compare(Buffer.from(other.vertProperties.buffer), Buffer.from(marked.vertProperties.buffer)) === 0 && fnv(vOf(other)) !== fnv(vOf(marked)));
// The V's cells are this code's alone (no library splits them): frozen, so a change to the logo,
// the cell order or the draws fails here instead of quietly giving new files another pattern.
const FROZEN_V = '6a214509';
check('the V\'s cells for a seed are what they have always been', fnv(vOf(marked)) === FROZEN_V, fnv(vOf(marked)));

// --- No room ------------------------------------------------------------------------------------
check('a 6 mm cube has no room for an 8 mm V: null', W.triangleMark(boxMesh(6, 6, 6), { triangulate, seed: 's', width: 16, minWidth: 8 }) === null);
const small = W.triangleMark(boxMesh(18, 18, 5), { triangulate, seed: 's', width: 16 });
check('an 18 mm bottom takes a smaller V', small !== null && small.width < 16 && small.width >= 8 && closed(small), small && `width ${small.width.toFixed(2)}`);

// --- A face Manifold made, with a hole in its middle ----------------------------------------------
const plate = wasm.Manifold.cube([60, 40, 3]).translate([-30, -20, 0]);
const hole = wasm.Manifold.cylinder(10, 5, 5, 48).translate([0, 0, -2]);
const holed = plate.subtract(hole);
const holedMesh = meshOf(holed);
plate.delete(); hole.delete(); holed.delete();
check('the V will not sit over a hole: null', W.triangleMark(holedMesh, { triangulate, seed: 's', width: 14, minWidth: 12 }) === null);
const beside = W.triangleMark(holedMesh, { triangulate, seed: 's', width: 14, center: [-18, 0, 0] });
check('beside the hole it fits, and the mesh stays closed', beside !== null && closed(beside) && Math.abs(volume(beside) - volume(holedMesh)) < 1e-3);
check('Manifold accepts it', beside !== null && manifoldAccepts(beside).ok);

// --- Another face -------------------------------------------------------------------------------
const top = W.triangleMark(box, { triangulate, seed: 's', normal: [0, 0, 1] });
const topFace = top && faceAt(top, 10);
check('normal +z marks the top instead, facing up', top !== null && closed(top) && topFace.area > 1199.99 && topFace.flipped === 0 && faceAt(top, 0).tris === 2);

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
