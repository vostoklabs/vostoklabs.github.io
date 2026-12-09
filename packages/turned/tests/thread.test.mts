// The screw thread held to its numbers: the profile, the handedness, every surface printable at
// 45°, the stub inside the bore with exactly the clearance asked for, the ridge, and no heap
// growth. Run: node packages/turned/tests/run.mjs thread
import { pathToFileURL, fileURLToPath } from 'node:url';
import { withScope, csOf, revolve } from '@vostok/manifold';
import { THREAD, THREAD_RADII, threadRadius, threadRing, threadSolid, threadStub, threadBore } from '../src/thread';
// @ts-ignore: a plain .mjs helper shared with the other packages' leak tests
import { captureHeaps, heapInUse } from '../../laser/tests/heap-probe.mjs';

const heaps = captureHeaps();
const root = fileURLToPath(new URL('../../..', import.meta.url));
const Module = (await import(pathToFileURL(`${root}/packages/manifold-noeval/manifold.js`).href)).default;
const wasm = await Module();
wasm.setup();
const heap = heaps[heaps.length - 1];

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

// ---- the profile ------------------------------------------------------------------------------
const P = THREAD.pitch;
check('crest is the major radius', near(threadRadius(0), THREAD.major / 2));
check('crest is 0.6 wide', near(threadRadius(0.3), 5.25) && threadRadius(0.31) < 5.25);
check('root is the minor radius, 0.4 wide', near(threadRadius(P / 2), 4.25) && near(threadRadius(1.3), 4.25) && threadRadius(1.29) > 4.25);
check('flanks are 45°: 0.1 mm along the axis is 0.1 mm of radius', near(threadRadius(0.5) - threadRadius(0.6), 0.1, 1e-9));
check('the profile repeats every pitch', near(threadRadius(0.7), threadRadius(0.7 + P)) && near(threadRadius(-0.7), threadRadius(0.7)));
for (const c of [0.25, 0.35, 0.45]) {
  // A flank shrunk by c along its normal: the distance between the two parallel 45° lines is c.
  const along = (threadRadius(0.8) - threadRadius(0.8, c)) / Math.SQRT2;
  check(`clearance ${c}: crest and root move ${c}, flanks ${c} along their normal`, near(threadRadius(0, c), 5.25 - c) && near(threadRadius(P / 2, c), 4.25 - c) && near(along, c, 1e-9));
}
check('minor and major radii exported', THREAD_RADII.major === 5.25 && THREAD_RADII.minor === 4.25);

// ---- handedness: right-hand, a crest climbs as it turns counter-clockwise --------------------
{
  const ring0 = threadRing(0, 0, 360);
  const ring1 = threadRing(0.75, 0, 360); // a quarter turn up: the same ring turned +90°
  const turned = (i: number) => ring0[(i + 360 - 90) % 360]!;
  let worst = 0;
  for (let i = 0; i < 360; i++) {
    const a = ring1[i]!;
    const b = turned(i);
    worst = Math.max(worst, Math.abs(Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1])));
  }
  check('the ring a quarter-pitch up is the ring turned +90° (right-hand)', worst < 1e-9, `${worst}`);
}

// ---- solids ---------------------------------------------------------------------------------
type Mesh = { numProp: number; vertProperties: Float32Array; triVerts: Uint32Array };
const meshOf = (m: any): Mesh => m.getMesh();
function maxRadius(m: any): number {
  const { vertProperties: v, numProp: np } = meshOf(m);
  let r = 0;
  for (let i = 0; i < v.length; i += np) r = Math.max(r, Math.hypot(v[i]!, v[i + 1]!));
  return r;
}

/** The steepest downward-facing surface, as degrees from horizontal, ignoring flat faces at the
 *  given heights (a bottom resting on the plate, a top). */
function worstOverhang(m: any, flatZ: number[]): number {
  const mesh = meshOf(m);
  const v = mesh.vertProperties;
  const t = mesh.triVerts;
  const np = mesh.numProp;
  let worst = 90;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i]! * np, b = t[i + 1]! * np, c = t[i + 2]! * np;
    const ux = v[b]! - v[a]!, uy = v[b + 1]! - v[a + 1]!, uz = v[b + 2]! - v[a + 2]!;
    const wx = v[c]! - v[a]!, wy = v[c + 1]! - v[a + 1]!, wz = v[c + 2]! - v[a + 2]!;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9 || nz >= 0) continue; // facing up or sideways: no overhang
    const z = (v[a + 2]! + v[b + 2]! + v[c + 2]!) / 3;
    if (flatZ.some((f) => Math.abs(z - f) < 1e-3) && Math.abs(nz / len) > 0.999) continue;
    // Angle of the surface from horizontal: 90° − the normal's angle below horizontal.
    const below = Math.asin(Math.min(1, -nz / len)) * (180 / Math.PI);
    worst = Math.min(worst, 90 - below);
  }
  return worst;
}

const rod = threadSolid(wasm, { from: 0, to: 6 });
check('a rod is one closed solid', rod.status() === 'NoError' && rod.genus() === 0 && rod.volume() > 0);
{
  const b = rod.boundingBox();
  check('the rod reaches the major radius and no further', near(b.max[0], 5.25, 0.01) && b.max[0] <= 5.25 + 1e-4, `${b.max[0]}`);
  check('every surface but the ends is at least 45° from horizontal', worstOverhang(rod, [0, 6]) >= 44.9, `${worstOverhang(rod, [0, 6]).toFixed(2)}°`);
  // The mean radius² of the profile × π × h is the volume of a solid of revolution of it.
  let s = 0;
  const n = 30000;
  for (let i = 0; i < n; i++) s += threadRadius((i / n) * P) ** 2;
  const expected = Math.PI * (s / n) * 6;
  check('the rod holds the volume the profile says', Math.abs(rod.volume() / expected - 1) < 0.003, `${rod.volume().toFixed(2)} vs ${expected.toFixed(2)}`);
}
// A rod cut anywhere is the same helix: two spans make the whole.
{
  const a = threadSolid(wasm, { from: 0, to: 2.3 });
  const b = threadSolid(wasm, { from: 2.3, to: 6 });
  const ab = a.add(b);
  const diff = rod.subtract(ab);
  // Each span samples its own slices, so the facets differ by a hair: 0.1 mm³ over the rod's
  // 80 mm² section is a skin 0.001 mm thick.
  check('two spans of the helix join without a step', diff.volume() < 0.1 && Math.abs(ab.volume() - rod.volume()) < 0.1, `${diff.volume().toFixed(4)} mm³ left`);
  for (const x of [a, b, ab, diff]) x.delete();
}

// ---- the stub in the bore -------------------------------------------------------------------
/** A neck: a tube Ø 14.5 from z 0 to 12, with the bore cut through it. */
function neck(top = 12): any {
  return withScope((keep) => {
    const tube = keep(revolve(wasm, keep(csOf(wasm, [[0, 0], [7.25, 0], [7.25, top], [0, top]])), 180));
    return tube.subtract(keep(threadBore(wasm, { from: 0, to: top })));
  });
}
const nk = neck();
check('the neck is one closed solid', nk.status() === 'NoError' && nk.genus() === 1, `genus ${nk.genus()}`);
check('the bore prints: every surface at least 45° from horizontal', worstOverhang(nk, [0, 12]) >= 44.9, `${worstOverhang(nk, [0, 12]).toFixed(2)}°`);
for (const c of [0.25, 0.35, 0.45]) {
  for (const ridge of [false, true]) {
    const stub = threadStub(wasm, { clearance: c, ridge });
    const label = `fit ${c}${ridge ? ', ridge' : ''}`;
    check(`${label}: the stub is one closed solid`, stub.status() === 'NoError' && stub.genus() === 0);
    const bb = stub.boundingBox();
    check(`${label}: tip on z = 0, top at 5.5`, near(bb.min[2], 0, 1e-4) && near(bb.max[2], 5.5, 1e-4));
    check(`${label}: prints stub down (every surface ≥ 45°)`, worstOverhang(stub, [0, 5.5]) >= 44.9, `${worstOverhang(stub, [0, 5.5]).toFixed(2)}°`);
    // Screwed in a whole number of turns (the helix is fixed in space, so it lines up).
    for (const k of [1, 2]) {
      const placed = stub.translate([0, 0, k * P]);
      const hit = placed.intersect(nk);
      check(`${label}: in the bore ${k} turns down, nothing overlaps`, hit.volume() < 1e-3, `${hit.volume().toFixed(4)} mm³`);
      placed.delete();
      hit.delete();
    }
    stub.delete();
  }
}
{
  // The gap is the clearance ± 0.02: the bore is the nominal thread, so a stub shrunk 0.02
  // clears it and one grown 0.02 hits it, and a stub's clearance is the profile's (checked above).
  for (const [g, hits] of [[0.02, false], [-0.02, true]] as const) {
    const s = threadStub(wasm, { clearance: g, ridge: false });
    const placed = s.translate([0, 0, P]);
    const hit = placed.intersect(nk);
    check(`the bore is the nominal thread: a stub ${g > 0 ? 'shrunk' : 'grown'} 0.02 ${hits ? 'touches' : 'clears'}`, hits ? hit.volume() > 1e-3 : hit.volume() < 1e-3, `${hit.volume().toFixed(4)} mm³`);
    for (const x of [s, placed, hit]) x.delete();
  }
}
{
  // The ridge: only the top 3 mm grows, by 0.12, reaching in at 45°.
  const plain = threadStub(wasm, { clearance: 0.35, ridge: false });
  const ridged = threadStub(wasm, { clearance: 0.35, ridge: true });
  const extra = ridged.subtract(plain);
  const eb = extra.boundingBox();
  check('the ridge adds plastic only in the top 3 mm', extra.volume() > 1 && eb.min[2] >= 5.5 - 3 - 0.05, `${extra.volume().toFixed(2)} mm³ from z ${eb.min[2].toFixed(3)}`);
  const reach = maxRadius(ridged) - maxRadius(plain);
  check('the ridge reaches 0.12 past the stub', near(reach, 0.12, 0.01), reach.toFixed(3));
  for (const x of [plain, ridged, extra]) x.delete();
}

// ---- a wider thread (`major`): the same profile round a wider circle -------------------------
{
  // Left out, or the one thread's own diameter, every radius is what it always was.
  let same = true;
  for (let u = -3; u <= 3; u += 0.05) for (const c of [0, 0.35]) same &&= threadRadius(u, c) === threadRadius(u, c, THREAD.major);
  check('major: the default is the one thread, number for number', same);
  // Ø 62.4, as a jingle bell's halves: the stub's crest and root a Fit inside the bore's, the
  // same 45° profile and pitch, and a stub 1.5 turns long sits in a bore with no overlap.
  const R = 31.2;
  check('major: crest and root on the wider circle', near(threadRadius(0, 0, 2 * R), R) && near(threadRadius(THREAD.pitch / 2, 0, 2 * R), R - THREAD.depth) && near(threadRadius(0, 0.35, 2 * R), R - 0.35));
  check('major: the flanks still 45° (one mm out per mm along)', near(threadRadius(0.5, 0, 2 * R) - threadRadius(0.6, 0, 2 * R), 0.1, 1e-9));
  const stub = threadStub(wasm, { clearance: 0.35, ridge: false, major: 2 * R });
  const body = wasm.Manifold.cylinder(6.5, R + 2, R + 2, 180).translate([0, 0, -0.5]);
  const bore = threadBore(wasm, { from: 0, to: 6, major: 2 * R });
  const nut = body.subtract(bore);
  const clash = stub.intersect(nut);
  const grown = threadStub(wasm, { clearance: -0.05, ridge: false, major: 2 * R });
  const tight = grown.intersect(nut);
  check('major: the wide stub turns in the wide bore with no overlap', clash.volume() < 1e-3, clash.volume().toExponential(1));
  check('major: and is engaged (grown past the bore it overlaps)', tight.volume() > 1, tight.volume().toFixed(1));
  for (const x of [stub, body, bore, nut, clash, grown, tight]) x.delete();
}

// ---- nothing left in the heap ----------------------------------------------------------------
{
  const leakOf = (run: () => void) => {
    for (let i = 0; i < 2; i++) run();
    const before = heapInUse(heap);
    for (let i = 0; i < 5; i++) run();
    return (heapInUse(heap) - before) / 5;
  };
  for (const [label, run] of [
    ['threadStub with the ridge', () => threadStub(wasm, { clearance: 0.35 }).delete()],
    ['threadBore', () => threadBore(wasm, { from: 0, to: 8 }).delete()],
  ] as const) {
    const o = leakOf(run);
    check(`${label} leaves nothing in the heap`, Number.isFinite(o) && o <= 0, `${o.toFixed(0)} B a call`);
  }
}
rod.delete();
nk.delete();

console.log(`\nthread: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
