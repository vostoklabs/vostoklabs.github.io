// The export watermark held to what it promises: the void goes in the biggest part with room for
// it, as a real closed cavity 0.01 mm across with its plastic all round; the V goes in the face on
// the bed; a part too thin for the void still gets the V; the same seed gives the same file; an
// empty seed changes nothing. With @vostok/manifold's carveSphere and triangulate, as the apps
// call it.
//
// Run: node packages/watermark/tests/export-mark.test.mjs   (esbuild bundles the TS source).
// Part of `pnpm --filter @vostok/watermark test`, so CI runs it.
import { build } from 'esbuild';
import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)).split('\\').join('/');
const tmp = `${here}.cache`;
mkdirSync(tmp, { recursive: true });
async function load(entry, name) {
  const outfile = `${tmp}/${name}-${process.pid}.mjs`;
  process.on('exit', () => rmSync(outfile, { force: true }));
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'esm', logLevel: 'error' });
  return import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);
}
const W = await load(`${here}../src/index.ts`, 'export-mark');
const M = await load(`${here}../../manifold/src/index.ts`, 'export-mark-manifold');

// The npm manifold, through the link pnpm makes for @vostok/laser, which depends on it.
const Module = (await import(pathToFileURL(`${here}../../laser/node_modules/manifold-3d/manifold.js`).href)).default;
const wasm = await Module();
wasm.setup();
const { Manifold } = wasm;

let pass = 0;
const fails = [];
const check = (name, ok, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

const meshOf = (solid) => {
  const g = solid.getMesh();
  const P = new Float32Array((g.vertProperties.length / g.numProp) * 3);
  for (let i = 0, j = 0; i < g.vertProperties.length; i += g.numProp, j += 3) P.set(g.vertProperties.subarray(i, i + 3), j);
  solid.delete();
  return { vertProperties: P, triVerts: Uint32Array.from(g.triVerts) };
};
const box = (x0, y0, z0, x1, y1, z1) => meshOf(Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]));
const tools = (seed) => ({
  seed,
  triangulate: (rings, eps) => M.triangulate(wasm, rings, eps),
  carve: (mesh, v) => M.carveSphere(wasm, mesh, [v.x, v.y, v.z], v.d),
});
const same = (a, b) => a.vertProperties.length === b.vertProperties.length && a.triVerts.length === b.triVerts.length && a.vertProperties.every((x, i) => x === b.vertProperties[i]) && a.triVerts.every((x, i) => x === b.triVerts[i]);
const closes = (mesh) => {
  try {
    const s = M.solidFromMesh(wasm, { numProp: 3, ...mesh });
    const g = s.genus();
    s.delete();
    return { ok: true, genus: g };
  } catch {
    return { ok: false };
  }
};

// A thin plate (1.2 mm: no room for 0.8 mm of plastic round a void) listed first, and a block.
const plate = box(40, 0, 0, 100, 60, 1.2);
const block = box(0, 0, 0, 30, 30, 20);
const marked = W.markExport([plate, block], tools('test-seed'));

check('the void goes in the block, the part with room for it', marked.voidIn === 1, `voidIn ${marked.voidIn}`);
check('the V goes in the biggest part with a face on the bed', marked.vIn === 1, `vIn ${marked.vIn}`);
check('the plate, marked by neither, is the very object given', marked.meshes[0] === plate);

{
  const m = marked.meshes[1];
  const c = closes(m);
  check('the marked block is closed, with one cavity inside (genus -1)', c.ok && c.genus === -1, c.ok ? `genus ${c.genus}` : 'did not close');
  // The void is a closed sphere: its points sit 0.005 mm from a centre at least 0.8 mm inside.
  const P = m.vertProperties;
  const inner = [];
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2];
    if (x > 0.5 && x < 29.5 && y > 0.5 && y < 29.5 && z > 0.5 && z < 19.5) inner.push([x, y, z]);
  }
  const c0 = inner.reduce((a, p) => [a[0] + p[0] / inner.length, a[1] + p[1] / inner.length, a[2] + p[2] / inner.length], [0, 0, 0]);
  const r = inner.map((p) => Math.hypot(p[0] - c0[0], p[1] - c0[1], p[2] - c0[2]));
  check('the void is a sphere 0.01 mm across', inner.length >= 6 && r.every((x) => Math.abs(x - 0.005) < 0.001), `${inner.length} points, r ${Math.min(...r).toFixed(4)}–${Math.max(...r).toFixed(4)} mm`);
  const cover = Math.min(c0[0], 30 - c0[0], c0[1], 30 - c0[1], c0[2], 20 - c0[2]) - 0.005;
  check('the void has at least 0.8 mm of plastic on every side', cover >= 0.8, `${cover.toFixed(2)} mm`);
  // The V: new triangles in the face on the bed, none of them anywhere else.
  const T = m.triVerts;
  let bed = 0;
  for (let t = 0; t < T.length; t += 3) if ([0, 1, 2].every((k) => Math.abs(P[T[t + k] * 3 + 2]) < 1e-6)) bed++;
  check('the face on the bed is drawn in many small triangles', bed > 100, `${bed} triangles at z = 0, 2 before`);
}

const again = W.markExport([plate, block], tools('test-seed'));
check('the same seed gives the same file', same(again.meshes[1], marked.meshes[1]));
const other = W.markExport([plate, block], tools('other-seed'));
check('another seed gives another file', !same(other.meshes[1], marked.meshes[1]));

const off = W.markExport([plate, block], tools(''));
check('an empty seed marks nothing', off.voidIn === -1 && off.vIn === -1 && off.meshes[0] === plate && off.meshes[1] === block);

// Only the plate: no void, the V all the same.
const thin = W.markExport([plate], tools('test-seed'));
check('a part too thin for the void gets no void', thin.voidIn === -1);
check('… and still gets the V', thin.vIn === 0 && closes(thin.meshes[0]).ok);

// A narrow bed (a 7 mm bar, too narrow for the box's 8 mm V): a small V in finer cells.
const bar = box(0, 0, 0, 60, 7, 6);
const narrow = W.markExport([bar], tools('test-seed'));
check('a 7 mm wide bed still gets a V, a small one', narrow.vIn === 0 && narrow.meshes[0].triVerts.length > bar.triVerts.length * 20 && closes(narrow.meshes[0]).ok, `${narrow.meshes[0].triVerts.length / 3} triangles`);

// A part that does not close: no void and no throw, the file still goes out.
const open = { vertProperties: block.vertProperties, triVerts: block.triVerts.slice(0, block.triVerts.length - 3) };
let threw = false;
let broken;
try {
  broken = W.markExport([open], tools('test-seed'));
} catch {
  threw = true;
}
check('a mesh that does not close is left without a void, never a throw', !threw && broken.voidIn === -1);

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log('Failed:\n  ' + fails.join('\n  '));
  process.exit(1);
}
