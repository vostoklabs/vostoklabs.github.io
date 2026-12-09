// The Hook across its settings, in node with manifold-3d: on hooks in one column, one closed solid
// that fits through a slot, as far out as asked, its lips on the lattice, lying flat as it prints with
// no layer in the air; on clips or several columns, a back plate standing up with the arm on the bed;
// nothing but the mounts behind the back, the mark buried in it, and a rebuild that hands the WASM
// heap back.
import Module from 'manifold-3d';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import { FITS, SLOT, fitsLattice, isSlot, type HangCount } from '@vostok/pegboard';
import { HOOK, hangersOf } from '@vostok/pegboard/solids';
import { HOOK_ARM, HOOK_ARM_WIDE, HOOK_COUNT, HOOK_PLATE, HOOK_PLATE_SPAN, buildHook, hookBack, hookLines, hookSpan, isFlatHook, type HookShape, type HookSpec } from '../src/geometry/hook';

const heaps = captureHeaps();
const wasm: any = await Module();
wasm.setup();

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    if (failures <= 30) console.error('FAIL', what);
  }
}
const near = (a: number, b: number, tol = 1e-3) => Math.abs(a - b) <= tol;
const solidOf = (m: { vertProperties: Float32Array; triVerts: Uint32Array; numProp: number }) =>
  new wasm.Manifold(new wasm.Mesh({ numProp: m.numProp, vertProperties: m.vertProperties, triVerts: m.triVerts }));

const SHAPES: HookShape[] = ['peg', 'short-j', 'long-j', 'double', 'angled'];
const BASE: HookSpec = { kind: 'hook', shape: 'short-j', reach: 40, fit: 'standard', color: [10, 92, 213], seed: 'test-seed', board: false };

for (const shape of SHAPES) {
  for (const reach of [20, 28, 40, 75, 150]) {
    for (const fit of ['snug', 'standard', 'loose'] as const) {
      const name = `${shape} reach ${reach} ${fit}`;
      const built = buildHook(wasm, { ...BASE, shape, reach, fit });
      const hung = solidOf(built.hung![0]!);
      const flat = solidOf(built.parts[0]!);
      for (const [word, s] of [['hung', hung], ['flat', flat]] as const) {
        const pieces = s.decompose();
        check(s.status() === 'NoError' && pieces.filter((p: any) => p.volume() > 0).length === 1, `${name}: ${word}, one valid solid`);
        pieces.forEach((p: any) => p.delete());
      }
      const h = hung.boundingBox();
      // Thin enough to go through the slot whole.
      check(near(h.max[0] - h.min[0], HOOK.w, 0.001) && HOOK.w < SLOT.w, `${name}: ${HOOK.w} mm across, through a ${SLOT.w} mm slot`);
      check(near(h.min[1], -reach, 0.02), `${name}: reaches as far as asked (${h.min[1].toFixed(2)})`);
      check(near(h.max[1], FITS[fit].gap + HOOK.lip, 0.001), `${name}: its lip behind the board`);
      check(h.max[2] <= HOOK_PLATE_SPAN.high + 0.001, `${name}: nothing over the top of the plate (${h.max[2].toFixed(2)})`);
      // A flat outline: the same area on every layer, so nothing can start in the air.
      const f = flat.boundingBox();
      check(near(f.min[2], 0, 0.001) && near(f.max[2], HOOK.w, 0.001), `${name}: lying on its side, on the bed`);
      check(near(flat.volume(), hung.volume(), 0.5), `${name}: lying down is the same solid`);
      const area = (z: number) => { const c = flat.slice(z); const a = c.area(); c.delete(); return a; };
      const a0 = area(0.1);
      // The mark's seven voids are under 0.4 mm2 each across any one layer.
      check([0.5, 1, 2, 3.5, 4.5].every((z) => near(area(z), a0, 3)), `${name}: every layer is the same outline`);
      check(built.report.footprint[1] <= reach + FITS[fit].gap + HOOK.lip + 0.01, `${name}: footprint as long as it reaches`);
      // Its frame maps the one onto the other.
      const m = built.report.flatMatrix!;
      const hv = built.hung![0]!.vertProperties, fv = built.parts[0]!.vertProperties;
      const n = built.hung![0]!.numProp;
      const mapped: [number, number, number] = [m[0]! * hv[0]! + m[4]! * hv[1]! + m[8]! * hv[2]! + m[12]!, m[1]! * hv[0]! + m[5]! * hv[1]! + m[9]! * hv[2]! + m[13]!, m[2]! * hv[0]! + m[6]! * hv[1]! + m[10]! * hv[2]! + m[14]!];
      let found = false;
      for (let i = 0; i < fv.length && !found; i += n) found = Math.hypot(fv[i]! - mapped[0], fv[i + 1]! - mapped[1], fv[i + 2]! - mapped[2]) < 0.01;
      check(found, `${name}: the print frame's matrix lands a corner on a corner`);
      hung.delete();
      flat.delete();
    }
  }
}

// A lip over a peg, a slot pitch apart in one column, each stem on a real slot.
{
  const { report } = buildHook(wasm, BASE);
  check(report.hangers.length === 2 && report.hooks === 1 && report.pegs === 1 && report.clips === 0 && !report.supports, 'a lip and a peg, no clips, no supports');
  const [a, b] = report.hangers as [{ u: number; v: number }, { u: number; v: number }];
  // Behind the board there is only the top stem's lip: the stem below is a straight peg.
  const hung = solidOf(buildHook(wasm, BASE).hung![0]!);
  const back = hung.trimByPlane([0, 1, 0], FITS.standard.gap + 0.01);
  const bb = back.boundingBox();
  check(!back.isEmpty() && bb.min[2] >= b.v - HOOK.drop - 0.01 && bb.max[2] <= b.v + HOOK.stem + 0.01, `the lip on top, a peg below (behind the board: ${bb.min[2].toFixed(1)} to ${bb.max[2].toFixed(1)})`);
  back.delete();
  hung.delete();
  check(b.v - a.v === 40 && fitsLattice(b.u - a.u, b.v - a.v) && isSlot(280, 300) && isSlot(280, 300 - 40), `lips: 40 mm apart, both on slots (${a.v}, ${b.v})`);
  check(!report.loosened && report.fit === 'standard', 'lips: a hook only drops in, the fit is never eased');
}

// The arm's lines stay inside what was asked.
for (const shape of SHAPES) {
  for (const reach of [20, 150]) {
    const pts = hookLines(shape, reach).flat();
    check(Math.min(...pts.map((p) => p[0])) >= -reach, `${shape} ${reach}: the line stays inside the reach`);
  }
}

// The mark: seven voids buried in the plate.
for (const shape of SHAPES) {
  const marked = solidOf(buildHook(wasm, { ...BASE, shape }).hung![0]!);
  const plain = solidOf(buildHook(wasm, { ...BASE, shape, seed: '' }).hung![0]!);
  const voids = plain.subtract(marked);
  const n = voids.decompose();
  check(n.length === 7, `mark, ${shape}: seven voids (${n.length})`);
  check(marked.genus() === plain.genus() - n.length, `mark, ${shape}: every void a closed bubble`);
  const b = voids.boundingBox();
  check(b.max[1] < 0 && b.min[1] > -HOOK_PLATE && b.max[0] < HOOK.w / 2 && b.min[0] > -HOOK.w / 2, `mark, ${shape}: inside the plate`);
  check(buildHook(wasm, { ...BASE, shape }).report.voids === 7, `mark, ${shape}: reported`);
  n.forEach((x: any) => x.delete());
  [voids, marked, plain].forEach((x) => x.delete());
}

// The piece of board, for the screen only.
{
  check(buildHook(wasm, BASE).board === null, 'board: only when asked');
  const b = buildHook(wasm, { ...BASE, board: true }).board!;
  check(!!b && b.triVerts.length > 0, 'board: built when asked');
}

// The back is flat: behind y = 0, nothing but the stems of the mounts (or the clips' prongs).
{
  const sliced = (solid: any) => {
    const box = wasm.Manifold.cube([400, 0.1, 400]).translate([-200, 0.001, -100]);
    const hit = solid.intersect(box);
    const v = hit.volume();
    box.delete();
    hit.delete();
    return v / 0.1;
  };
  for (const shape of SHAPES) {
    for (const reach of [20, 40, 150]) {
      const flat = solidOf(buildHook(wasm, { ...BASE, shape, reach }).hung![0]!);
      // Two stems, each the width of the hook and as tall as the stem.
      check(near(sliced(flat), 2 * HOOK.w * HOOK.stem, 0.02), `back, ${shape} ${reach}: only the two stems pass y = 0 (${sliced(flat).toFixed(2)})`);
      flat.delete();
      const clipped = buildHook(wasm, { ...BASE, shape, reach, hang: 'clips' });
      const plate = solidOf(clipped.parts[0]!);
      const clips = clipped.report.hangers.length;
      // A clip passes y = 0 as its two prongs, each the prong's thickness and the clip's height.
      check(near(sliced(plate), clips * 2 * 1.5 * 12, 0.3), `back, clips, ${shape} ${reach}: only the prongs pass y = 0 (${sliced(plate).toFixed(2)})`);
      plate.delete();
    }
  }
}

// Every count the steppers offer: a whole part, its mounts on the lattice, and the right way up.
const COUNTS: HangCount[] = [];
for (let across = HOOK_COUNT.min.across; across <= HOOK_COUNT.max.across; across++)
  for (let rows = HOOK_COUNT.min.rows; rows <= HOOK_COUNT.max.rows; rows++) COUNTS.push({ across, rows });
for (const shape of SHAPES) {
  for (const hang of ['clips', 'hooks'] as const) {
    for (const count of COUNTS) {
      for (const reach of [20, 60, 150]) {
        const name = `${shape} ${hang} ${count.across} x ${count.rows} reach ${reach}`;
        const built = buildHook(wasm, { ...BASE, shape, hang, hangCount: count, reach });
        const flat = isFlatHook(hang, count);
        const solid = solidOf(built.parts[0]!);
        const pieces = solid.decompose();
        check(solid.status() === 'NoError' && pieces.filter((p: any) => p.volume() > 0).length === 1, `${name}: one valid solid`);
        pieces.forEach((p: any) => p.delete());
        const r = built.report;
        const expected = count.across * count.rows === 1 ? 2 : count.across * count.rows;
        check(r.hangers.length === expected, `${name}: ${expected} mounts (${r.hangers.length})`);
        check(hang === 'hooks' ? r.hooks === (flat ? 1 : expected) && r.clips === 0 : r.clips === expected && r.hooks === 0, `${name}: the mounts asked for`);
        check(r.hangers.every((a, i) => r.hangers.slice(i + 1).every((c) => fitsLattice(c.u - a.u, c.v - a.v))), `${name}: every mount on the lattice`);
        check(built.report.voids === 7, `${name}: the mark`);
        check(flat === !!built.hung, `${name}: lies down only when it is the flat hook`);
        if (!flat) {
          const b = solid.boundingBox();
          const { width, height } = hookBack(hang, count, shape);
          check(near(b.min[2], 0, 0.001), `${name}: on the bed`);
          check(near(b.min[1], -reach, 0.02), `${name}: as far out as asked (${b.min[1].toFixed(2)})`);
          check(near(b.max[0] - b.min[0], width, 0.01) && b.max[2] <= Math.max(height, b.max[2]) + 0.001, `${name}: the plate as wide as the mounts ask (${(b.max[0] - b.min[0]).toFixed(2)})`);
          // The arm starts on the bed, so the part stands with no layer in the air under the arm.
          const low = solid.slice(0.1);
          const armOnBed = low.area() > HOOK_ARM_WIDE * (reach - HOOK_PLATE) * 0.8;
          low.delete();
          check(armOnBed, `${name}: the arm lies on the bed`);
          const lifted = hang === 'hooks' && r.hangers.some((h) => h.v - HOOK.drop > 1e-9);
          check(r.supports === (lifted || shape === 'double'), `${name}: says whether it needs supports (${r.supports})`);
        } else check(!r.supports, `${name}: the flat hook needs no supports`);
        solid.delete();
      }
    }
  }
}
check(JSON.stringify(hangersOf(14, 52, 'clips', { across: 1, rows: 2 }).map((c) => c.v)) === '[0,40]', 'plate: two clips 40 apart on a narrow back');
check(isFlatHook('hooks', { across: 1, rows: 3 }) && !isFlatHook('hooks', { across: 2, rows: 2 }) && !isFlatHook('clips', { across: 1, rows: 2 }) && !isFlatHook('hooks', { across: 1, rows: 1 }), 'flat: only hooks in one column, at least two');
check(hookSpan(2).high === HOOK_PLATE_SPAN.high && hookSpan(3).high === HOOK_PLATE_SPAN.high + 40 && HOOK_ARM === 5, 'flat: a lip more makes the plate 40 taller');

// A rebuild hands the heap back.
{
  const heap = heaps.at(-1)!;
  buildHook(wasm, { ...BASE, board: true });
  const before = heapInUse(heap);
  for (let i = 0; i < 10; i++) buildHook(wasm, { ...BASE, reach: 40 + i, board: true });
  for (let i = 0; i < 10; i++) buildHook(wasm, { ...BASE, reach: 40 + i, board: true, hang: 'clips', hangCount: { across: 2, rows: 2 } });
  const grew = heapInUse(heap) - before;
  check(Number.isFinite(grew) && grew <= 0, `ten rebuilds leave nothing in the WASM heap (${grew} B)`);
}

if (failures) {
  console.error(`${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`hook: ${checks} checks passed`);
