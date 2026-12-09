// The Screwdrivers across its settings: holes the type says and the room they promise, through or
// blind as they should be, the block turned the way a leaning Bin is, nothing over 45 degrees underneath,
// the back plate never opened by a hole, the sizes as reported, the shared checks at every size.
import { HOOK } from '@vostok/pegboard/solids';
import { check, checkBoard, checkHeap, checkMark, checkPart, done, near, solidOf, wasm } from './support.mts';
import { BIT_FLATS, BIT_FLOOR, DRIVERS_BACK, DRIVERS_FROM_BOARD_MIN, DRIVER_FIT, DRIVER_PITCH, HEX_FIT, blockDepth, blockWidth, buildDrivers, driversBack, driversReach, driversWidth, holeCentres, pitchOf, type DriversSpec, type HoleType } from '../src/geometry/drivers';
import { backHeightOf, type MeshOut } from '../src/geometry/build';
import { drivers } from '../src/accessories/drivers';

const BASE: DriversSpec = { kind: 'drivers', holeType: 'driver', size: 8, count: 6, rows: 1, depth: 25, tilt: 0, hang: 'clips', fit: 'standard', color: [10, 92, 213], seed: 'test-seed', board: false };
const sin = (d: number) => Math.sin((d * Math.PI) / 180);

/** How many triangles in front of the back plate, off the bed, face down more than 45 degrees. (The
 *  plate itself holds the mark's voids, whose tops face down, and the mounts.) */
function facingDown(m: MeshOut): number {
  const P = m.vertProperties, I = m.triVerts, n = m.numProp;
  let over = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i]! * n, b = I[i + 1]! * n, c = I[i + 2]! * n;
    if (Math.max(P[a + 2]!, P[b + 2]!, P[c + 2]!) < 0.01 || Math.max(P[a + 1]!, P[b + 1]!, P[c + 1]!) > -2.99) continue;
    const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
    const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l / 2 >= 1e-3 && nz / l < -Math.SQRT1_2 - 1e-3) over++;
  }
  return over;
}

check(pitchOf({ holeType: 'bit', size: 2 }) === 10 && pitchOf({ holeType: 'hex', size: 2 }) === 8 && pitchOf({ holeType: 'hex', size: 8 }) === 12 && DRIVER_PITCH === 28 && pitchOf({ holeType: 'driver', size: 2 }) === 28 && pitchOf({ holeType: 'driver', size: 8 }) === 28 && pitchOf({ holeType: 'driver', size: 10 }) === 35 && pitchOf({ holeType: 'driver', size: 14 }) === 49, 'pitch: what the engine picks, a handle\'s room for a screwdriver');

const types: HoleType[] = ['driver', 'bit', 'hex'];
for (const holeType of types) {
  for (const size of holeType === 'bit' ? [8] : [2, 8, 14]) {
    for (const count of [1, 6, 12]) {
      for (const rows of [1, 4]) {
        for (const depth of [8, 25, 80]) {
          for (const tilt of [0, 15, 30]) {
            for (const hang of ['clips', 'hooks'] as const) {
              const s: DriversSpec = { ...BASE, holeType, size, count, rows, depth, tilt, hang };
              const name = `${holeType} ${size}, ${count} x ${rows}, ${depth} deep, tilt ${tilt}, ${hang}`;
              if (driversWidth(s) > 400) continue;
              const built = buildDrivers(wasm, s);
              checkPart(built, name, { width: driversWidth(s) });
              const r = built.report;
              check(near(r.size[0], driversWidth(s), 0.01) && near(r.size[1], driversReach(s), 0.01) && near(r.size[2], driversBack(s), 0.01), `${name}: the size reported`);
              check(r.supports === (hang === 'hooks' && r.hangers.some((h) => h.v > HOOK.drop)), `${name}: says whether it needs supports`);
              check(driversBack(s) >= backHeightOf(blockDepth(s), depth, tilt) - 1e-9, `${name}: the back as tall as the turned block's top edge`);
              check(facingDown(built.parts[0]!) === 0, `${name}: nothing over 45 degrees underneath`);
              const solid = solidOf(built.parts[0]!);
              const bb = solid.boundingBox();
              check(near(bb.min[1], -driversReach(s), 0.02), `${name}: reaches as far as it says (${bb.min[1].toFixed(2)})`);

              const at = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
                const box = wasm.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
                const hit = solid.intersect(box);
                const v = hit.volume();
                box.delete();
                hit.delete();
                return v;
              };
              // The back: the whole plate stands solid, a hole never opens it. Only away from the mounts' voids.
              if (tilt === 30 && rows === 4 && holeType === 'driver' && size === 14 && depth === 25) {
                const noMark = solidOf(buildDrivers(wasm, { ...s, seed: '' }).parts[0]!);
                const slab = wasm.Manifold.cube([driversWidth(s) - 2, DRIVERS_BACK - 0.02, driversBack(s) - 0.2]).translate([-driversWidth(s) / 2 + 1, -DRIVERS_BACK + 0.01, 0.1]);
                const kept = noMark.intersect(slab);
                check(near(kept.volume(), slab.volume(), 0.1), `${name}: the plate is solid (${kept.volume().toFixed(1)} of ${slab.volume().toFixed(1)})`);
                [noMark, slab, kept].forEach((x) => x.delete());
              }

              // In the block's own frame, turned to where it stands: each hole clear for its whole
              // length through the block, and as wide as it should be.
              const a = tilt;
              const standing = (m: any) => {
                const t = a === 0 ? m : m.rotate([a, 0, 0]);
                const out = t.translate([0, 0, blockDepth(s) * sin(a)]);
                if (t !== m) t.delete();
                return out;
              };
              for (const [cx, cy] of holeCentres(s)) {
                const bore = (holeType === 'bit' ? BIT_FLATS : holeType === 'hex' ? size + HEX_FIT : size) - 0.1;
                const floor = holeType === 'bit' ? BIT_FLOOR : 0;
                const rod = wasm.Manifold.cylinder(depth - floor - 0.02, bore / 2, bore / 2, 32).translate([cx, cy, floor + 0.01]);
                const placed = standing(rod);
                const clash = placed.intersect(solid);
                check(clash.volume() < 0.01, `${name}: the hole is clear (${clash.volume().toFixed(3)} mm3)`);
                [rod, placed, clash].forEach((x) => x.delete());
              }
              if (a === 0) {
                const [cx, cy] = holeCentres(s)[0]!;
                if (holeType === 'bit') {
                  check(near(at(cx - 1, cx + 1, cy - 1, cy + 1, 0.05, BIT_FLOOR - 0.05), 4 * (BIT_FLOOR - 0.1), 0.01), `${name}: a floor`);
                  check(at(cx - 1, cx + 1, cy - 1, cy + 1, BIT_FLOOR + 0.05, depth + 1) < 1e-6, `${name}: a pocket above it`);
                  // Across the flats exactly; corners to the front and back.
                  check(at(cx - BIT_FLATS / 2 + 0.05, cx + BIT_FLATS / 2 - 0.05, cy - 0.2, cy + 0.2, BIT_FLOOR + 0.05, depth + 1) < 1e-6 && at(cx - BIT_FLATS / 2 - 0.3, cx + BIT_FLATS / 2 + 0.3, cy - 0.2, cy + 0.2, BIT_FLOOR + 0.05, depth + 1) > 0.05, `${name}: ${BIT_FLATS} across the flats`);
                  check(at(cx - 0.2, cx + 0.2, cy - (BIT_FLATS / Math.sqrt(3)) + 0.15, cy + (BIT_FLATS / Math.sqrt(3)) - 0.15, BIT_FLOOR + 0.05, depth + 1) < 1e-6, `${name}: corners front and back`);
                } else {
                  check(at(cx - 0.5, cx + 0.5, cy - 0.5, cy + 0.5, -1, depth + 1) < 1e-6, `${name}: right through`);
                  if (holeType === 'hex') {
                    const f = size + HEX_FIT;
                    check(at(cx - f / 2 + 0.05, cx + f / 2 - 0.05, cy - 0.2, cy + 0.2, 0, depth) < 1e-6 && at(cx - f / 2 - 0.3, cx + f / 2 + 0.3, cy - 0.2, cy + 0.2, 0, depth) > 0.05, `${name}: ${f} across the flats`);
                  }
                }
              }
              solid.delete();
            }
          }
        }
      }
    }
  }
}

// The block as asked: across, front to back, and its height in its own frame.
{
  const s = { ...BASE, count: 4, rows: 3 };
  check(blockWidth(s) === 4 * 28 + 4 && blockDepth(s) === 3 + 3 * 28 + 4, 'block: count x pitch + 4, rows x pitch + 4 and the plate');
  check(near(driversReach({ ...s, tilt: 0 }), blockDepth(s), 1e-9), 'flat: the reach is the block');
  check(driversBack({ ...BASE, depth: 8, count: 12 }) >= 12, 'a low wide block still has a back the clips fit on');
}

// Distance from the board: solid from the plate to the first row, whose back edge is exactly that
// far out; the holes still clear; the reach and size grow by it and nothing else.
for (const holeType of types) {
  for (const size of holeType === 'bit' ? [8] : [2, 14]) {
    for (const fromBoard of [DRIVERS_FROM_BOARD_MIN, 15, 40]) {
      for (const tilt of [0, 30]) {
        const s: DriversSpec = { ...BASE, holeType, size, count: 3, rows: 2, depth: 25, tilt, hang: 'hooks', fromBoard };
        const name = `${holeType} ${size}, ${fromBoard} from the board, tilt ${tilt}`;
        const built = buildDrivers(wasm, s);
        checkPart(built, name, { width: driversWidth(s) });
        check(near(built.report.size[1], driversReach(s), 0.01) && near(built.report.size[2], driversBack(s), 0.01), `${name}: the size reported`);
        const back = (holeType === 'driver' ? (size + DRIVER_FIT) / 2 : (holeType === 'bit' ? BIT_FLATS : size + HEX_FIT) / Math.sqrt(3));
        const [cx, cy] = holeCentres(s)[0]!;
        check(near(cy, -(fromBoard + back), 1e-9), `${name}: the first row's back edge ${fromBoard} from the board`);
        check(near(blockDepth(s) - blockDepth({ ...s, fromBoard: fromBoard + 10 }), -10, 1e-9), `${name}: further out by exactly what was added`);
        if (tilt === 0) {
          const solid = solidOf(built.parts[0]!);
          const at = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
            const box = wasm.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
            const hit = solid.intersect(box);
            const v = hit.volume();
            box.delete();
            hit.delete();
            return v;
          };
          const z0 = holeType === 'bit' ? BIT_FLOOR + 0.05 : 0.05;
          check(near(at(cx - 0.05, cx + 0.05, -fromBoard + 0.1, -DRIVERS_BACK, z0, 24.9), 0.1 * (fromBoard - DRIVERS_BACK - 0.1) * (24.9 - z0), 0.01), `${name}: solid between the board and the hole`);
          check(at(cx - 0.05, cx + 0.05, -fromBoard - 0.3, -fromBoard - 0.1, z0, 24.9) < 1e-6, `${name}: the hole starts there`);
          solid.delete();
        }
      }
    }
  }
}
{
  // Today's layout is the distance the plate and the margin give: 3 + 2 + half a 28 pitch - 4.25.
  const s = { ...BASE, count: 4, rows: 3 };
  check(near(blockDepth({ ...s, fromBoard: 14.75 }), blockDepth(s), 1e-9) && near(holeCentres({ ...s, fromBoard: 14.75 })[0]![1], holeCentres(s)[0]![1], 1e-9), 'absent, the old layout');
  check(drivers.defaults.fromBoard === 15 && (drivers.spec(drivers.defaults, { bodyColor: '#000000', fit: 'standard' }, false) as DriversSpec).fromBoard === 15, 'the default: 15 mm from the board, passed to the build');
  check(drivers.coerce({}).fromBoard === 15 && drivers.coerce({ fromBoard: 30 }).fromBoard === 30, 'a project file without it gets the default');
}

// A hole that runs into the plate ends against it.
{
  const s: DriversSpec = { ...BASE, count: 4, rows: 4, size: 14, tilt: 30, depth: 40, seed: '' };
  const solid = solidOf(buildDrivers(wasm, s).parts[0]!);
  const w = driversWidth(s), back = driversBack(s);
  const slab = wasm.Manifold.cube([w - 2, DRIVERS_BACK, back - 0.2]).translate([-w / 2 + 1, -DRIVERS_BACK, 0.1]);
  const kept = solid.intersect(slab);
  check(near(kept.volume(), slab.volume(), 0.1), `the plate stays whole (${kept.volume().toFixed(1)} of ${slab.volume().toFixed(1)})`);
  [solid, slab, kept].forEach((x) => x.delete());
}

checkMark(buildDrivers(wasm, BASE), buildDrivers(wasm, { ...BASE, seed: '' }), 'mark');
checkMark(buildDrivers(wasm, { ...BASE, tilt: 30, rows: 4, count: 2 }), buildDrivers(wasm, { ...BASE, tilt: 30, rows: 4, count: 2, seed: '' }), 'mark, tilted');
checkMark(buildDrivers(wasm, { ...BASE, holeType: 'bit', count: 1, hang: 'hooks' }), buildDrivers(wasm, { ...BASE, holeType: 'bit', count: 1, hang: 'hooks', seed: '' }), 'mark, the narrowest');
checkBoard(buildDrivers(wasm, BASE), buildDrivers(wasm, { ...BASE, board: true }), 'board');
checkHeap((i) => buildDrivers(wasm, { ...BASE, count: 6 + (i % 3), tilt: 30, board: true }), 'heap');

// The ready-mades, the file, the row the type hides, and the count the printer leaves.
for (const r of drivers.ready) {
  const s = { ...drivers.defaults, ...r.settings };
  const built = buildDrivers(wasm, { ...BASE, holeType: s.holeType, size: s.size, count: s.count, rows: s.rows, depth: s.depth });
  checkPart(built, `ready-made ${r.name}`, { width: driversWidth(s as any) });
}
check(drivers.ready.map((r) => r.id).join() === 'bits,screwdrivers,hex-keys,deburring', 'ready-mades: the four');
const rows = (type: HoleType) => {
  const c: any = { size: { hidden: false, setBounds: (_lo: number, _hi: number, label?: string) => { c.size.label = label; } }, tilt: { hidden: false } };
  drivers.refine!(c, { ...drivers.defaults, holeType: type });
  return c;
};
check(rows('hex').size.label === 'Key size' && rows('driver').size.label === 'Shaft thickness', 'refine: the size slider is a key\'s size for hex keys, a shaft\'s thickness for screwdrivers');
const hidden = (type: HoleType) => rows(type).size.hidden;
check(hidden('bit') && !hidden('driver') && !hidden('hex'), 'refine: hole size is hidden for a bit, shown otherwise');
// A long blade through a tilted hole would run into the board: no Tilt for a screwdriver.
check(rows('driver').tilt.hidden && !rows('bit').tilt.hidden && !rows('hex').tilt.hidden, 'refine: Tilt is hidden for a screwdriver');
{
  const shared = { bodyColor: '#0a5cd5', fit: 'standard' as const };
  const of = (holeType: HoleType) => drivers.spec({ ...drivers.defaults, holeType, tilt: '30' }, shared, false) as { tilt: number };
  check(of('driver').tilt === 0 && of('bit').tilt === 30 && of('hex').tilt === 30, 'spec: a screwdriver block is built flat, whatever the Tilt was');
}
check(drivers.coerce({ holeType: 'nail', tilt: '45', depth: 30 }).holeType === 'driver' && drivers.coerce({ tilt: '45' }).tilt === '0' && drivers.coerce({ depth: 30 }).depth === 30 && drivers.coerce({ tilt: '30' }).tilt === '30', 'coerce: a thing it does not know falls back');
check((drivers.spec({ ...drivers.defaults, holeType: 'bit', tilt: '15' }, { bodyColor: '#123456', fit: 'standard' }) as DriversSpec).tilt === 15, 'spec: the tilt is a number');
const bounded = (s = drivers.defaults, w = 232) => {
  let got: [number, number] | null = null;
  drivers.bounds!({ count: { setBounds: (lo: number, hi: number) => { got = [lo, hi]; } } } as any, s, { w, d: 232, h: 250, name: 'A1' });
  return got!;
};
// 28 apart and 4 of margin: eight on a 232 mm plate.
check(bounded()[1] === 8, `bounds: as many screwdrivers as fit a plate (${bounded()[1]})`);
check(bounded({ ...drivers.defaults, holeType: 'bit', count: 12 })[1] === 12, 'bounds: a bit row fits at twelve');
const o = drivers.hangOptions(drivers.defaults);
check(o.auto.across >= 1 && o.auto.rows >= 1, `options: ${JSON.stringify(o)}`);
done('drivers');
