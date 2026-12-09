// The Round holder across its settings: every cup the room it should have, the row as wide as it says,
// the shared checks at every size, and how many it can hold.
import { FITS } from '@vostok/pegboard';
import { HOOK, heightFloorOf } from '@vostok/pegboard/solids';
import { check, checkBoard, checkHeap, checkMark, checkPart, done, near, solidOf, wasm } from './support.mts';
import { ROUND_BACK, ROUND_FIT, ROUND_FLOOR, ROUND_WALL, boreOf, buildRound, roundBack, roundReach, roundWidth, type RoundSpec } from '../src/geometry/round';
import { round } from '../src/accessories/round';

const BASE: RoundSpec = { kind: 'round', diameter: 33, depth: 60, count: 3, hang: 'clips', fit: 'standard', color: [10, 92, 213], seed: 'test-seed', board: false };

for (const diameter of [8, 33, 66.5, 120]) {
  for (const depth of [15, 60, 200]) {
    for (const count of [1, 2, 8]) {
      for (const hang of ['clips', 'hooks'] as const) {
        const s: RoundSpec = { ...BASE, diameter, depth, count, hang };
        const name = `${diameter} x ${depth} x ${count} ${hang}`;
        if (roundWidth(s) > 400) continue;
        const built = buildRound(wasm, s);
        checkPart(built, name, { width: roundWidth(s) });
        const r = built.report;
        check(near(r.size[0], roundWidth(s), 0.01) && near(r.size[1], roundReach(s), 0.01) && near(r.size[2], roundBack(s), 0.01), `${name}: the size reported`);
        check(r.supports === (hang === 'hooks' && r.hangers.some((h) => h.v > HOOK.drop)), `${name}: says whether it needs supports`);
        check(roundBack(s) >= depth && roundBack(s) >= heightFloorOf(roundWidth(s), hang), `${name}: the back carries two mounts`);
        // The first cup: its middle at the height of the floor plus a little is empty, and the floor solid.
        const solid = solidOf(built.parts[0]!);
        const inner = s.diameter + ROUND_FIT;
        const row = s.count * (inner + ROUND_WALL) + ROUND_WALL;
        const x = -row / 2 + ROUND_WALL + inner / 2;
        const y = -ROUND_BACK - inner / 2;
        const at = (z0: number, z1: number) => {
          const box = wasm.Manifold.cube([1, 1, z1 - z0]).translate([x - 0.5, y - 0.5, z0]);
          const hit = solid.intersect(box);
          const v = hit.volume();
          box.delete();
          hit.delete();
          return v;
        };
        check(at(ROUND_FLOOR + 0.1, depth - 1) < 1e-6 && near(at(0, ROUND_FLOOR), ROUND_FLOOR, 0.01), `${name}: a cup with a floor`);
        // A bar the size of the bore, standing in the cup at its side, goes in clear.
        const tool = wasm.Manifold.cylinder(depth, s.diameter / 2, s.diameter / 2, 64).translate([x, y, ROUND_FLOOR + 0.01]);
        const clash = tool.intersect(solid);
        check(clash.volume() < 1e-3, `${name}: what it holds fits (${clash.volume().toFixed(3)} mm3)`);
        tool.delete();
        clash.delete();
        solid.delete();
      }
    }
  }
}

checkMark(buildRound(wasm, BASE), buildRound(wasm, { ...BASE, seed: '' }), 'mark');
checkBoard(buildRound(wasm, BASE), buildRound(wasm, { ...BASE, board: true }), 'board');
check(buildRound(wasm, BASE).item!.length === 1, 'item: what it holds is drawn');
checkHeap((i) => buildRound(wasm, { ...BASE, diameter: 33 + i, board: true }), 'heap');

// The clearance: the room all round what it holds. Absent, the cup is as it always was; set, a bar
// that much wider all round still goes in clear, and one a little wider than that does not.
check(boreOf({ diameter: 33 }) === 33 + ROUND_FIT && round.defaults.clearance === ROUND_FIT / 2, `clearance: the default is the old fit (${boreOf({ diameter: 33 })})`);
for (const clearance of [0, 1.5, 3]) {
  const s: RoundSpec = { ...BASE, count: 1, clearance };
  const solid = solidOf(buildRound(wasm, s).parts[0]!);
  const y = -ROUND_BACK - boreOf(s) / 2;
  const bar = (r: number) => {
    const tool = wasm.Manifold.cylinder(s.depth, r, r, 96).translate([0, y, ROUND_FLOOR + 0.01]);
    const hit = tool.intersect(solid);
    const v = hit.volume();
    tool.delete();
    hit.delete();
    return v;
  };
  check(near(roundWidth(s), boreOf(s) + 2 * ROUND_WALL, 0.01) && bar(s.diameter / 2 + clearance - 0.05) < 1e-3 && bar(s.diameter / 2 + clearance + 0.3) > 1, `clearance ${clearance}: the cup is that much wider all round`);
  solid.delete();
}

// The fit, the count, and the project file.
for (const fit of ['snug', 'standard', 'loose'] as const) check(buildRound(wasm, { ...BASE, fit }).report.fit === (fit === 'standard' || fit === 'snug' ? fit : 'loose') || buildRound(wasm, { ...BASE, fit }).report.loosened, `fit ${fit}: built or eased`);
check(FITS.standard.gap === 5.1, 'the standard gap is what the clips were checked at');
const o = round.hangOptions({ ...round.defaults, count: 3 });
check(o.max.across >= 2 && o.auto.rows >= 1, `options: ${JSON.stringify(o)}`);
done('round');
