// The Tape holder across its settings: the shared checks at every size, an arm as long and as round
// as it says, a roll that slides on up to the bump and no further without a push.
import { HOOK } from '@vostok/pegboard/solids';
import { check, checkBoard, checkHeap, checkMark, checkPart, done, near, solidOf, wasm } from './support.mts';
import { ARM_HEIGHT_MAX, ARM_WIDTH_MAX, BUMP_LENGTH, BUMP_OVER, TAPE_BACK, armHeight, armLength, armRadius, buildTape, crestRadius, tapeBack, tapeReach, tapeWidth, type TapeSpec } from '../src/geometry/tape';
import { tape } from '../src/accessories/tape';

const BASE: TapeSpec = { kind: 'tape', rollWidth: 19, core: 25, count: 1, hang: 'clips', fit: 'standard', color: [10, 92, 213], seed: 'test-seed', board: false };

/** How much of a box is solid, mm3. */
const inBox = (solid: any, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
  const box = wasm.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
  const hit = solid.intersect(box);
  const v = hit.volume();
  box.delete();
  hit.delete();
  return v;
};
/** Every face off the bed in front of the plate (whose mark is bubbles inside it) leans no further than
 *  45 degrees over. */
function noOverhang(mesh: { vertProperties: Float32Array; triVerts: Uint32Array; numProp: number }): boolean {
  const v = (i: number) => [mesh.vertProperties[i * mesh.numProp]!, mesh.vertProperties[i * mesh.numProp + 1]!, mesh.vertProperties[i * mesh.numProp + 2]!] as const;
  for (let t = 0; t < mesh.triVerts.length; t += 3) {
    const a = v(mesh.triVerts[t]!), b = v(mesh.triVerts[t + 1]!), c = v(mesh.triVerts[t + 2]!);
    if (Math.max(a[1], b[1], c[1]) > -TAPE_BACK - 0.01 || Math.min(a[2], b[2], c[2]) < 0.01) continue;
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (nz / Math.hypot(nx, ny, nz) < -Math.SQRT1_2 - 0.03) return false;
  }
  return true;
}
/** The tube of a roll's core, along the arm, `y1` to `y0`, its top just clear of the arm's. */
function coreTube(s: TapeSpec, y0: number, y1: number) {
  const ri = s.core / 2, cz = armHeight(s.core) - ri + 0.02;
  const outer = wasm.Manifold.cylinder(y0 - y1, ri + 3, ri + 3, 128), inner = wasm.Manifold.cylinder(y0 - y1 + 2, ri, ri, 128).translate([0, 0, -1]);
  const tube = outer.subtract(inner).rotate([90, 0, 0]).translate([0, y0, cz]);
  outer.delete();
  inner.delete();
  return tube;
}

for (const rollWidth of [5, 19, 80]) {
  for (const core of [20, 25, 50, 76, 80]) {
    for (const count of [1, 2, 3]) {
      for (const hang of ['clips', 'hooks'] as const) {
        const s: TapeSpec = { ...BASE, rollWidth, core, count, hang };
        const name = `${rollWidth} x ${core} x ${count} ${hang}`;
        const built = buildTape(wasm, s);
        checkPart(built, name, { width: tapeWidth(s) });
        const r = built.report;
        check(near(r.size[0], tapeWidth(s), 0.01) && near(r.size[1], tapeReach(s), 0.01) && near(r.size[2], tapeBack(s), 0.01), `${name}: the size reported`);
        check(tapeBack(s) >= (hang === 'hooks' ? 60 : 52), `${name}: the back is tall enough for two rows`);
        check(r.hangers.length >= 2 && new Set(r.hangers.map((h) => h.v)).size >= 2, `${name}: two rows of mounts`);
        check(r.supports === (hang === 'hooks' && r.hangers.some((h) => h.v > HOOK.drop)), `${name}: says whether it needs supports`);
        check(noOverhang(built.parts[0]!), `${name}: nothing on the arm needs a support`);

        const solid = solidOf(built.parts[0]!);
        const box = solid.boundingBox();
        check(near(box.min[1], -TAPE_BACK - armLength(s), 0.02), `${name}: the arm is ${armLength(s)} long (${box.min[1].toFixed(2)})`);
        check(near(armLength(s), count * (rollWidth + 1) + 6, 1e-9), `${name}: the arm's sum`);

        const h = armHeight(core), ar = armRadius(core), cz = h - ar;
        const stop = -TAPE_BACK - count * (rollWidth + 1);
        check(h <= ARM_HEIGHT_MAX + 1e-9, `${name}: the arm no taller than the cap`);
        // A slice of the arm in the middle of the roll's room: flat on the bed, no wider than the cap.
        const yA = -TAPE_BACK - 2, slab = wasm.Manifold.cube([200, 0.5, 200]).translate([-100, yA - 0.5, -50]);
        const bar = solid.intersect(slab);
        const bb = bar.boundingBox();
        check(near(bb.min[2], 0, 0.01), `${name}: the arm lies on the bed`);
        check(near(bb.max[2], h, 0.05), `${name}: the arm is ${h.toFixed(2)} high (${bb.max[2].toFixed(2)})`);
        check(bb.max[0] - bb.min[0] <= ARM_WIDTH_MAX + 0.01, `${name}: the arm no wider than the cap`);
        slab.delete();
        bar.delete();
        // The arm's top is the round: solid just under it, empty just over it, a little off centre.
        const surface = (x: number, radius: number) => cz + Math.sqrt(radius * radius - x * x);
        const surfaceAt = (x: number, radius: number, y: number) => {
          const z = surface(x, radius);
          return { under: inBox(solid, x - 0.05, x + 0.05, y - 0.25, y + 0.25, z - 0.3, z - 0.15), over: inBox(solid, x - 0.05, x + 0.05, y - 0.25, y + 0.25, z + 0.15, z + 0.3) };
        };
        for (const x of [0, Math.min(5, ar - 2)]) {
          const a = surfaceAt(x, ar, yA);
          check(near(a.under, 0.1 * 0.5 * 0.15, 1e-3) && a.over < 1e-6, `${name}: the arm's top is the core's curve at x = ${x}`);
        }
        const crest = stop - BUMP_LENGTH / 2;
        const c = surfaceAt(0, crestRadius(core), crest);
        check(near(c.under, 0.1 * 0.5 * 0.15, 1e-3) && c.over < 1e-6, `${name}: the crest stands ${BUMP_OVER} outside the core`);

        // A core the size it says slides on as far as the bump, and is caught on the way past it.
        const room = coreTube(s, -TAPE_BACK - 0.02, stop + 0.1);
        const fits = room.intersect(solid);
        check(fits.volume() < 1e-3, `${name}: a roll goes on up to the bump (${fits.volume().toFixed(3)} mm3)`);
        const past = coreTube(s, -TAPE_BACK - 0.02, stop - BUMP_LENGTH + 0.5);
        const caught = past.intersect(solid);
        check(caught.volume() > 0.01, `${name}: the bump catches a roll (${caught.volume().toFixed(3)} mm3)`);
        [room, fits, past, caught, solid].forEach((x) => x.delete());

        const item = solidOf(built.item![0]!);
        const pieces = item.decompose();
        check(pieces.length === count, `${name}: a ring per roll (${pieces.length})`);
        pieces.forEach((p: any) => p.delete());
        item.delete();
      }
    }
  }
}

checkMark(buildTape(wasm, BASE), buildTape(wasm, { ...BASE, seed: '' }), 'mark');
checkBoard(buildTape(wasm, BASE), buildTape(wasm, { ...BASE, board: true }), 'board');
checkHeap((i) => buildTape(wasm, { ...BASE, core: 25 + i * 5, count: 1 + (i % 3), board: true }), 'heap');

// The screen's side: the limits follow the printer and each other, and the ready-mades say what they should.
function slideLimits(room: { w: number; d: number; h: number; name: string }, s = tape.defaults) {
  const seen: Record<string, [number, number]> = {};
  const slide = (k: string) => ({ setBounds: (lo: number, hi: number) => { seen[k] = [lo, hi]; } });
  tape.bounds!({ rollWidth: slide('rollWidth'), count: slide('count') } as any, s, room);
  return seen;
}
const A1 = { w: 244, d: 244, h: 256, name: 'A1' }, MINI = { w: 168, d: 168, h: 180, name: 'A1 mini' };
const a = slideLimits(A1);
check(a.rollWidth![1] === 80 && a.count![1] === 3, `bounds, A1: ${JSON.stringify(a)}`);
const crowded = slideLimits(A1, { ...tape.defaults, rollWidth: 80, count: 3 });
check(crowded.rollWidth![1] === 73 && crowded.count![1] === 2, `bounds, three rolls: ${JSON.stringify(crowded)}`);
const small = slideLimits(MINI, { ...tape.defaults, rollWidth: 80, count: 1 });
check(small.rollWidth![1] === 80 && small.count![1] === 1, `bounds, A1 mini: ${JSON.stringify(small)}`);
check(tape.defaults.rollWidth === 19 && tape.defaults.core === 25 && tape.defaults.count === 1, 'defaults');
const ready = Object.fromEntries(tape.ready.map((r) => [r.id, r.settings]));
check(ready.desk!.rollWidth === 19 && ready.desk!.core === 25, 'desk ready-made');
check(ready.masking!.rollWidth === 48 && ready.masking!.core === 76, 'masking ready-made');
check(ready.packing!.rollWidth === 50 && ready.packing!.core === 76, 'packing ready-made');
check(tape.readyHeading === 'Ready-made tape holders' && !tape.draft && tape.rail.size!.join() === 'rollWidth,core,count' && !tape.rail.shape, 'on the screen');
const loaded = tape.coerce({ core: 76, count: 'two', hang: 'hooks' });
check(loaded.core === 76 && loaded.count === 1 && loaded.hang === 'hooks', 'coerce holds to what it knows');
const o = tape.hangOptions(tape.defaults);
check(o.max.rows === 2 && o.auto.rows === 2, `options: ${JSON.stringify(o)}`);
const arrows = tape.arrows({ accessory: 'tape', s: tape.defaults, shared: { bodyColor: '#000000', fit: 'standard' }, result: buildTape(wasm, BASE), diagnostics: [] }, '3d')!;
check(arrows.labels.y === 'Roll width 19 mm' && tape.sizes.y!.key === 'rollWidth' && near(arrows.max[1] - arrows.min[1], 19), 'the arrow along the arm presses Roll width');
done('tape');
