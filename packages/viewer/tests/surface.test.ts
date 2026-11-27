/*
  A part's surface worked out ahead (src/surface.ts), as a worker does it: crease-split normals
  and the relief's shading, with no three.js and no page.

    pnpm --filter @vostok/viewer test

  The normals are the viewer's own: on welded meshes (a cube, a dome, a tube with a square groove
  cut round it) every corner's normal is the one the viewer's own path (three.js's crease) gives
  it, while a smooth vertex stays one vertex. The shading is `cavityShade`'s. A uv and wider
  vertices are carried; the arrays handed in are left alone; the module imports nothing, so a
  worker can run it. Then the viewer drawing such a surface as it is, and the time it takes on
  300,000 triangles against the crease it replaces.
*/
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cavityShade, creasedSurface, surfaceBuffers } from '../src/surface';
import { partGeometry } from '../src/mesh';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  —  ${detail}` : ''}`);
};

const CUBE = {
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]),
  indices: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]),
};

/** A welded tube round the z axis, `segments` round, a row every `step` mm, its radius from `radius`. */
function tube(radius: (z: number) => number, segments = 96, height = 20, step = 0.5) {
  const rows = Math.round(height / step) + 1;
  const positions = new Float32Array(rows * segments * 3);
  for (let i = 0; i < rows; i++) {
    const r = radius(i * step);
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * Math.PI * 2;
      positions.set([r * Math.cos(a), r * Math.sin(a), i * step], (i * segments + j) * 3);
    }
  }
  const indices = new Uint32Array((rows - 1) * segments * 6);
  let k = 0;
  for (let i = 0; i + 1 < rows; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * segments + j, b = i * segments + ((j + 1) % segments), c = a + segments, d = b + segments;
      indices.set([a, b, d, a, d, c], k);
      k += 6;
    }
  }
  return { positions, indices };
}

/** A shallow dome: 12 faces round a top vertex. */
function dome() {
  const pos: number[] = [0, 0, 1];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    pos.push(Math.cos(a), Math.sin(a), 0.9);
  }
  const idx: number[] = [];
  for (let i = 0; i < 12; i++) idx.push(0, 1 + i, 1 + ((i + 1) % 12));
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/** The largest gap, corner by corner, between the surface's normals and the viewer's own crease
 *  (its geometry is unindexed: one vertex a corner, in corner order). */
function gapToViewer(mesh: { positions: Float32Array; indices: Uint32Array }) {
  const s = creasedSurface(mesh.positions, mesh.indices);
  const own = partGeometry(mesh).getAttribute('normal');
  let worst = 0;
  let placed = 0;
  for (let k = 0; k < s.indices.length; k++) {
    const o = s.indices[k]!;
    worst = Math.max(worst, Math.abs(s.normals[o * 3]! - own.getX(k)), Math.abs(s.normals[o * 3 + 1]! - own.getY(k)), Math.abs(s.normals[o * 3 + 2]! - own.getZ(k)));
    const v = mesh.indices[k]!;
    placed = Math.max(placed, Math.abs(s.positions[o * 3]! - mesh.positions[v * 3]!), Math.abs(s.positions[o * 3 + 2]! - mesh.positions[v * 3 + 2]!));
  }
  return { s, worst, placed };
}

{
  const { s, worst, placed } = gapToViewer(CUBE);
  check('a cube: a vertex for each face at each corner, 24, and the viewer\'s own normals', s.positions.length / 3 === 24 && worst < 1e-6 && placed === 0, `${s.positions.length / 3} vertices, worst ${worst.toExponential(1)}`);
}
{
  const d = dome();
  const { s, worst } = gapToViewer(d);
  check('a dome: smooth, so one vertex for each of its 13, with the viewer\'s own normals', s.positions.length / 3 === 13 && worst < 1e-6, `${s.positions.length / 3} vertices, worst ${worst.toExponential(1)}`);
}
{
  const plain = tube(() => 10);
  const { s, worst } = gapToViewer(plain);
  check('a plain tube: no vertex split, the viewer\'s own normals', s.positions.length === plain.positions.length && worst < 1e-5, `worst ${worst.toExponential(1)}`);
  // A square groove 2 mm wide and 1 mm deep: its walls meet the tube at 90 degrees.
  const grooved = tube((z) => (Math.abs(z - 10) <= 1 + 1e-6 ? 9 : 10), 96, 20, 1);
  const g = gapToViewer(grooved);
  const rows = grooved.positions.length / 3;
  check('a square groove: its edges split, the viewer\'s own normals at every corner', g.s.positions.length / 3 > rows && g.worst < 1e-5, `${rows} -> ${g.s.positions.length / 3} vertices, worst ${g.worst.toExponential(1)}`);
  check('every corner keeps its triangle\'s place', g.placed === 0);
}
{
  const grooved = tube((z) => (Math.abs(z - 10) <= 0.75 + 1e-6 ? 9.2 : 10), 128, 20, 0.25);
  const factor = cavityShade(grooved.positions, grooved.indices);
  const s = creasedSurface(grooved.positions, grooved.indices, { cavity: true });
  let same = !!s.shade && s.shade.length === s.positions.length;
  for (let k = 0; same && k < s.indices.length; k++) {
    const o = s.indices[k]!;
    const f = factor[grooved.indices[k]!]!;
    same = s.shade![o * 3] === f && s.shade![o * 3 + 1] === f && s.shade![o * 3 + 2] === f;
  }
  check('cavity: each vertex carries its relief\'s grey, cavityShade\'s own', same);
  check('without cavity: no shade', creasedSurface(grooved.positions, grooved.indices).shade === undefined);
}
{
  const uv = new Float32Array(16);
  for (let i = 0; i < 16; i++) uv[i] = i / 16;
  const s = creasedSurface(CUBE.positions, CUBE.indices, { uv });
  let kept = !!s.uv && s.uv.length === (s.positions.length / 3) * 2;
  for (let k = 0; kept && k < s.indices.length; k++) {
    const v = CUBE.indices[k]!, o = s.indices[k]!;
    kept = s.uv![o * 2] === uv[v * 2] && s.uv![o * 2 + 1] === uv[v * 2 + 1];
  }
  check('a uv goes with its vertices', kept);
  const wide = new Float32Array(32);
  for (let i = 0; i < 8; i++) wide.set([CUBE.positions[i * 3]!, CUBE.positions[i * 3 + 1]!, CUBE.positions[i * 3 + 2]!, 9], i * 4);
  const s4 = creasedSurface(wide, CUBE.indices, { stride: 4 });
  const s3 = creasedSurface(CUBE.positions, CUBE.indices);
  check('vertices with a fourth float give the same surface', s4.positions.join() === s3.positions.join() && s4.normals.join() === s3.normals.join() && s4.indices.join() === s3.indices.join());
  const before = [CUBE.positions.join(), CUBE.indices.join()];
  creasedSurface(CUBE.positions, CUBE.indices, { cavity: true, uv });
  check('the arrays handed in are left as they were', CUBE.positions.join() === before[0] && CUBE.indices.join() === before[1]);
  const buffers = surfaceBuffers(creasedSurface(CUBE.positions, CUBE.indices, { cavity: true, uv }));
  check('its buffers, for a worker to hand over: five, none shared', buffers.length === 5 && new Set(buffers).size === 5);
}
{
  // Run from its bundle in node_modules/.cache, two folders below the package.
  const text = readFileSync(fileURLToPath(new URL('../../src/surface.ts', import.meta.url)), 'utf8');
  check('the module imports nothing: a worker runs it without three.js or a page', !/^\s*import\b/m.test(text) && !/\b(document|window|THREE)\b/.test(text.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '')));
}
{
  // The viewer draws a surface handed to it as it is: its normals, its shade, nothing creased.
  const grooved = tube((z) => (Math.abs(z - 10) <= 1 + 1e-6 ? 9 : 10), 96, 20, 1);
  const s = creasedSurface(grooved.positions, grooved.indices, { cavity: true });
  const geo = partGeometry({ positions: s.positions, indices: s.indices, normals: s.normals, shade: s.shade, cavity: true });
  check('partGeometry with normals: drawn indexed as handed in, with those normals and that shade',
    geo.getIndex()?.array === s.indices && geo.getAttribute('position').array === s.positions && geo.getAttribute('normal').array === s.normals && geo.getAttribute('color')?.array === s.shade);
  const bare = partGeometry({ positions: s.positions, indices: s.indices, normals: s.normals, cavity: true });
  check('with normals and no shade: no colour, cavity not read', bare.getAttribute('color') === undefined);
}
{
  // 300,000 triangles: the surface against the viewer's own crease.
  const big = tube((z) => 20 + 0.6 * Math.sin(z * 3), 600, 62.5, 0.25);
  const t0 = performance.now();
  partGeometry(big);
  const own = performance.now() - t0;
  const t1 = performance.now();
  creasedSurface(big.positions, big.indices);
  const ahead = performance.now() - t1;
  const t2 = performance.now();
  creasedSurface(big.positions, big.indices, { cavity: true });
  const shaded = performance.now() - t2;
  check('300,000 triangles creased in well under the viewer\'s own time, and under 400 ms', ahead < own && ahead < 400,
    `${big.indices.length / 3} triangles: ${ahead.toFixed(0)} ms (shaded too ${shaded.toFixed(0)} ms), the viewer's own crease ${own.toFixed(0)} ms`);
}

console.log(`\nsurface: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
