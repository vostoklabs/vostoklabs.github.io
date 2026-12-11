// The plain backs' top corners, rounded as far as no mount's root reaches into them: cut through the
// plate only, never into what stands in front of it, the mark still seven buried voids below the cut.
import { withScope } from '@vostok/manifold';
import { backPlate } from '@vostok/pegboard/solids';
import { check, checkMark, done, near, solidOf, wasm } from './support.mts';
import { BACK_TOP_R, cornerRoom, finishModule, type BuildResult } from '../src/geometry/build';
import { buildAny } from '../src/geometry/index';
import { cablesBack } from '../src/geometry/cables';
import { headphonesBack } from '../src/geometry/headphones';
import { tapeBack } from '../src/geometry/tape';
import { toolsBack } from '../src/geometry/tools';
import { cables } from '../src/accessories/cables';
import { headphones } from '../src/accessories/headphones';
import { tape } from '../src/accessories/tape';
import { tools } from '../src/accessories/tools';

const SHARED = { bodyColor: '#0a5cd5', fit: 'standard' as const };

/** How much of this box is solid, mm3. */
function filled(solid: any, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): number {
  const box = wasm.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
  const hit = solid.intersect(box);
  const v = hit.volume();
  box.delete();
  hit.delete();
  return v;
}

// How far a corner may round: the whole radius with nothing near it, never into a mount's root.
check(cornerRoom(60, 60, 5, []) === 5, 'room: the whole radius with no mounts');
check(cornerRoom(60, 60, 5, [{ u: 0, v: 0 }]) === 5, 'room: a mount far from the corners leaves them whole');
check(cornerRoom(30, 52, 5, [{ u: 10, v: 40 }]) === 0, 'room: a mount right in the corner, none');
check(cornerRoom(34, 52, 5, [{ u: 10, v: 40 }]) === 2.5, 'room: beside a mount, only what is clear of it');
check(cornerRoom(30, 60, 5, [{ u: 10, v: 40 }]) === 5, 'room: below a mount\'s root, the whole radius');
check(BACK_TOP_R === 5, 'the radius: 5 mm');

// A plain plate with a block standing in front of its top corner, finished with and without rounding.
const W = 60, H = 60, T = 3;
const plate = (topRound: number | undefined, seed = 'test-seed'): BuildResult => withScope((keep) => {
  const block = keep(keep(wasm.Manifold.cube([4, 7.5, 4])).translate([-W / 2, -T - 7, H - 4]));
  // Square edges seen from above, so the corners cut are exactly what the arcs leave.
  const body = keep(backPlate(wasm, keep, W, H, T, 0).add(block));
  return finishModule(wasm, keep, {
    body, name: 'Plate', color: [10, 92, 213], width: W, back: H, thick: T, margin: 0.6,
    hang: 'clips', fit: 'standard', seed, board: false, size: [W, T + 7, H], ...(topRound ? { topRound } : {}),
  });
});
{
  const rounded = plate(BACK_TOP_R);
  const r = cornerRoom(W, H, BACK_TOP_R, rounded.report.hangers);
  const square = solidOf(plate(undefined).parts[0]!), round = solidOf(rounded.parts[0]!);
  check(r === BACK_TOP_R, `the plate's clips leave its corners the whole radius (${r})`);
  // Two corners less their arcs, the plate's thickness through: 2 r^2 (1 - pi / 4) T, the right one
  // whole and the left one under the block cut through the plate only.
  const corner = r ** 2 * (1 - Math.PI / 4) * T;
  const cut = square.volume() - round.volume();
  // The arcs are polygons inside the circle, so a little more goes than the true arcs leave.
  check(cut > 2 * corner - 0.1 && cut < 2 * corner * 1.05, `the cut: the two corners and nothing else (${cut.toFixed(2)} of ${(2 * corner).toFixed(2)} mm3)`);
  check(filled(round, W / 2 - 0.8, W / 2 + 0.1, -T - 0.1, 0.1, H - 0.8, H + 0.1) < 1e-6, 'the top right corner is rounded');
  check(filled(round, -W / 2 - 0.1, -W / 2 + 0.8, -T + 0.01, -0.01, H - 0.8, H + 0.1) < 1e-6, 'the top left corner is rounded through the plate');
  // (The cut runs 0.01 mm proud of the plate's faces, so it never leaves a skin.)
  check(near(filled(round, -W / 2, -W / 2 + 4, -T - 7, -T, H - 4, H), 4 * 7 * 4, 0.1), 'what stands in front of the plate is untouched');
  check(near(filled(round, -W / 2, W / 2, -T, 0, 0, H - BACK_TOP_R), filled(square, -W / 2, W / 2, -T, 0, 0, H - BACK_TOP_R), 1), 'below the corners the plate is the same');
  checkMark(plate(BACK_TOP_R), plate(BACK_TOP_R, ''), 'rounded plate: the mark');
  [square, round].forEach((x) => x.delete());
}

// Every plain back the defaults make, on clips and on hooks: rounded where its mounts leave room.
const plain = [
  { a: tools, back: toolsBack },
  { a: tape, back: tapeBack },
  { a: cables, back: cablesBack },
  { a: headphones, back: headphonesBack },
] as const;
for (const { a, back } of plain) {
  for (const hang of ['clips', 'hooks'] as const) {
    // The app's builds bury no voids now (the mark goes on the file at export), so the seed is the test's.
    const spec: any = { ...a.spec({ ...a.defaults, hang } as never, SHARED, false), seed: 'test-seed' };
    const built = buildAny(wasm, spec);
    const w = built.report.size[0], h = back(spec);
    const room = cornerRoom(w, h, BACK_TOP_R, built.report.hangers);
    const name = `${a.id} on ${hang} (${w} x ${h}, corners ${room})`;
    const solid = solidOf(built.parts[0]!);
    const corner = filled(solid, w / 2 - 0.4, w / 2 + 0.1, -1.5, -0.1, h - 0.4, h + 0.1);
    check(room ? corner < 1e-6 : corner > 0, `${name}: ${room ? 'its top corners rounded' : 'a mount in the corner, kept square'}`);
    checkMark(built, buildAny(wasm, { ...spec, seed: '' }), `${name}: the mark`);
    solid.delete();
  }
}

done('backs');
