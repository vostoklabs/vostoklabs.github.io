// @vostok/manifold held to the glue it replaces, on both manifold builds: the npm one and the
// vendored no-eval one the apps alias.
//
// 1. csOf / ringsOf / extrude / revolve / triangulate give exactly what the glue gives — the
//    same rings, the same mesh to the byte, the same triangles — for every fill rule, a lone ring,
//    {x, y} points, every extrude argument, a whole and a part revolve, a ring with holes.
// 2. Nothing they make stays in the heap, while the glue's own calls do (so the probe can see
//    a leak at all). Measured by walking the allocator (packages/laser/tests/heap-probe.mjs).
//
// Run: node packages/manifold/tests/manifold.test.mjs   (esbuild bundles the TS source)
// Part of `pnpm test`, so CI runs it.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { captureHeaps, heapInUse } from '../../laser/tests/heap-probe.mjs';

const heaps = captureHeaps();

const here = fileURLToPath(new URL('.', import.meta.url));
const root = `${here}..`.split('\\').join('/');
const tmp = `${root}/tests/.tmp`;
mkdirSync(tmp, { recursive: true });
const entry = `${tmp}/entry.mjs`;
writeFileSync(entry, `export * from '${root}/src/index.ts';\n`);
// Paths here contain a space, and `shell: true` on Windows re-splits the argv — so quote them.
execFileSync('npx', ['esbuild', `"${entry}"`, '--bundle', '--format=esm', '--platform=node', `"--outfile=${tmp}/bundle.mjs"`, '--log-level=error'], { shell: true, stdio: 'inherit' });
const M = await import(`file://${tmp}/bundle.mjs`);

// The npm build, through the link pnpm makes for @vostok/laser, which depends on it. Never the
// store folder by name: its name carries a hash that differs from one install to the next.
const MANIFOLD_NPM = `${root}/../laser/node_modules/manifold-3d/manifold.js`;
const BUILDS = [
  ['npm', MANIFOLD_NPM],
  ['no-eval', `${root}/../manifold-noeval/manifold.js`],
];

let pass = 0;
const fails = [];
const check = (name, ok, detail = '') => {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

const circle = (cx, cy, r, n, cw = false) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = ((cw ? -i : i) / n) * 2 * Math.PI;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bytesOf = (m) => {
  const mesh = m.getMesh();
  return Buffer.concat([Buffer.from(mesh.vertProperties.buffer), Buffer.from(mesh.triVerts.buffer), Buffer.from(String(mesh.numProp))]).toString('base64');
};

for (const [name, file] of BUILDS) {
  const Module = (await import(pathToFileURL(file).href)).default;
  const wasm = await Module();
  wasm.setup();
  const heap = heaps[heaps.length - 1];
  console.log(`\n== ${name}`);

  // ---- 1. the glue, to the byte ---------------------------------------------
  const rings = [circle(0, 0, 20, 64), circle(0, 0, 12, 48, true), circle(30, 0, 5, 32), circle(5, 0, 10, 40)];
  for (const rule of ['Positive', 'EvenOdd', 'NonZero', 'Negative']) {
    const glue = new wasm.CrossSection(rings, rule);
    const ours = M.csOf(wasm, rings, rule);
    check(`${name}: csOf(${rule}) is the glue's CrossSection`, same(glue.toPolygons(), ours.toPolygons()));
    check(`${name}: ringsOf(${rule}) is the glue's toPolygons()`, same(M.ringsOf(glue), glue.toPolygons()));
    glue.delete();
    ours.delete();
  }
  {
    const lone = circle(3, 4, 7, 40);
    const glue = new wasm.CrossSection(lone, 'NonZero');
    const ours = M.csOf(wasm, lone, 'NonZero');
    check(`${name}: csOf takes one ring on its own, as the glue does`, same(glue.toPolygons(), ours.toPolygons()));
    const objs = M.csOf(wasm, [lone.map(([x, y]) => ({ x, y }))], 'NonZero');
    check(`${name}: csOf takes {x, y} points, as the glue does`, same(glue.toPolygons(), objs.toPolygons()));
    check(`${name}: csOf defaults to the glue's Positive rule`, same(new wasm.CrossSection(rings).toPolygons(), M.csOf(wasm, rings).toPolygons()));
    glue.delete();
    ours.delete();
    objs.delete();
  }
  {
    const cs = M.csOf(wasm, [circle(0, 0, 20, 64), circle(0, 0, 12, 48, true)], 'Positive');
    const argsets = [
      [5],
      [5, 0, 0, [1, 1], false],
      [5, 4, 30],
      [3, 0, 0, [0.5, 0.8]],
      [7, 0, 0, [1, 1], true],
      [2.5, 2, 15, [0.9, 1.1], true],
    ];
    for (const a of argsets) {
      const glue = cs.extrude(...a);
      const ours = M.extrude(wasm, cs, ...a);
      check(`${name}: extrude(${JSON.stringify(a)}) is the glue's solid, to the byte`, bytesOf(glue) === bytesOf(ours));
      const viaStatic = wasm.Manifold.extrude(cs, ...a);
      check(`${name}: … and Manifold.extrude(cs, ${JSON.stringify(a)})'s`, bytesOf(viaStatic) === bytesOf(ours));
      glue.delete();
      ours.delete();
      viaStatic.delete();
    }
    cs.delete();
  }

  // ---- revolve: the glue's own revolve, to the byte (a torus, a part turn, a ring with a hole)
  {
    const disc = M.csOf(wasm, [circle(8, 0, 2.5, 32)], 'Positive');
    const ringed = M.csOf(wasm, [circle(10, 0, 3, 40), circle(10, 0, 1.5, 24, true)], 'Positive');
    for (const [label, cs, args] of [
      ['a torus', disc, [64]],
      ['a torus, default segments', disc, []],
      ['a part turn', disc, [48, 135]],
      ['a ring with a hole', ringed, [32, 360]],
    ]) {
      const glue = cs.revolve(...args);
      const ours = M.revolve(wasm, cs, ...args);
      check(`${name}: revolve(${label}) is the glue's solid, to the byte`, bytesOf(glue) === bytesOf(ours));
      const viaStatic = wasm.Manifold.revolve(cs, ...args);
      check(`${name}: … and Manifold.revolve(${label})'s`, bytesOf(viaStatic) === bytesOf(ours));
      glue.delete();
      ours.delete();
      viaStatic.delete();
    }
    disc.delete();
    ringed.delete();
  }

  // ---- chamferCutter: the cutter the generators drew inline, to the byte -----
  {
    const shapes = [
      ['a circle', [circle(0, 0, 20, 64)]],
      ['a square with a hole', [[[-15, -15], [15, -15], [15, 15], [-15, 15]], circle(0, 0, 6, 32, true)]],
      ['an L, off the origin', [[[5, 5], [35, 5], [35, 15], [15, 15], [15, 30], [5, 30]]]],
    ];
    for (const [label, rings] of shapes) {
      const fp = M.csOf(wasm, rings, 'Positive');
      const outer = fp.offset(0.6, 'Round', 2.0, 32);
      for (const r of [0.5, 1.2]) {
        const ours = M.chamferCutter(wasm, fp, outer, r);
        // The sequence the clicker and the magnet generator each wrote out for themselves.
        const b = fp.bounds();
        const W = b.max[0] - b.min[0];
        const H = b.max[1] - b.min[1];
        const cx = (b.min[0] + b.max[0]) / 2;
        const cy = (b.min[1] + b.max[1]) / 2;
        const sx = W > 0.01 ? Math.max(0.01, (W - 2 * r) / W) : 1;
        const sy = H > 0.01 ? Math.max(0.01, (H - 2 * r) / H) : 1;
        const co = outer.translate([-cx, -cy]);
        const cf = fp.translate([-cx, -cy]);
        const bv = M.extrude(wasm, co, r + 0.02);
        const pv = M.extrude(wasm, cf, r + 0.02, 0, 0, [sx, sy]);
        const band = bv.subtract(pv);
        const inline = band.translate([cx, cy, 0]);
        check(`${name}: chamferCutter(${label}, r ${r}) is the cutter the generators drew, to the byte`, bytesOf(ours) === bytesOf(inline));
        const bb = ours.boundingBox();
        check(
          `${name}: chamferCutter(${label}, r ${r}) stands on z = 0, r + 0.02 tall`,
          Math.abs(bb.min[2]) < 1e-9 && Math.abs(bb.max[2] - (r + 0.02)) < 1e-9,
          `z ${bb.min[2]}..${bb.max[2]}`,
        );
        for (const o of [ours, co, cf, bv, pv, band, inline]) o.delete();
      }
      outer.delete();
      fp.delete();
    }
  }

  // ---- triangulate: the glue's own triangles (a square, a ring with two holes, {x, y} points)
  {
    const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const holed = [circle(0, 0, 20, 64), circle(-8, 0, 4, 24, true), circle(8, 0, 4, 24, true)];
    for (const [label, rings, args] of [
      ['a square', [square], []],
      ['a ring with two holes', holed, []],
      ['a ring with two holes, epsilon given, no convex shortcut', holed, [1e-6, false]],
    ]) {
      check(`${name}: triangulate(${label}) is the glue's`, same(wasm.triangulate(rings, ...args), M.triangulate(wasm, rings, ...args)));
    }
    const objs = holed.map((r) => r.map(([x, y]) => ({ x, y })));
    check(`${name}: triangulate takes {x, y} points, as the glue does`, same(wasm.triangulate(objs), M.triangulate(wasm, objs)));
  }

  // ---- 2. nothing stays in the heap -----------------------------------------
  const big = [circle(0, 0, 20, 1000), circle(0, 0, 12, 600, true)];
  const src = M.csOf(wasm, big, 'Positive');
  // Revolved about the y axis, so it has to stand clear of it: the same 1 600 vertices, moved.
  const offAxis = M.csOf(wasm, big.map((r) => r.map(([x, y]) => [x + 30, y])), 'Positive');
  const leakOf = (run) => {
    for (let i = 0; i < 3; i++) run();
    const before = heapInUse(heap);
    const N = 20;
    for (let i = 0; i < N; i++) run();
    return (heapInUse(heap) - before) / N;
  };
  const ops = [
    ['csOf', () => M.csOf(wasm, big, 'NonZero').delete(), () => new wasm.CrossSection(big, 'NonZero').delete()],
    ['ringsOf', () => M.ringsOf(src), () => src.toPolygons()],
    ['extrude', () => M.extrude(wasm, src, 4).delete(), () => src.extrude(4).delete()],
    ['extrude, centred', () => M.extrude(wasm, src, 4, 0, 0, [1, 1], true).delete(), () => src.extrude(4, 0, 0, [1, 1], true).delete()],
    ['revolve', () => M.revolve(wasm, offAxis, 16).delete(), () => offAxis.revolve(16).delete()],
    ['triangulate', () => M.triangulate(wasm, big), () => wasm.triangulate(big)],
  ];
  for (const [label, ours, glue] of ops) {
    const g = leakOf(glue);
    check(`${name}: the glue's ${label} leaks (the probe can see it)`, Number.isFinite(g) && g > 0, `${g.toFixed(0)} B a call`);
    const o = leakOf(ours);
    check(`${name}: ${label} leaves nothing in the heap`, Number.isFinite(o) && o <= 0, `${o.toFixed(0)} B a call`);
  }
  {
    // chamferCutter has no glue twin to compare with: what matters is that the cutter it hands
    // back is the only thing it leaves, and the caller frees that.
    const srcOuter = src.offset(0.6, 'Round', 2.0, 32);
    const o = leakOf(() => M.chamferCutter(wasm, src, srcOuter, 1).delete());
    check(`${name}: chamferCutter leaves nothing in the heap`, Number.isFinite(o) && o <= 0, `${o.toFixed(0)} B a call`);
    srcOuter.delete();
  }

  // ---- solidFromMesh / warp / refine: the same solid as the glue, and nothing left when they fail ----
  {
    // A closed box mesh, and the same with one triangle gone (open: not a solid).
    const square = M.csOf(wasm, [[[0, 0], [10, 0], [10, 6], [0, 6]]]);
    const boxSolid = M.extrude(wasm, square, 4);
    square.delete();
    const boxMesh = boxSolid.getMesh();
    const plain = { numProp: boxMesh.numProp, vertProperties: boxMesh.vertProperties, triVerts: boxMesh.triVerts };
    const open = { ...plain, triVerts: boxMesh.triVerts.slice(3) };

    const glue = wasm.Manifold.ofMesh(new wasm.Mesh(plain));
    const ours = M.solidFromMesh(wasm, plain);
    check(`${name}: solidFromMesh(plain mesh) is the glue's ofMesh, to the byte`, bytesOf(glue) === bytesOf(ours));
    const viaMesh = M.solidFromMesh(wasm, new wasm.Mesh(plain));
    check(`${name}: solidFromMesh takes a glue Mesh too`, bytesOf(glue) === bytesOf(viaMesh));
    let code = '';
    try {
      M.solidFromMesh(wasm, open).delete();
    } catch (e) {
      code = e instanceof wasm.ManifoldError ? e.code : `not a ManifoldError: ${e}`;
    }
    check(`${name}: solidFromMesh(open mesh) throws the glue's ManifoldError`, code === 'NotManifold', code);

    const lift = (v) => {
      v[2] += 0.1 * v[0];
    };
    const gw = glue.warp(lift);
    const ow = M.warp(glue, lift);
    check(`${name}: warp is the glue's warp, to the byte`, bytesOf(gw) === bytesOf(ow));
    let thrown = '';
    try {
      M.warp(glue, (v) => {
        if (v[0] > 5) v[1] = NaN;
      }).delete();
    } catch (e) {
      thrown = String(e?.message ?? e);
    }
    check(`${name}: warp to a point that is not a number throws`, /not a number/.test(thrown), thrown);
    thrown = '';
    try {
      M.warp(glue, () => {
        throw new Error('boom');
      }).delete();
    } catch (e) {
      thrown = String(e?.message ?? e);
    }
    check(`${name}: a throw inside warp's function reaches the caller`, thrown === 'boom', thrown);

    const swallow = (f) => () => {
      try {
        f();
      } catch {
        /* the failure is the point */
      }
    };
    const failing = [
      ['ofMesh on an open mesh', swallow(() => M.solidFromMesh(wasm, open).delete()), swallow(() => wasm.Manifold.ofMesh(new wasm.Mesh(open)).delete())],
      ['warp whose function throws', swallow(() => M.warp(glue, () => { throw new Error('x'); }).delete()), swallow(() => glue.warp(() => { throw new Error('x'); }).delete())],
    ];
    {
      // The glue does not throw for a vertex that is not a number: it hands back an EMPTY solid.
      const empty = glue.warp((v) => { v[0] = NaN; });
      check(`${name}: the glue's warp to NaN is silently empty (why warp throws instead)`, empty.numVert() === 0, `${empty.numVert()} verts`);
      empty.delete();
      const o = leakOf(swallow(() => M.warp(glue, (v) => { v[0] = NaN; }).delete()));
      check(`${name}: warp to NaN leaves nothing in the heap`, Number.isFinite(o) && o <= 0, `${o.toFixed(0)} B a call`);
    }
    for (const [label, oursRun, glueRun] of failing) {
      const g = leakOf(glueRun);
      check(`${name}: the glue's ${label} leaks (the probe can see it)`, Number.isFinite(g) && g > 0, `${g.toFixed(0)} B a call`);
      const o = leakOf(oursRun);
      check(`${name}: ${label} leaves nothing in the heap`, Number.isFinite(o) && o <= 0, `${o.toFixed(0)} B a call`);
    }
    for (const [label, run] of [
      ['solidFromMesh', () => M.solidFromMesh(wasm, plain).delete()],
      ['warp', () => M.warp(glue, lift).delete()],
      ['refine', () => glue.refine(3).delete()],
      ['refineToLength', () => glue.refineToLength(1).delete()],
    ]) {
      const o = leakOf(run);
      check(`${name}: ${label} leaves nothing in the heap`, Number.isFinite(o) && o <= 0, `${o.toFixed(0)} B a call`);
    }
    for (const x of [boxSolid, glue, ours, viaMesh, gw, ow]) x.delete();
  }
  {
    // A plate with a hole beside a small square: two pieces, each bevelled about its own centre.
    const square = (x0, y0, a) => [[x0, y0], [x0 + a, y0], [x0 + a, y0 + a], [x0, y0 + a]];
    const letters = M.csOf(wasm, [square(0, 0, 10), square(3, 3, 4).reverse(), square(20, 0, 4)]);
    const widthAt = (solid, z) => {
      const cut = solid.slice(z);
      const b = cut.bounds();
      cut.delete();
      return b.max[0] - b.min[0];
    };
    const [plain, top, both] = [[2, 0], [2, 0.5], [2, 0.5, { bottom: true }]].map(([h, c, o]) =>
      M.withScope((keep) => M.bevelExtrude(wasm, letters, h, c, keep, o).translate([0, 0, 0])));
    check(`${name}: no bevel is a plain extrusion`, Math.abs(plain.volume() - (100 - 16 + 16) * 2) < 1e-3, plain.volume());
    check(`${name}: a bevel draws the top in, and leaves the bottom`, Math.abs(widthAt(top, 1.99) - 23.02) < 0.05 && Math.abs(widthAt(top, 0.01) - 24) < 1e-3, [widthAt(top, 1.99), widthAt(top, 0.01)].join());
    check(`${name}: bevelled both ways, the same height`, Math.abs(widthAt(both, 0.01) - 23.02) < 0.05 && Math.abs(both.boundingBox().max[2] - 2) < 0.01, both.boundingBox().max[2]);
    const filled = M.withScope((keep) => M.fillSectionHoles(wasm, letters, keep).translate([0, 0]));
    check(`${name}: filling the holes keeps the outlines`, Math.abs(filled.area() - 116) < 1e-3, filled.area());
    const o = leakOf(() => M.withScope((keep) => void M.bevelExtrude(wasm, M.fillSectionHoles(wasm, letters, keep), 2, 0.5, keep, { bottom: true })));
    check(`${name}: bevelExtrude and fillSectionHoles leave nothing in the heap`, Number.isFinite(o) && o <= 0, `${o.toFixed(0)} B a call`);
    for (const x of [letters, plain, top, both, filled]) x.delete();
  }
  src.delete();
  offAxis.delete();
}

// A bowl through the loft: up the outside, over the rim, down the inside, a hole through its floor.
{
  const wasm = await (await import(pathToFileURL(BUILDS[0][1]).href)).default();
  wasm.setup();
  const sq = (h) => [[-h, -h], [h, -h], [h, h], [-h, h]];
  const bowl = M.loftSolid(wasm, [{ ring: sq(10), z: 0 }, { ring: sq(10), z: 8 }, { ring: sq(8), z: 8 }, { ring: sq(8), z: 2 }], [sq(1)]);
  check('loft: a bowl with a hole through its floor', Math.abs(bowl.volume() - (400 * 8 - 256 * 6 - 4 * 2)) < 0.01 && bowl.genus() === 1, `${bowl.volume().toFixed(2)} mm³, genus ${bowl.genus()}`);
  bowl.delete();
  const arc = M.bendSteps([1, 0], [0, 3], 'start');
  check('loft: a bend starts and ends where it is told', arc[0].join() === '1,0' && arc.at(-1).join() === '0,3', arc.map((p) => p.map((v) => v.toFixed(2)).join()).join(' '));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
