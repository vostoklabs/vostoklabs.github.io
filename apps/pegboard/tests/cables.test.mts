// Cable clips across their settings: the shared checks, every ring round the cable with the opening
// narrower than the cable, the plate as big as it needs, and nothing that needs a support.
import { HOOK, heightFloorOf } from '@vostok/pegboard/solids';
import { DIAGONAL_WIDTH } from '@vostok/pegboard';
import { check, checkBoard, checkHeap, checkMark, checkPart, done, near, solidOf, wasm } from './support.mts';
import { CABLES_BACK, CABLES_OPENING, CABLES_RUN, CABLES_TALL, CABLES_WALL, buildCables, cableBore, cablePitch, cablesBack, cablesWidth, type CableDirection, type CablesSpec } from '../src/geometry/cables';
import type { MeshOut } from '../src/geometry/build';
import { cables } from '../src/accessories/cables';

const BASE: CablesSpec = { kind: 'cables', cable: 6, count: 4, direction: 'across', hang: 'clips', fit: 'standard', color: [10, 92, 213], seed: 'test-seed', board: false };

/** Is there solid at this point? */
const solidAt = (solid: any, x: number, y: number, z: number) => {
  const box = wasm.Manifold.cube([0.04, 0.04, 0.04]).translate([x - 0.02, y - 0.02, z - 0.02]);
  const hit = solid.intersect(box);
  const v = hit.volume();
  box.delete();
  hit.delete();
  return v > 1e-7;
};

/** The steepest underside in front of the plate, off the bed: 1 is flat, 0.707 is 45 degrees. */
function worstUnderside(m: MeshOut, front: number): number {
  const v = m.vertProperties, t = m.triVerts, k = m.numProp;
  let worst = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i]! * k, t[i + 1]! * k, t[i + 2]! * k];
    if (Math.max(v[a + 1]!, v[b + 1]!, v[c + 1]!) > front + 1e-6) continue;
    if (Math.max(v[a + 2]!, v[b + 2]!, v[c + 2]!) < 0.05) continue;
    const ux = v[b]! - v[a]!, uy = v[b + 1]! - v[a + 1]!, uz = v[b + 2]! - v[a + 2]!;
    const wx = v[c]! - v[a]!, wy = v[c + 1]! - v[a + 1]!, wz = v[c + 2]! - v[a + 2]!;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-9) worst = Math.max(worst, -nz / len);
  }
  return worst;
}

const R = (c: number) => cableBore(c) / 2 + CABLES_WALL;
const ringsAt = (s: CablesSpec) => Array.from({ length: s.count }, (_, i) => i);
/** A ring's centre (y, and x or z along the strip), as the builder puts it. */
const ringY = (s: CablesSpec) => -CABLES_BACK + 0.5 - R(s.cable);
const ringX = (s: CablesSpec, i: number) => (i - (s.count - 1) / 2) * cablePitch(s);
const ringZ = (s: CablesSpec, i: number) => R(s.cable) + i * cablePitch(s);

/** A cable-sized bar along the ring's axis clears the ring. */
function cableClears(solid: any, s: CablesSpec, i: number, name: string) {
  const r = s.cable / 2;
  const bar = s.direction === 'across'
    ? wasm.Manifold.cylinder(CABLES_TALL + 2, r, r, 48).translate([ringX(s, i), ringY(s), -1])
    : wasm.Manifold.cylinder(CABLES_RUN + 2, r, r, 48).rotate([0, 90, 0]).translate([-CABLES_RUN / 2 - 1, ringY(s), ringZ(s, i)]);
  const clash = bar.intersect(solid);
  check(clash.volume() < 1e-3, `${name} ring ${i}: the cable fits (${clash.volume().toFixed(3)} mm3)`);
  bar.delete();
  clash.delete();
}

/** The opening: clear along its axis, a little narrower than the cable. */
function openingShape(solid: any, s: CablesSpec, i: number, name: string) {
  const halfOpen = (s.cable * CABLES_OPENING) / 2, r = cableBore(s.cable) / 2, wallMid = r + 0.8;
  check(halfOpen < s.cable / 2, `${name}: the opening is narrower than the cable`);
  const t = Math.sqrt(wallMid * wallMid - (halfOpen + 0.3) * (halfOpen + 0.3));
  if (s.direction === 'across') {
    const x = ringX(s, i), y = ringY(s);
    const clear = [0, 0.5, 1].every((f) => ![-1, 0, 1].some((k) => solidAt(solid, x + k * (halfOpen - 0.2), y - r - f * (R(s.cable) - r + 1), CABLES_TALL / 2)));
    check(clear, `${name} ring ${i}: the opening is clear to the front`);
    check(solidAt(solid, x - halfOpen - 0.3, y - t, CABLES_TALL / 2) && solidAt(solid, x + halfOpen + 0.3, y - t, CABLES_TALL / 2), `${name} ring ${i}: jaws beside the opening`);
    return;
  }
  // Down: the opening's axis is 120 degrees round from straight back.
  const deg = (120 * Math.PI) / 180, a = [Math.cos(deg), Math.sin(deg)] as const, n = [a[1], -a[0]] as const;
  const at = (u: number, w: number) => [ringY(s) + u * a[0] + w * n[0], ringZ(s, i) + u * a[1] + w * n[1]] as const;
  const clear = [0, 0.5, 1].every((f) => ![-1, 0, 1].some((k) => {
    const [y, z] = at(r + f * (R(s.cable) - r + 1), k * (halfOpen - 0.2));
    return solidAt(solid, 0, y, z);
  }));
  check(clear, `${name} ring ${i}: the opening is clear to the outside`);
  const [fy, fz] = at(t, -(halfOpen + 0.3));
  check(solidAt(solid, 0, fy, fz), `${name} ring ${i}: the front jaw beside the opening`);
}

/** Layer by layer up the part: how many islands of plastic start with nothing within a nozzle line
 *  under them (a narrow tip leaning forward steps along each layer, but never starts in the air). */
function startsInAir(solid: any, top: number, step = 0.2): number {
  let prev = solid.slice(step / 2);
  let floating = 0;
  for (let z = step * 1.5; z < top; z += step) {
    const cur = solid.slice(z);
    const under = prev.offset(0.4, 'Round', 2, 16);
    for (const island of cur.decompose()) {
      const overlap = island.intersect(under);
      if (overlap.area() < 1e-6) floating++;
      overlap.delete();
      island.delete();
    }
    under.delete();
    prev.delete();
    prev = cur;
  }
  prev.delete();
  return floating;
}

for (const direction of ['across', 'down'] as CableDirection[]) {
  for (const cable of [2, 6, 12.5, 20]) {
    for (const count of [1, 2, 4, 10]) {
      for (const hang of ['clips', 'hooks'] as const) {
        const s: CablesSpec = { ...BASE, direction, cable, count, hang };
        if (cablesWidth(s) > 300 || cablesBack(s) > 300) continue;
        const name = `${direction} ${cable} x ${count} ${hang}`;
        const built = buildCables(wasm, s);
        checkPart(built, name, { width: cablesWidth(s) });
        const r = built.report;
        const solid = solidOf(built.parts[0]!);
        const box = solid.boundingBox();

        check(near(r.size[0], cablesWidth(s), 0.01) && near(r.size[2], cablesBack(s), 0.01), `${name}: the size reported ${r.size}`);
        check(near(r.size[1], -box.min[1], 0.05), `${name}: the depth reported ${r.size[1]} vs ${-box.min[1]}`);
        check(cablesWidth(s) >= DIAGONAL_WIDTH + 1 && cablesBack(s) >= heightFloorOf(cablesWidth(s), hang), `${name}: a back that carries two mounts`);
        // Stands on the bed, and the strip fits the plate it is on.
        for (const i of ringsAt(s)) {
          cableClears(solid, s, i, name);
          openingShape(solid, s, i, name);
        }
        if (direction === 'across') check(cablePitch(s) * count <= cablesWidth(s) + 1e-6, `${name}: the strip fits the back`);
        else check(ringZ(s, count - 1) + Math.SQRT2 * R(cable) <= cablesBack(s) + 1e-6, `${name}: the strip fits the back`);
        // Between two rings of the stack, the gap the pitch promises is empty on the centre line.
        if (count > 1 && direction === 'down') {
          const top = ringZ(s, 0) + Math.SQRT2 * R(cable);
          check(!solidAt(solid, 0, ringY(s) - 0.5, top + 1), `${name}: a gap above the first ring's peak`);
        }

        check(r.supports === (hang === 'hooks' && r.hangers.some((h) => h.v > HOOK.drop)), `${name}: says whether it needs supports (${r.supports})`);
        const worst = worstUnderside(built.parts[0]!, -CABLES_BACK);
        check(worst <= Math.SQRT1_2 + 1e-3, `${name}: no underside steeper than 45 degrees (${worst.toFixed(3)})`);
        if (hang === 'clips') check(startsInAir(solid, box.max[2]) === 0, `${name}: nothing starts in the air`);
        solid.delete();
      }
    }
  }
}

checkMark(buildCables(wasm, BASE), buildCables(wasm, { ...BASE, seed: '' }), 'mark across');
checkMark(buildCables(wasm, { ...BASE, direction: 'down' }), buildCables(wasm, { ...BASE, direction: 'down', seed: '' }), 'mark down');
checkBoard(buildCables(wasm, BASE), buildCables(wasm, { ...BASE, board: true }), 'board');
checkHeap((i) => buildCables(wasm, { ...BASE, cable: 6 + (i % 5), count: 2 + (i % 4), direction: i % 2 ? 'down' : 'across', board: true }), 'heap');

check(near(cableBore(6), 6.4, 1e-6), 'the bore is the cable plus 0.4');
check(near(CABLES_WALL, 1.77, 1e-6), 'the wall is 1.77');
const defaults = cables.defaults;
check(defaults.cable === 6 && defaults.count === 4 && defaults.direction === 'across', 'the defaults');
const o = cables.hangOptions(defaults);
check(o.max.across >= 1 && o.auto.rows >= 1, `options: ${JSON.stringify(o)}`);
const coerced = cables.coerce({ cable: 'thick', count: 3, direction: 'sideways' });
check(coerced.cable === 6 && coerced.count === 3 && coerced.direction === 'across', 'a project file: only what it knows, of the right type');
done('cables');
