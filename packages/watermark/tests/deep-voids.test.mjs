// The deep voids held to what they promise: every void has the plastic it asks for on every side
// (measured here from the shape itself, not from what the search reports), the voids keep their
// gap, a wall too thin for one gets none, and the same mesh and seed give the same voids forever.
//
// Run: node packages/watermark/tests/deep-voids.test.mjs   (esbuild bundles the TS source).
// Part of `pnpm --filter @vostok/watermark test`, so CI runs it.
import { build } from 'esbuild';
import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)).split('\\').join('/');
const tmp = `${here}.cache`;
mkdirSync(tmp, { recursive: true });
const outfile = `${tmp}/deep-voids-${process.pid}.mjs`;
process.on('exit', () => rmSync(outfile, { force: true }));
await build({ entryPoints: [`${here}../src/index.ts`], outfile, bundle: true, platform: 'node', format: 'esm', logLevel: 'error' });
const W = await import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);

// The npm manifold, through the link pnpm makes for @vostok/laser, which depends on it. Never the
// store folder by name: its name carries a hash that differs from one install to the next.
const Module = (await import(pathToFileURL(`${here}../../laser/node_modules/manifold-3d/manifold.js`).href)).default;
const wasm = await Module();
wasm.setup();
const { Manifold } = wasm;

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) pass++;
  else {
    fail++;
    console.error(`FAIL ${msg}`);
  }
};

const meshOf = (solid) => {
  const m = solid.getMesh();
  const verts = new Float32Array((m.vertProperties.length / m.numProp) * 3);
  for (let i = 0, j = 0; i < m.vertProperties.length; i += m.numProp, j += 3) {
    verts[j] = m.vertProperties[i];
    verts[j + 1] = m.vertProperties[i + 1];
    verts[j + 2] = m.vertProperties[i + 2];
  }
  return { vertProperties: verts, triVerts: Uint32Array.from(m.triVerts) };
};
const box = (x0, y0, z0, x1, y1, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
// Plastic round a point of an axis-aligned block, from the block's own faces.
const coverInBlock = (v, [x0, y0, z0, x1, y1, z1]) => Math.min(v.x - x0, x1 - v.x, v.y - y0, y1 - v.y, v.z - z0, z1 - v.z) - v.d / 2;
const spec = { count: 6, d: 0.3, shell: 0.8, minGap: 6 };
const gapsOk = (voids, gap) => voids.every((a, i) => voids.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) >= gap));

// A solid block: six voids, each with at least the shell all round, and deep: the thickest place
// of a block is its middle.
const cube = [0, 0, 0, 30, 30, 30];
const cubeMesh = meshOf(box(...cube));
const inCube = W.deepVoids(cubeMesh, 'test-seed', spec);
ok(inCube.length === 6, `solid block: six voids (got ${inCube.length})`);
ok(inCube.every((v) => coverInBlock(v, cube) >= spec.shell - 1e-6), `solid block: every void has ${spec.shell} mm of plastic all round`);
ok(inCube.every((v) => Math.abs(v.clearance - (coverInBlock(v, cube) + v.d / 2)) < 1e-4), 'solid block: each clearance reported is the real one');
ok(inCube.every((v) => coverInBlock(v, cube) > 10), `solid block: each void sits deep in the middle (${inCube.map((v) => coverInBlock(v, cube).toFixed(1)).join(', ')} mm)`);
ok(gapsOk(inCube, spec.minGap), `solid block: voids ${spec.minGap} mm apart`);
ok(inCube.every((v) => v.d === spec.d), 'solid block: each void has the asked diameter');

// The same mesh and seed: the same voids; another seed, others; an empty seed, none (that tier is off).
const again = W.deepVoids(cubeMesh, 'test-seed', spec);
ok(JSON.stringify(again) === JSON.stringify(inCube), 'same mesh and seed: the same voids');
const other = W.deepVoids(cubeMesh, 'other-seed', spec);
ok(JSON.stringify(other) !== JSON.stringify(inCube), 'another seed: other voids');
ok(W.deepVoids(cubeMesh, '', spec).length === 0, 'empty seed: no voids');

// A second tier keeps its gap from the first.
const second = W.deepVoids(cubeMesh, 'second-tier', { ...spec, avoid: inCube });
ok(second.length > 0 && gapsOk([...inCube, ...second], spec.minGap), 'second tier: keeps the gap from the first');

// A 2.4 mm slab: the voids sit in its middle, 1.2 mm from both faces, to within a grid step.
const slab = [0, 0, 0, 60, 60, 2.4];
const inSlab = W.deepVoids(meshOf(box(...slab)), 'test-seed', spec);
ok(inSlab.length === 6, `2.4 mm slab: six voids (got ${inSlab.length})`);
ok(inSlab.every((v) => Math.abs(v.z - 1.2) <= 0.25), `2.4 mm slab: every void in the middle (z ${inSlab.map((v) => v.z.toFixed(2)).join(', ')})`);
ok(inSlab.every((v) => coverInBlock(v, slab) >= spec.shell - 1e-6), `2.4 mm slab: every void has ${spec.shell} mm of plastic all round`);

// The thickest plastic first: a slab with a block on it gives its voids to the block, and the
// slab's middle only when the block has no room left.
const floor = box(0, 0, 0, 80, 80, 2.4).add(box(60, 60, 0, 72, 72, 12));
const floorMesh = meshOf(floor);
const inBlock = (v) => v.x > 60 && v.x < 72 && v.y > 60 && v.y < 72 && v.z > 2.4;
const two = W.deepVoids(floorMesh, 'test-seed', { ...spec, count: 2 });
ok(two.length === 2 && two.every(inBlock), `slab and block: the first voids go in the block (${two.map((v) => [v.x, v.y, v.z].map((c) => c.toFixed(1)).join(',')).join(' ')})`);
// One void goes in the thickest place whatever the seed, even when that place is a small part of
// a big thin model.
const post = box(0, 0, 0, 160, 120, 2.4).add(box(130, 20, 0, 137, 27, 9));
const postMesh = meshOf(post);
const onPost = Array.from({ length: 10 }, (_, k) => W.deepVoids(postMesh, `seed-${k}`, { ...spec, count: 1 })[0]);
ok(onPost.every((v) => v && v.x > 130 && v.x < 137 && v.y > 20 && v.y < 27 && v.z > 2.4), `thin slab, small thick post: the one void is in the post for every seed (${onPost.map((v) => v && [v.x, v.y, v.z].map((c) => c.toFixed(1)).join(',')).join(' ')})`);
post.delete();
const many = W.deepVoids(floorMesh, 'test-seed', { ...spec, count: 12 });
ok(many.some((v) => !inBlock(v)), 'slab and block: with the block full, the slab takes the rest');
floor.delete();

// A box with 1 mm walls has nowhere 0.95 mm deep, even in its corners: no voids.
const thin = box(0, 0, 0, 40, 30, 20).subtract(box(1, 1, 1, 39, 29, 21));
ok(W.deepVoids(meshOf(thin), 'test-seed', spec).length === 0, '1 mm walls: no voids');
// With 2.4 mm walls it has room, and every void stays clear of the inside as well as the outside.
const walled = box(0, 0, 0, 40, 30, 20).subtract(box(2.4, 2.4, 2.4, 37.6, 27.6, 21));
const inWalls = W.deepVoids(meshOf(walled), 'test-seed', spec);
const coverInWalls = (v) => {
  const outer = coverInBlock(v, [0, 0, 0, 40, 30, 20]);
  // Distance to the cavity [2.4, 37.6] × [2.4, 27.6] × [2.4, ∞), less the radius.
  const dx = Math.max(2.4 - v.x, 0, v.x - 37.6), dy = Math.max(2.4 - v.y, 0, v.y - 27.6), dz = Math.max(2.4 - v.z, 0);
  return Math.min(outer, Math.hypot(dx, dy, dz) - v.d / 2);
};
ok(inWalls.length === 6, `2.4 mm walls: six voids (got ${inWalls.length})`);
ok(inWalls.every((v) => coverInWalls(v) >= spec.shell - 1e-4), `2.4 mm walls: every void has ${spec.shell} mm of plastic all round (${inWalls.map((v) => coverInWalls(v).toFixed(2)).join(', ')})`);

// The voids of a given mesh and seed are in files people hold: they never move.
const FROZEN = '[[14.79,14.79,14.79],[18.37,11.2,18.38],[11.2,18.38,18.38],[18.37,11.2,11.21],[18.37,18.38,11.21],[18.37,18.38,18.38]]';
const frozen = JSON.stringify(inCube.map((v) => [v.x, v.y, v.z].map((c) => +c.toFixed(2))));
ok(frozen === FROZEN, `frozen voids: ${frozen}`);

thin.delete();
walled.delete();
console.log(`deep-voids: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
