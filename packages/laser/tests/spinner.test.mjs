// The spinner ring held to the numbers that let it print in place and turn:
//
// 1. The gap is on the swept outline: in the plane through the axis, nothing of the ornament
//    turning comes nearer the ring than the gap, and somewhere it comes exactly that near. On a
//    design with narrow tips at the poles the flat outline's gap is far wider, which is the point.
// 2. The sockets clear the pivots by the gap, square to the cone.
// 3. The chamfer opens the first layer: the clearance at z = 0.1 is the gap plus about twice the
//    chamfer's inset there; with no chamfer it is the gap.
// 4. Both solids are closed, apart, one piece each; the poles are solid at least 7 mm wide; the ring
//    is never narrower than 3 mm; nothing is left in manifold's heap.
//
// Run: node tests/spinner.test.mjs   (esbuild bundles the TS source under test)
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { captureHeaps, heapInUse } from './heap-probe.mjs';

const heaps = captureHeaps();
const here = fileURLToPath(new URL('.', import.meta.url));
const root = `${here}..`.split('\\').join('/');
const tmp = `${root}/tests/.tmp-spinner`;
mkdirSync(tmp, { recursive: true });
const entry = `${tmp}/entry.mjs`;
writeFileSync(entry, [
  `export * from '${root}/src/spinner.ts';`,
  `export { unionShapes } from '${root}/src/csg2d.ts';`,
  `export { circleRing, signedArea, bboxOf } from '@vostok/shapes';`,
].join('\n') + '\n');
execFileSync('npx', ['esbuild', `"${entry}"`, '--bundle', '--format=esm', '--platform=node', `"--outfile=${tmp}/bundle.mjs"`, '--log-level=error'], { shell: true, stdio: 'inherit', cwd: root });
const L = await import(`file://${tmp}/bundle.mjs?t=${Date.now()}`);

let pass = 0;
const fails = [];
const check = (name, ok, detail = '') => {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

// ---- fixtures -------------------------------------------------------------
/** A six-armed flake: arms 2.4 mm wide and 25 long, two of them ending in points on the axis. */
function narrowFlake(wasm) {
  const arms = [];
  for (const deg of [90, 30, 150]) {
    const a = (deg * Math.PI) / 180;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const len = 25;
    const w = 1.2;
    // Pointed ends, so the tip on the axis is as narrow as it gets.
    const local = [[-len, 0], [-len + 2, -w], [len - 2, -w], [len, 0], [len - 2, w], [-len + 2, w]];
    arms.push([local.map(([x, y]) => [x * c - y * s, x * s + y * c])]);
  }
  arms.push([L.circleRing(0, 0, 6, 48)]);
  return L.unionShapes(wasm, arms);
}
const disc = (r) => [[L.circleRing(0, 0, r, 128)]];

/** Distance from p to segment ab. */
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const u = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
}
/** Points along a ring at most `step` apart. */
function dense(ring, step = 0.1) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}
/**
 * The nearest the turning ornament comes to the ring's inner edge, in the plane through the axis.
 * The ornament's edge points reach sqrt(x² + (T/2)²); the ring's points are where they are (the
 * ring does not turn). Pivot and socket are left to their own check.
 */
function sweptClearance(body, inner, T) {
  const pts = body.flatMap((isl) => isl.flatMap((r) => dense(r))).map(([x, y]) => [Math.sqrt(x * x + (T * T) / 4), y]);
  const ring = inner.map(([x, y]) => [Math.abs(x), y]);
  let min = Infinity;
  for (const p of pts) for (let i = 0; i < ring.length; i++) min = Math.min(min, segDist(p, ring[i], ring[(i + 1) % ring.length]));
  return min;
}
const manifoldOf = (wasm, m) => new wasm.Manifold(new wasm.Mesh({ numProp: m.numProp, vertProperties: m.vertProperties, triVerts: m.triVerts }));
/** The smallest gap between two cross-sections' rings (a slice of each part), mm. */
function sliceGap(a, b) {
  const ra = a.toPolygons(), rb = b.toPolygons();
  let min = Infinity;
  for (const r of ra) for (const p of dense(r, 0.2)) for (const q of rb) for (let i = 0; i < q.length; i++) min = Math.min(min, segDist(p, q[i], q[(i + 1) % q.length]));
  return min;
}

for (const [name, file] of [['npm', `${root}/node_modules/manifold-3d/manifold.js`], ['no-eval', `${root}/../manifold-noeval/manifold.js`]]) {
  const Module = (await import(pathToFileURL(file).href)).default;
  const wasm = await Module();
  wasm.setup();
  wasm.setMinCircularEdgeLength(0.15);
  wasm.setMinCircularAngle(3);
  console.log(`\n== ${name}`);
  const T = 3;

  // ---- swept outline ----
  {
    const bar = [[[[-0.5, -10], [0.5, -10], [0.5, 10], [-0.5, 10]]]];
    const hull = L.sweptHull(bar, T);
    const b = L.bboxOf([[hull]]);
    check('a 1 mm bar sweeps sqrt(0.5² + 1.5²) wide', Math.abs(b.maxX - Math.hypot(0.5, 1.5)) < 1e-9, b.maxX.toFixed(4));
  }

  // ---- 1. the gap, on a disc and on narrow tips ----
  for (const [label, shapes] of [['disc Ø40', disc(20)], ['narrow flake', narrowFlake(wasm)]]) {
    for (const gap of [0.3, 0.4, 0.5]) {
      const s = L.buildSpinner(wasm, shapes, { gap, chamfer: 0, eye: 0 });
      const c = sweptClearance(s.body, s.inner, T);
      check(`${label}, gap ${gap}: swept clearance is the gap`, c >= gap - 0.002 && c <= gap + 0.03, c.toFixed(3));
      if (label === 'narrow flake' && gap === 0.4) {
        // At the pole the pad is 7 mm wide: turning, its corners reach sqrt(3.5² + 1.5²).
        const reach = Math.max(...s.swept.filter(([, y]) => Math.abs(y - s.poles.top) < 1e-9).map(([x]) => Math.abs(x)));
        check('narrow flake: the pole sweeps wider than it is', Math.abs(reach - Math.hypot(3.5, 1.5)) < 1e-9, reach.toFixed(4));
        // Just under each pole the body is the pad, at least 7 mm wide.
        for (const y of [s.poles.top - 0.5, s.poles.bottom + 0.5]) {
          const xs = [];
          for (const isl of s.body) for (const r of isl) for (let i = 0; i < r.length; i++) {
            const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length];
            if ((y1 < y) !== (y2 < y)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
          }
          check(`narrow flake: solid ${Math.min(...xs) <= -3.5 && Math.max(...xs) >= 3.5 ? '≥ 7' : '< 7'} mm at the pole y=${y.toFixed(1)}`, Math.min(...xs) <= -3.5 + 1e-6 && Math.max(...xs) >= 3.5 - 1e-6);
        }
      }
    }
  }

  // ---- 2. sockets ----
  {
    const gap = 0.4;
    const s = L.buildSpinner(wasm, disc(20), { gap, chamfer: 0, eye: 0 });
    const ring = s.ring;
    const R = L.PIVOT_BASE / 2;
    // The pivot's profile in the plane through the axis: radius R at the pole, 1 mm less per mm out,
    // to the flat tip.
    const top = s.poles.top;
    const profile = [[R + 0.5, top - 0.5], [L.PIVOT_TIP / 2, top + L.PIVOT_HEIGHT], [0, top + L.PIVOT_HEIGHT]];
    let min = Infinity;
    const vp = ring.vertProperties;
    for (let i = 0; i < vp.length; i += ring.numProp) {
      const [x, y, z] = [vp[i], vp[i + 1], vp[i + 2]];
      if (y < top - 1 || y > top + 5 || Math.abs(x) > 6) continue;
      const p = [Math.hypot(x, z - T / 2), y];
      min = Math.min(min, segDist(p, profile[0], profile[1]), segDist(p, profile[1], profile[2]));
    }
    check('the socket clears the pivot by the gap', min >= gap - 0.02 && min <= gap + 0.05, min.toFixed(3));
  }

  // ---- 3, 4. chamfer, solids ----
  {
    const shapes = narrowFlake(wasm);
    const plain = L.buildSpinner(wasm, shapes, { chamfer: 0 });
    const cham = L.buildSpinner(wasm, shapes, { chamfer: 0.3 });
    for (const [label, s, lo, hi] of [['no chamfer', plain, 0.38, 0.45], ['chamfer 0.3', cham, 0.75, 1.0]]) {
      const o = manifoldOf(wasm, s.ornament);
      const r = manifoldOf(wasm, s.ring);
      check(`${label}: both solids closed`, o.status() === 'NoError' && r.status() === 'NoError' && !o.isEmpty() && !r.isEmpty());
      const both = o.intersect(r);
      check(`${label}: ornament and ring never touch`, both.volume() < 1e-6, both.volume().toFixed(6));
      const po = o.decompose(), pr = r.decompose();
      check(`${label}: one piece each`, po.length === 1 && pr.length === 1, `${po.length} + ${pr.length}`);
      const so = o.slice(0.1), sr = r.slice(0.1);
      const g = sliceGap(so, sr);
      check(`${label}: first-layer clearance ${g.toFixed(2)} mm`, g >= lo && g <= hi, `want ${lo}–${hi}`);
      const so2 = o.slice(1.5), sr2 = r.slice(1.5);
      const g2 = sliceGap(so2, sr2);
      check(`${label}: clearance at mid-height is the gap`, g2 >= 0.38 && g2 <= 0.45, g2.toFixed(3));
      for (const m of [both, ...po, ...pr, so, sr, so2, sr2, o, r]) m.delete();
    }
    const thin = L.buildSpinner(wasm, disc(20), { ringWidth: 1 });
    const std = L.buildSpinner(wasm, disc(20), { ringWidth: 3 });
    const area = (sh) => sh.reduce((s, isl) => s + isl.reduce((t, ring) => t + L.signedArea(ring), 0), 0);
    check('a ring under 3 mm is drawn at 3', Math.abs(area(thin.ring2d) - area(std.ring2d)) < 1e-6);
    const eye = L.bboxOf(std.ring2d);
    const noEye = L.bboxOf(L.buildSpinner(wasm, disc(20), { eye: 0 }).ring2d);
    check('the eye sits on top of the ring', eye.maxY > noEye.maxY + 4, `${eye.maxY.toFixed(1)} vs ${noEye.maxY.toFixed(1)}`);
  }

  // ---- leaks ----
  {
    const heap = heaps[heaps.length - 1];
    const shapes = narrowFlake(wasm);
    L.buildSpinner(wasm, shapes, {});
    const before = heapInUse(heap);
    for (let i = 0; i < 3; i++) L.buildSpinner(wasm, shapes, {});
    const after = heapInUse(heap);
    check('nothing left in the heap', Number.isNaN(before) || after - before <= 0, `${after - before} bytes`);
  }
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
