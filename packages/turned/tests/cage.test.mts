// The open cage held to its print rules: on every style at 70 mm and the Classic at 50 and 120,
// at its default and at the ends of its three sliders, the body (outside minus the cavity, the
// bore and the openings) is one closed solid whose genus is the number of openings, so every
// opening goes through the wall and none runs into another; no face of it faces down flatter
// than 40 degrees, and no edge a blade or an opening's side stands on (a convex edge between two
// faces that look down) climbs at less than 40; every blade is at least 1.6 mm wide in the
// surface (measured between the openings' outlines on the outside), every opening at least 3 mm
// across, the openings take at most half the outside, the foot and top bands are whole, and a
// mask is kept solid. The twist is capped where the body cannot hold it, and says so. The wall
// is the strong one, 1.32 mm. No heap growth.
//
// Run: node packages/turned/tests/run.mjs cage
import { pathToFileURL, fileURLToPath } from 'node:url';
import { captureHeaps, heapInUse } from '../../laser/tests/heap-probe.mjs';
import { solidFromMesh, withScope } from '../../manifold/src/index';
import { BODY, bodyOutline, type BodyOutline, type BodyStyle } from '../src/body';
import { threadBore } from '../src/thread';
import { RELIEF_CONTROLS, RELIEF_DEFAULTS, reliefCavity, reliefMesh, reliefPlan, type ReliefMask } from '../src/relief';
import { CAGE, cageCutter, cagePlan, type CagePlan } from '../src/cage';

const heaps = captureHeaps();
const root = fileURLToPath(new URL('../../..', import.meta.url));
const Module = (await import(pathToFileURL(`${root}packages/manifold-noeval/manifold.js`).href)).default;
const wasm = await Module();
wasm.setup();
const heap = heaps[heaps.length - 1];

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
const f1 = (x: number) => x.toFixed(1);
const deg = (r: number) => (r * 180) / Math.PI;

/** The outline's point at arc length s. */
function at(o: BodyOutline, s: number): { r: number; z: number; nr: number; nz: number } {
  const P = o.outer;
  let acc = 0;
  for (let i = 1; i < P.length; i++) {
    const d = Math.hypot(P[i]!.r - P[i - 1]!.r, P[i]!.z - P[i - 1]!.z);
    if (acc + d >= s) {
      const u = d > 0 ? (s - acc) / d : 0;
      return { r: P[i - 1]!.r + u * (P[i]!.r - P[i - 1]!.r), z: P[i - 1]!.z + u * (P[i]!.z - P[i - 1]!.z), nr: P[i]!.nr, nz: P[i]!.nz };
    }
    acc += d;
  }
  const q = P[P.length - 1]!;
  return { r: q.r, z: q.z, nr: q.nr, nz: q.nz };
}

/** The body as the app builds it: outside minus (cavity, bore, openings); and without openings. */
function bodies(o: BodyOutline, opts: { count?: number; depth?: number; twist?: number }, mask?: ReliefMask[]) {
  const { mesh, plan } = reliefMesh(o, { pattern: 'cage', ...opts }, 'full');
  const cage = cagePlan(o, plan, { blades: plan.count, width: plan.depth, twist: plan.twist, ...(mask ? { mask } : {}) });
  return { mesh, plan, cage };
}

/** Faces facing down flatter than `limit` degrees off the bed, and convex edges between two
 *  faces looking down that climb at less than `limit`, between z0 and z1 (the cage's own: the
 *  thread's start under the ceiling is every pattern's, checked with the thread): what would need
 *  support. Half a degree is allowed for the mesh: the body's own 40 degree cones come to 39.7. */
function printRule(m: { vertProperties: Float32Array; triVerts: Uint32Array; numProp: number }, z0: number, z1: number, limit = 40) {
  const v = m.vertProperties;
  const t = m.triVerts;
  const np = m.numProp;
  const nT = t.length / 3;
  const N = new Float64Array(nT * 3);
  const A = new Float64Array(nT);
  let faces = 0;
  let flattest = 90;
  for (let i = 0; i < nT; i++) {
    const a = t[3 * i]! * np, b = t[3 * i + 1]! * np, c = t[3 * i + 2]! * np;
    const ux = v[b]! - v[a]!, uy = v[b + 1]! - v[a + 1]!, uz = v[b + 2]! - v[a + 2]!;
    const wx = v[c]! - v[a]!, wy = v[c + 1]! - v[a + 1]!, wz = v[c + 2]! - v[a + 2]!;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz);
    A[i] = l / 2;
    if (l < 1e-12) continue;
    N[3 * i] = nx / l;
    N[3 * i + 1] = ny / l;
    N[3 * i + 2] = nz / l;
    if (Math.max(v[a + 2]!, v[b + 2]!, v[c + 2]!) < 1e-3) continue;
    if (N[3 * i + 2]! < 0) {
      const slope = 90 - deg(Math.asin(Math.min(1, -N[3 * i + 2]!)));
      if (slope < limit - 0.5 && A[i]! > 1e-4) {
        faces++;
        flattest = Math.min(flattest, slope);
      }
    }
  }
  // Edges, each with its two faces.
  const edges = new Map<string, number[]>();
  for (let i = 0; i < nT; i++)
    for (let k = 0; k < 3; k++) {
      const p = t[3 * i + k]!, q = t[3 * i + ((k + 1) % 3)]!;
      const key = p < q ? `${p},${q}` : `${q},${p}`;
      const e = edges.get(key);
      if (e) e.push(i);
      else edges.set(key, [i]);
    }
  let bad = 0;
  let least = 90;
  for (const [key, fs] of edges) {
    if (fs.length !== 2) continue;
    const [f, g] = fs as [number, number];
    if (A[f]! < 1e-4 || A[g]! < 1e-4) continue;
    // Both faces look down: the edge is the lowest line of what stands on it (a blade's corner
    // over the cavity). With one face upright (the thread's flank meeting the bore) the edge is an
    // ordinary overhang, held by the faces' own rule.
    if (N[3 * f + 2]! > -0.05 || N[3 * g + 2]! > -0.05) continue;
    // Turning more than 25 degrees between the faces, outward (convex).
    const cos = N[3 * f]! * N[3 * g]! + N[3 * f + 1]! * N[3 * g + 1]! + N[3 * f + 2]! * N[3 * g + 2]!;
    if (cos > Math.cos((25 * Math.PI) / 180)) continue;
    const [p, q] = key.split(',').map(Number) as [number, number];
    // Convex: the far corner of g lies behind f's plane.
    let far = -1;
    for (let k = 0; k < 3; k++) {
      const x = t[3 * g + k]!;
      if (x !== p && x !== q) far = x;
    }
    const d = (v[far * np]! - v[p * np]!) * N[3 * f]! + (v[far * np + 1]! - v[p * np + 1]!) * N[3 * f + 1]! + (v[far * np + 2]! - v[p * np + 2]!) * N[3 * f + 2]!;
    if (d >= -1e-9) continue;
    if (Math.min(v[p * np + 2]!, v[q * np + 2]!) < Math.max(z0, 1e-3) || Math.max(v[p * np + 2]!, v[q * np + 2]!) > z1) continue;
    const ex = v[q * np]! - v[p * np]!, ey = v[q * np + 1]! - v[p * np + 1]!, ez = v[q * np + 2]! - v[p * np + 2]!;
    const el = Math.hypot(ex, ey, ez);
    if (el < 0.05) continue;
    const climb = deg(Math.asin(Math.min(1, Math.abs(ez) / el)));
    if (climb < limit - 0.5) {
      bad++;
      least = Math.min(least, climb);
    }
  }
  return { faces, flattest, bad, least };
}

/** The least distance between two openings' outlines on the outside, mm: a blade's width. */
function narrowestBlade(o: BodyOutline, cage: CagePlan): number {
  const pts: { x: number; y: number; z: number; h: number }[] = [];
  cage.holes.forEach((h, hi) => {
    for (let k = 0; k < h.s.length; k++)
      for (const side of [-1, 1]) {
        const p = at(o, h.s[k]!);
        const th = h.theta + side * h.half[k]!;
        pts.push({ x: p.r * Math.cos(th), y: p.r * Math.sin(th), z: p.z, h: hi });
      }
  });
  const cell = 2;
  const grid = new Map<string, number[]>();
  const keyOf = (x: number, y: number, z: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  pts.forEach((p, i) => {
    const k = keyOf(p.x, p.y, p.z);
    const g = grid.get(k);
    if (g) g.push(i);
    else grid.set(k, [i]);
  });
  let least = Infinity;
  pts.forEach((p) => {
    const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell), cz = Math.floor(p.z / cell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of grid.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
            const q = pts[j]!;
            if (q.h === p.h) continue;
            least = Math.min(least, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
          }
  });
  return least;
}

const STYLES: BodyStyle[] = ['classic', 'drop', 'egg', 'onion', 'spindle', 'bell', 'snowman', 'tree'];
const runs: [BodyStyle, number][] = [...STYLES.map((s) => [s, 70] as [BodyStyle, number]), ['classic', 50], ['classic', 120]];
const own = RELIEF_CONTROLS.cage;
const SETTINGS: [string, { count?: number; depth?: number; twist?: number }][] = [
  ['default', {}],
  ['fewest, thinnest, least twist', { count: own.count![0], depth: own.depth![0], twist: own.twist![0] }],
  ['most, thinnest, most twist', { count: own.count![1], depth: own.depth![0], twist: own.twist![1] }],
  ['most, thickest, most twist', { count: own.count![1], depth: own.depth![1], twist: own.twist![1] }],
  ['four, 3 mm, 180°', { count: 4, depth: 3, twist: 180 }],
];
const table: string[] = [];
for (const [style, size] of runs) {
  const o = bodyOutline({ style, size, curve: null });
  if (o.diagnostics.refused) continue;
  for (const [name, opts] of SETTINGS) {
    const tag = `${style} ${size}, ${name}`;
    const { mesh, plan, cage } = bodies(o, opts);
    check(`${tag}: the wall is the strong one`, Math.abs(plan.cavity.inset - BODY.wallThick) < 1e-9 || (o.wall > BODY.wallThick && plan.cavity.inset === o.wall), `${plan.cavity.inset}`);
    check(`${tag}: blades at least ${CAGE.widthMin} mm, within the slider`, cage.width >= CAGE.widthMin && cage.blades >= CAGE.bladesMin && cage.blades <= CAGE.bladesMax);
    check(`${tag}: the twist is no more than asked, nor than the body holds`, cage.twist <= Math.max(opts.twist ?? RELIEF_DEFAULTS.cage.twist, CAGE.twistMin) + 1 && cage.twist <= cage.twistMost + 1, `${cage.twist}° of ${cage.twistMost}°`);
    if (cage.twist < (opts.twist ?? RELIEF_DEFAULTS.cage.twist) - 1) check(`${tag}: a capped twist says so`, cage.notes.includes('Twist reduced to print'), cage.notes.join('; '));
    check(`${tag}: at most half the outside open`, cage.open <= CAGE.openMax + 1e-6, `${(100 * cage.open).toFixed(1)} %`);
    if (cage.holes.length) {
      check(`${tag}: every opening at least ${CAGE.holeMin} mm across`, cage.narrowest >= CAGE.holeMin - 1e-6, f1(cage.narrowest));
      check(`${tag}: every opening's side climbs at ${CAGE.climb}° or more (layout)`, cage.climbLeast >= CAGE.climb, f1(cage.climbLeast));
      const blade = narrowestBlade(o, cage);
      check(`${tag}: every blade at least ${CAGE.widthMin} mm wide between openings`, blade >= CAGE.widthMin - 0.05, f1(blade));
      check(`${tag}: no opening in the bands`, cage.holes.every((h) => h.s[0]! >= cage.span[0] - 1e-6 && h.s[h.s.length - 1]! <= cage.span[1] + 1e-6));
    }
    // The solid.
    const r = withScope((keep) => {
      const shell = keep(solidFromMesh(wasm, mesh));
      const cav = keep(solidFromMesh(wasm, reliefCavity(o, plan)));
      const bore = keep(threadBore(wasm, { from: plan.cavity.threadFrom, to: o.height }));
      const plain = keep(shell.subtract(keep(cav.add(bore))));
      const holes = cageCutter(wasm, o, cage, plan.cavity.inset);
      const body = holes ? keep(plain.subtract(keep(holes))) : plain;
      const parts = body.decompose() as any[];
      const pieces = parts.length;
      for (const p of parts) p.delete();
      // The bands: the body under the foot band's top and over the top band's foot is the plain
      // body's (less the depth an opening is cut along the outline's normal, which on a wall that
      // faces up reaches a little lower inside than it starts outside).
      const reach = plan.cavity.inset + 0.6;
      const zLo = at(o, cage.span[0]).z - reach;
      const zHi = at(o, cage.span[1]).z + reach;
      const big = 4 * o.maxR + 10;
      const below = keep(wasm.Manifold.cube([big, big, zLo], false).translate([-big / 2, -big / 2, 0]));
      const above = keep(wasm.Manifold.cube([big, big, o.height - zHi + 2], false).translate([-big / 2, -big / 2, zHi]));
      const lost = Math.abs(keep(plain.intersect(below)).volume() - keep(body.intersect(below)).volume()) + Math.abs(keep(plain.intersect(above)).volume() - keep(body.intersect(above)).volume());
      const m = body.getMesh();
      return { ok: body.status() === 'NoError', genus: body.genus(), pieces, lost, rule: printRule(m, zLo, zHi), tris: body.numTri(), volume: body.volume() };
    });
    check(`${tag}: one closed solid`, r.ok && r.pieces === 1, `${r.pieces} pieces`);
    check(`${tag}: every opening goes through, none into another (genus = openings)`, r.genus === cage.holes.length, `genus ${r.genus}, ${cage.holes.length} openings`);
    check(`${tag}: no face looking down flatter than 40°`, r.rule.faces === 0, `${r.rule.faces} faces, flattest ${f1(r.rule.flattest)}°`);
    check(`${tag}: every edge a blade stands on climbs at 40° or more`, r.rule.bad === 0, `${r.rule.bad} edges, least ${f1(r.rule.least)}°`);
    check(`${tag}: the foot and top bands are whole`, r.lost < 1e-3, `${r.lost.toExponential(1)} mm³`);
    table.push(`${tag.padEnd(46)} N ${String(cage.blades).padStart(2)} w ${cage.width.toFixed(2)} twist ${String(cage.twist).padStart(3)}/${String(cage.twistMost).padStart(3)}° ${String(cage.holes.length).padStart(3)} openings ${(100 * cage.open).toFixed(0).padStart(2)}% open, narrowest ${f1(cage.narrowest)} mm, climb ${f1(cage.climbLeast)}° ${String(r.tris).padStart(6)} tris  ${cage.notes.join('; ')}`);
  }
}
console.log(table.join('\n'));

// The slider's top on each body: what 360° really gives.
{
  const most: string[] = [];
  for (const style of STYLES) {
    const o = bodyOutline({ style, size: 70, curve: null });
    const plan = reliefPlan(o, { pattern: 'cage', twist: 360 });
    most.push(`${style} ${cagePlan(o, plan, { blades: plan.count, width: plan.depth, twist: 360 }).twistMost}°`);
  }
  console.log(`the most twist at 70 mm: ${most.join(', ')}`);
  const o = bodyOutline({ style: 'classic', size: 70, curve: null });
  const plan = reliefPlan(o, { pattern: 'cage' });
  const c = cagePlan(o, plan, { blades: plan.count, width: plan.depth, twist: plan.twist });
  check('the first screen of the cage on the Classic 70 needs no note', c.notes.length === 0, c.notes.join('; '));
  check('the first screen of the cage has openings', c.holes.length >= 16, `${c.holes.length}`);
}

// A mask (a word's box) is kept solid: no opening reaches into it.
{
  const o = bodyOutline({ style: 'classic', size: 70, curve: null });
  const plan = reliefPlan(o, { pattern: 'cage' });
  const mid = 0.5 * (cagePlan(o, plan, { blades: 8, width: 2.4, twist: 80 }).span[0] + cagePlan(o, plan, { blades: 8, width: 2.4, twist: 80 }).span[1]);
  const mask: ReliefMask[] = [{ theta0: -Math.PI / 2 - 0.4, theta1: -Math.PI / 2 + 0.4, s0: mid - 6, s1: mid + 6 }];
  const free = cagePlan(o, plan, { blades: 8, width: 2.4, twist: 80 });
  const kept = cagePlan(o, plan, { blades: 8, width: 2.4, twist: 80, mask });
  let inside = 0;
  for (const h of kept.holes)
    for (let k = 0; k < h.s.length; k++) {
      if (h.s[k]! < mid - 6 - CAGE.patchClear || h.s[k]! > mid + 6 + CAGE.patchClear) continue;
      for (const side of [-1, 1]) {
        const th = h.theta + side * h.half[k]!;
        const x = (((th + Math.PI / 2 + 0.4) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        if (x < 0.8) inside++;
      }
    }
  check('a mask: no opening reaches into it', inside === 0, `${inside} outline points inside`);
  check('a mask: the openings round it stay, closed with points', kept.holes.length >= free.holes.length - 6 && kept.holes.length > 0, `${kept.holes.length} of ${free.holes.length}`);
  check('a mask: what is left still prints (climb, width)', kept.climbLeast >= CAGE.climb && (kept.narrowest >= CAGE.holeMin - 1e-6 || !kept.holes.length));
}

// Coarse while a value moves: fewer triangles, the same openings.
{
  const o = bodyOutline({ style: 'classic', size: 70, curve: null });
  const plan = reliefPlan(o, { pattern: 'cage' });
  const full = cagePlan(o, plan, { blades: plan.count, width: plan.depth, twist: plan.twist });
  const coarse = cagePlan(o, plan, { blades: plan.count, width: plan.depth, twist: plan.twist, resolution: 'coarse' });
  check('coarse: the same openings as full', coarse.holes.length === full.holes.length, `${coarse.holes.length} / ${full.holes.length}`);
  const n = (res: 'full' | 'coarse', c: CagePlan) => withScope((keep) => keep(cageCutter(wasm, o, c, plan.cavity.inset, res)).numTri());
  const nf = n('full', full);
  const nc = n('coarse', coarse);
  check('coarse: a lighter cutter', nc < nf, `${nc} / ${nf} triangles`);
  const t0 = performance.now();
  for (let i = 0; i < 5; i++) cagePlan(o, plan, { blades: plan.count, width: plan.depth, twist: plan.twist });
  const ms = (performance.now() - t0) / 5;
  check('the plan is quick (under 150 ms)', ms < 150, `${ms.toFixed(0)} ms`);
}

// No heap growth over repeated cutters and bodies.
{
  const o = bodyOutline({ style: 'classic', size: 70, curve: null });
  const plan = reliefPlan(o, { pattern: 'cage' });
  const c = cagePlan(o, plan, { blades: plan.count, width: plan.depth, twist: plan.twist });
  const once = () => withScope((keep) => keep(keep(solidFromMesh(wasm, reliefMesh(o, { pattern: 'cage' }, 'coarse').mesh)).subtract(keep(cageCutter(wasm, o, c, plan.cavity.inset, 'coarse')))).numTri());
  once();
  const before = heapInUse(heap);
  for (let i = 0; i < 6; i++) once();
  const grew = heapInUse(heap) - before;
  check('no heap growth over six cutters and bodies', grew < 4096, `${grew} bytes`);
}

console.log(`\ncage: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
