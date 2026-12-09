// The Headphone holder across its settings: the shared checks, the room it promises the band, the
// arm's crown and lip, the tray, and whether it says it needs supports.
import { HOOK, heightFloorOf } from '@vostok/pegboard/solids';
import { DIAGONAL_WIDTH } from '@vostok/pegboard';
import { check, checkBoard, checkHeap, checkMark, checkPart, done, near, solidOf, wasm } from './support.mts';
import { ARM_HEIGHT, ARM_LIFT, ARM_WIDTH, BRACE, HEADPHONES_BACK, LIP_LENGTH, LIP_RISE, REACH_OVER_BAND, TRAY_FLOOR, TRAY_LIP, TRAY_SHORT, TRAY_WIDTH, armBottom, buildHeadphones, headphonesBack, headphonesWidth, type HeadphonesSpec } from '../src/geometry/headphones';
import type { MeshOut } from '../src/geometry/build';
import { headphones, reachForBand } from '../src/accessories/headphones';

const BASE: HeadphonesSpec = { kind: 'headphones', band: 45, reach: 90, tray: false, hang: 'clips', fit: 'standard', color: [10, 92, 213], seed: 'test-seed', board: false };

/** How much of this box is solid, mm3. */
const filled = (solid: any, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
  const box = wasm.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
  const hit = solid.intersect(box);
  const v = hit.volume();
  box.delete();
  hit.delete();
  return v;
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

for (const band of [25, 45, 75]) {
  for (const reach of [band + REACH_OVER_BAND, 90, 160]) {
    if (reach < band + REACH_OVER_BAND) continue;
    for (const tray of [false, true]) {
      for (const hang of ['clips', 'hooks'] as const) {
        const s: HeadphonesSpec = { ...BASE, band, reach, tray, hang };
        const name = `band ${band} reach ${reach}${tray ? ' tray' : ''} ${hang}`;
        const built = buildHeadphones(wasm, s);
        checkPart(built, name, { width: headphonesWidth(s) });
        const r = built.report;
        const solid = solidOf(built.parts[0]!);
        const box = solid.boundingBox();
        const base = armBottom(s), crown = base + ARM_HEIGHT;

        check(near(r.size[0], headphonesWidth(s), 0.01) && near(r.size[1], reach, 0.01) && near(r.size[2], Math.max(headphonesBack(s), crown + LIP_RISE), 0.01), `${name}: the size reported ${r.size}`);
        check(near(-box.min[1], reach, 0.01), `${name}: the arm reaches as far as it says`);
        check(headphonesBack(s) >= (hang === 'hooks' ? 60 : 52) && headphonesBack(s) >= heightFloorOf(headphonesWidth(s), hang), `${name}: tall enough for two rows`);
        check(headphonesWidth(s) >= DIAGONAL_WIDTH + 1, `${name}: wide enough for two mounts`);
        if (tray) check(headphonesBack(s) >= crown, `${name}: the back stands past the raised arm`);

        // The band lies along the arm between the back and the lip, with room to set it down.
        const roomOnArm = filled(solid, -6, 6, -HEADPHONES_BACK - band, -HEADPHONES_BACK - 0.05, crown + 0.2, crown + LIP_RISE + 4);
        check(roomOnArm < 1e-6, `${name}: the arm has the band's width clear (${roomOnArm.toFixed(3)} mm3)`);
        // The lip stands up at the tip, and the arm is crowned: highest in the middle, lower at the side.
        check(filled(solid, -1, 1, -reach + 1.5, -reach + LIP_LENGTH - 1.5, crown + 0.5, crown + LIP_RISE - 1) > 0.9 * (2 * (LIP_LENGTH - 3) * (LIP_RISE - 1.5)), `${name}: a lip at the tip`);
        check(filled(solid, -1, 1, -reach + LIP_LENGTH + 2, -HEADPHONES_BACK - 2, crown - 1, crown - 0.2) > 0, `${name}: the crown reaches the middle`);
        check(filled(solid, ARM_WIDTH / 2 - 2, ARM_WIDTH / 2 - 1, -reach + LIP_LENGTH + 2, -HEADPHONES_BACK - 2, crown - 1, crown - 0.2) < 1e-6, `${name}: and falls away at the sides`);

        if (tray) {
          // The floor, its rim all round, the space under the arm, and the tray stops short of the tip.
          const front = -(reach - TRAY_SHORT);
          check(near(filled(solid, -5, 5, front + 3, front + 8, 0, TRAY_FLOOR), 10 * 5 * TRAY_FLOOR, 0.5), `${name}: a floor`);
          check(filled(solid, -5, 5, front + 0.3, front + 1.8, TRAY_FLOOR + 1, TRAY_FLOOR + TRAY_LIP - 0.5) > 0, `${name}: a rim at the front`);
          check(filled(solid, TRAY_WIDTH / 2 - 1.8, TRAY_WIDTH / 2 - 0.3, front + 8, front + 12, TRAY_FLOOR + 1, TRAY_FLOOR + TRAY_LIP - 0.5) > 0, `${name}: a rim at the side`);
          check(filled(solid, -5, 5, front - 5, front - 0.5, 0, TRAY_FLOOR + TRAY_LIP) < 1e-6, `${name}: the tray stops short of the arm's tip`);
          // Under the arm: clear down to the tray, but for the rib that carries its root into the back,
          // at 45 degrees so it prints on itself.
          const g = Math.min(BRACE, base - TRAY_FLOOR - 1, reach / 2);
          check(filled(solid, -5, 5, front + 3, -HEADPHONES_BACK - 1, TRAY_FLOOR + 0.5, base - g - 0.5) < 1e-6, `${name}: room under the arm, below the rib`);
          if (front + 3 < -HEADPHONES_BACK - g - 1) check(filled(solid, -5, 5, front + 3, -HEADPHONES_BACK - g - 1, TRAY_FLOOR + 0.5, base - 0.5) < 1e-6, `${name}: room under the arm, past the rib`);
          check(filled(solid, -1, 1, -HEADPHONES_BACK - 2, -HEADPHONES_BACK - 1, base - 2, base - 1) > 1.9, `${name}: a rib under the arm's root`);
          check(filled(solid, -1, 1, -HEADPHONES_BACK - g / 2 - 2, -HEADPHONES_BACK - g / 2 - 1, base - g / 2 - 3, base - g / 2 - 2) < 1e-6, `${name}: the rib's underside at 45 degrees`);
          check(near(base - TRAY_FLOOR, ARM_LIFT, 1e-6), `${name}: the arm is raised as it says`);
          check(r.supports, `${name}: says it needs supports`);
        } else {
          check(filled(solid, -5, 5, -reach + LIP_LENGTH + 2, -HEADPHONES_BACK - 2, 0, 0.5) > 0, `${name}: the arm lies flat on the bed`);
          check(r.supports === (hang === 'hooks' && r.hangers.some((h) => h.v > HOOK.drop)), `${name}: says whether it needs supports (${r.supports})`);
          const worst = worstUnderside(built.parts[0]!, -HEADPHONES_BACK);
          check(worst <= Math.SQRT1_2 + 1e-3, `${name}: no underside steeper than 45 degrees (${worst.toFixed(3)})`);
          if (hang === 'clips') check(startsInAir(solid, box.max[2]) === 0, `${name}: nothing starts in the air`);
        }
        solid.delete();
      }
    }
  }
}

// The layer check is real: an arm raised over a tray does start in the air.
check(startsInAir(solidOf(buildHeadphones(wasm, { ...BASE, tray: true }).parts[0]!), 66) > 0, 'an arm in the air is seen by the layer check');
checkMark(buildHeadphones(wasm, BASE), buildHeadphones(wasm, { ...BASE, seed: '' }), 'mark');
checkMark(buildHeadphones(wasm, { ...BASE, tray: true }), buildHeadphones(wasm, { ...BASE, tray: true, seed: '' }), 'mark on a tray');
checkBoard(buildHeadphones(wasm, BASE), buildHeadphones(wasm, { ...BASE, board: true }), 'board');
checkHeap((i) => buildHeadphones(wasm, { ...BASE, reach: 90 + i, tray: i % 2 === 0, board: true }), 'heap');

// Reach never under the band plus the back and the lip; the Hooks steppers read this size.
const defaults = headphones.defaults;
check(defaults.band === 45 && defaults.reach === 45 + REACH_OVER_BAND && defaults.tray === 'none' && defaults.hang === 'hooks', 'the defaults: the arm just long enough for the band');
// The band moves the arm: wider, longer; narrower, shorter; any extra reach kept; never past the most.
check(reachForBand(defaults, 60) === 60 + REACH_OVER_BAND && reachForBand(defaults, 30) === 30 + REACH_OVER_BAND, 'the band sets the reach');
check(reachForBand({ band: 45, reach: 100 }, 55) === 110 && reachForBand({ band: 45, reach: 100 }, 25) === 80, 'extra reach is kept');
check(reachForBand({ band: 45, reach: 20 }, 45) === 45 + REACH_OVER_BAND && reachForBand({ band: 45, reach: 160 }, 75) === 160, 'never shorter than the band, never past 160');
const o = headphones.hangOptions(defaults);
check(o.max.rows >= 2 && o.auto.rows === 2, `options: two rows as standard (${JSON.stringify(o)})`);
const coerced = headphones.coerce({ band: 'wide', reach: 100, tray: 'shelf' });
check(coerced.band === 45 && coerced.reach === 100 && coerced.tray === 'none', 'a project file: only what it knows, of the right type');
done('headphones');
