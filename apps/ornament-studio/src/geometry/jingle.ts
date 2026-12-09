// The jingle bell (the Sleigh bell style), built in the worker from the bauble the rest of the
// path already made: the whole body as it hangs, its relief, words, bore and cavity cut. Here it
// is split at the middle of its band (the groove between its two beads) into two halves that screw
// together, and the ball that rattles inside is made:
//
//   top half    from the band up, with the neck the hanger screws into; prints standing on its
//               rim. Inside the rim, the thread: the hanger's own profile (45° flanks, pitch 3) on
//               a circle as wide as the band allows (`jointOf`), opening at the rim in a 45°
//               lead-in and running out at 45° above, so nothing inside faces down flatter than 45°.
//   lower half  from the band down, with the four holes and the cross slot (an X from below);
//               prints standing on its foot, open side up, like the bauble's own lower half. On
//               its rim, the collar the top half screws onto: the same thread, smaller by the
//               Fit, 1.5 turns and a 45° tip.
//   ball        a ball a little bigger than a hole, its underside a 40° cone to a small flat foot
//               (a sphere's bottom would sag); it goes in before the halves are screwed together.
//
// The band behind the thread is filled solid from the collar's inside out to the outside (a 45°
// funnel under the joint in the lower half), so both threads have plastic all round; the
// provenance voids are buried in its lower bead, since the cross slot cuts through the foot disc.
import { csOf, extrude, revolve, type Keep } from '@vostok/manifold';
import { polarVoids } from '@vostok/watermark';
import { THREAD, threadSolid, type BodyOutline, type ReliefMask } from '@vostok/turned';
import { JINGLE, jingleSizes, jointOf } from './bells';

/** A solid of revolution from an (r, z) outline, counter-clockwise, r ≥ 0; kept. */
function turned(wasm: any, keep: Keep, rz: [number, number][]): any {
  return keep(revolve(wasm, keep(csOf(wasm, rz)), 180));
}

/** Arc length along the outline at height z (the outline rising), mm. */
function sAt(o: BodyOutline, z: number): number {
  let s = 0;
  for (let i = 1; i < o.outer.length; i++) {
    const a = o.outer[i - 1]!;
    const b = o.outer[i]!;
    const l = Math.hypot(b.r - a.r, b.z - a.z);
    if (b.z >= z) return s + (a.z >= z ? 0 : (l * (z - a.z)) / (b.z - a.z || 1));
    s += l;
  }
  return s;
}

/** The pattern keeps clear of the joint: a smooth belt from under the band to above it and the
 *  top half's thread, all the way round, so the threads keep their walls and the beads stay clean. */
export function jointMask(o: BodyOutline): ReliefMask {
  const j = jointOf(o);
  return { theta0: -Math.PI, theta1: Math.PI, s0: sAt(o, 2 * j.z - j.bandTop - 1.5), s1: sAt(o, Math.max(j.top + 3, j.bandTop + 1.5)) };
}

/** "Around 0" faces the stage's camera: 45° round from the printer's front (−y), as the words. */
const FRONT = -45;

/**
 * The four holes and the cross slot, as they hang, as one solid to cut from the lower half: four
 * arms a quarter turn apart (the first `JINGLE.holeTurn` round from the front, where the stage
 * looks), each from the bottom up into its hole, so from below the slot is an X. A hole's middle
 * is on the ball `JINGLE.holePolar` (65°) up from the bottom, and it is drilled down and out at
 * 45°, so its ceiling leans 45° as it prints (the lower half stands on its foot as it hangs). An
 * arm is everything within half the slot's width of its hole's upright plane, under the hole's
 * axis and under the joint: its sides upright, its top the 45° plane through the axis, which meets
 * the wall inside the hole, so the arm opens into the hole along its middle and has no roof of its
 * own. Through the foot the arms cross: upright walls standing on the plate.
 */
export function jingleOpenings(wasm: any, keep: Keep, o: BodyOutline): any {
  const j = jointOf(o);
  const { hole, slot } = jingleSizes(o);
  const ph = (JINGLE.holePolar * Math.PI) / 180;
  // The hole's middle on the ball, out along x from the axis, up z; its axis is z = k - x.
  const px = j.ballR * Math.sin(ph);
  const pz = j.z - j.ballR * Math.cos(ph);
  const k = pz + px;
  // An arm: under the axis and the joint, above the plate; stood up in the x-z plane, `slot` thick
  // across y.
  const arm = keep(keep(keep(extrude(wasm, keep(csOf(wasm, [[0, -1], [k + 1, -1], [k - j.z, j.z], [0, j.z]])), slot)).rotate([90, 0, 0])).translate([0, slot / 2, 0]));
  // The hole: from 6 mm inside the ball to 12 mm out (past any relief), along (1, 0, -1)/√2.
  const inside = 6;
  const drill = keep(keep(keep(keep(wasm.Manifold.cylinder(inside + 12, hole / 2, hole / 2, 48)).translate([0, 0, -inside])).rotate([0, 135, 0])).translate([px, 0, pz]));
  const one = keep(arm.add(drill));
  let all: any = null;
  for (let i = 0; i < 4; i++) {
    const at = keep(one.rotate([0, 0, FRONT + JINGLE.holeTurn + 90 * i]));
    all = all ? keep(all.add(at)) : at;
  }
  return all;
}

export interface JingleParts {
  /** As they hang, the bell closed. Each is kept by the caller's `keep`. */
  top: any;
  lower: any;
  /** Standing on its foot at the origin. */
  ball: any;
  /** Where the ball rests inside, as it hangs: its foot's height. */
  ballRest: number;
  /** What the top half's thread took out, as it hangs: the words, their own part, are trimmed to
   *  it too, so a deep key never stands in the air over the thread's run-out. */
  female: any;
}

/**
 * The two halves and the ball, from the whole body as it hangs (`body`, everything cut) and its
 * outside (`shell`, the relief, nothing cut). `fit`: mm a side between the collar and the top
 * half's thread, the hanger's Fit. `seed`: the body's provenance seed ('' buries nothing).
 * `floor`: the cavity's floor, where the ball rests. `pockets`: the words and symbols when they are
 * their own part, whose pockets the band's fill keeps open.
 */
export function jingleParts(wasm: any, keep: Keep, o: BodyOutline, body: any, shell: any, fit: number, seed: string, floor: number, pockets: any | null): JingleParts {
  const j = jointOf(o);
  const R = j.major / 2;
  const big = o.maxR + 10;
  const halves = body.splitByPlane([0, 0, 1], j.z);
  const above = keep(halves[0]);
  const below = keep(halves[1]);

  // The band filled behind the threads: the outside within reach of the joint, its inside the
  // collar's inside above the joint and opening at 45° below it.
  const hT = j.top - j.z + (R - j.rCollar) + 0.5;
  const ring = keep(shell.intersect(turned(wasm, keep, [[j.rCollar, j.z + hT], [j.rCollar, j.z], [j.rCollar + 20, j.z - 20], [big, j.z - 20], [big, j.z + hT]])));
  const fill = pockets ? keep(ring.subtract(pockets)) : ring;
  const fills = fill.splitByPlane([0, 0, 1], j.z);
  const fillTop = keep(fills[0]);
  const fillLow = keep(fills[1]);

  // The top half's thread: the nominal thread, a 45° lead-in at the rim, and above the collar's tip
  // a 45° cone that runs the grooves out and closes over the axis.
  const rod = threadSolid(wasm, { from: j.z - 1, to: j.top + 1.2, major: j.major });
  keep(rod);
  const runOut = turned(wasm, keep, [[0, j.z - 2], [R + 2, j.z - 2], [R + 2, j.top - 2], [0, j.top + R]]);
  const roof = turned(wasm, keep, [[0, j.top + 0.9], [R - 0.9, j.top + 0.9], [0, j.top + R]]);
  const mouth = turned(wasm, keep, [[0, j.z - 2], [R + THREAD.boreLeadIn + 2, j.z - 2], [0, j.z + R + THREAD.boreLeadIn]]);
  const female = keep(keep(keep(rod.intersect(runOut)).add(roof)).add(mouth));
  const top = keep(keep(above.add(fillTop)).subtract(female));

  // The collar: the thread the Fit smaller, from just under the rim to its tip, chamfered 45° at
  // the tip as the hanger's stub is, hollow inside its wall; under the rim it keeps out of the
  // funnel, so nothing hangs over it.
  const tipZ = j.z + JINGLE.collar;
  const r0 = R - fit - THREAD.tipChamfer;
  const stub = keep(threadSolid(wasm, { from: j.z - 0.3, to: tipZ, clearance: fit, major: j.major }));
  const tip = turned(wasm, keep, [[0, j.z - 2], [r0 + tipZ - (j.z - 2), j.z - 2], [r0, tipZ], [0, tipZ]]);
  const inside = turned(wasm, keep, [[0, j.z - 5], [j.rCollar + 5, j.z - 5], [j.rCollar, j.z], [j.rCollar, tipZ + 1], [0, tipZ + 1]]);
  const collar = keep(keep(stub.intersect(tip)).subtract(inside));
  let lower = keep(keep(keep(below.add(fillLow)).add(collar)).subtract(jingleOpenings(wasm, keep, o)));

  // The provenance voids, in the lower bead's crest, filled solid behind the thread: 0.9 mm of
  // solid from the rim above, the funnel inside and the bead's crest outside.
  const zv = j.bead - 0.25;
  const rv0 = j.rCollar + (j.z - zv) + 1.8;
  const rv1 = o.maxR - 1.45;
  if (seed && rv1 > rv0 + 0.1) {
    let all: any = null;
    for (const v of polarVoids(seed, { count: 6, minGapDeg: 40, r: [rv0, rv1 - rv0], z: [zv, 0.5], d: [0.5, 0.2] })) {
      const a = (v.thetaDeg * Math.PI) / 180;
      const s = keep(keep(wasm.Manifold.sphere(v.d / 2, 12)).translate([v.r * Math.cos(a), v.r * Math.sin(a), v.z]));
      all = all ? keep(all.add(s)) : s;
    }
    if (all) lower = keep(lower.subtract(all));
  }

  // The ball: its underside a 40° cone tangent to it, down to a flat foot 0.364 of it across.
  const rb = jingleSizes(o).ball / 2;
  const arc: [number, number][] = [];
  for (let i = 0; i <= 28; i++) {
    const a = ((40 + (140 * i) / 28) * Math.PI) / 180;
    arc.push([rb * Math.sin(a), rb - rb * Math.cos(a)]);
  }
  arc[arc.length - 1] = [0, 2 * rb];
  const ball = keep(revolve(wasm, keep(csOf(wasm, [[0, 0], [rb * Math.tan((20 * Math.PI) / 180), 0], ...arc])), 64));
  return { top, lower, ball, ballRest: floor, female };
}
