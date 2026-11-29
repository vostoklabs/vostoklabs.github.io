// Model mode's keyring loop: a ring with an arm, placed anywhere on the model in 3D.
//
// The ring is where the customer puts it (`ModelLoopPose`, the gizmo in the viewport) or, until
// they move it, flat on the bed just outside the whole clicker seen from above, where a ring has
// room to pass. Its arm runs back from the ring, the opposite way to the way it faces, until it is
// LOOP_WELD_MM into the first piece it meets, and the loop is welded to that piece: the body, or the
// button if that is what it reaches.
//
// What the loop may not fill is taken back out of it:
//  - the switch's room at every switch: the socket, the switch body, the button's pocket;
//  - every other piece, wherever that piece goes in a press, and a slip gap round it, so a loop
//    on the body never stops the button and one on the button never hits the body;
//  - anything it reaches through a wall (a hollow, the switch pocket behind a thin wall, an
//    identity void): only the loop in the open air that is joined to its ring is kept.
import { edgePointAt } from '../geometry/buildClicker';
import { movingPocket, place, socketCutter, switchBody, type Scope, type SwitchKit, type SwitchPose } from './switchKit';
import { LOOP_REACH_MM, LOOP_TAB_MM, LOOP_WELD_MM, loopRadii, type ModelLoopPose } from './types';
import type { Piece } from './buildModel';

type Wasm = any;
type Solid = any;

/** The bearing the build puts a loop on until it is moved: the top, seen from above. */
const AUTO_BEARING = 90;

const round = (v: number, step: number) => Math.round(v / step) * step;

/** Where the build puts the loop until it is moved by hand: flat on the bed, on the bearing at
 *  the top, pushed out until nothing of the clicker is over it. Null with no pieces. */
export function autoLoopPose(wasm: Wasm, sc: Scope, pieces: Piece[], holeDiameterMm: number): ModelLoopPose | null {
  const { CrossSection } = wasm;
  const solids = pieces.map((q) => q.solid).filter((s) => !s.isEmpty());
  if (!solids.length) return null;
  const shadow = sc.keep(CrossSection.union(solids.map((s) => sc.keep(s.project()))));
  const { p, dir } = edgePointAt(shadow, AUTO_BEARING);
  const { R } = loopRadii(holeDiameterMm);
  const disc = (d: number) => sc.keep(sc.keep(CrossSection.circle(R, 64)).translate([p[0] + dir[0] * d, p[1] + dir[1] * d]));
  let out = R;
  for (let k = 0; k < 40 && !sc.keep(disc(out).intersect(shadow)).isEmpty(); k++) out += 0.5;
  const bed = Math.min(...solids.map((s) => s.boundingBox().min[2]));
  const spin = (Math.atan2(dir[1], dir[0]) * 180) / Math.PI;
  return {
    x: round(p[0] + dir[0] * out, 0.1),
    y: round(p[1] + dir[1] * out, 0.1),
    z: bed + LOOP_TAB_MM / 2,
    spinDeg: ((Math.round(spin) % 360) + 360) % 360,
    tiltDeg: 0,
  };
}

export interface LoopOptions {
  holeDiameterMm: number;
  /** Switch press travel, mm. */
  travel: number;
  /** Slip gap kept round every other piece, mm: the cut's tolerance. */
  gap: number;
  socketFitPct: number;
}

/** The piece the loop is welded to (its index in `pieces`), that piece with the loop on, and
 *  what the customer should know about it; or why there is no loop. */
export type LoopResult = { index: number; solid: Solid; warnings: string[] } | { warning: string };

export function addKeyLoop(
  wasm: Wasm,
  sc: Scope,
  kit: SwitchKit,
  poses: SwitchPose[],
  pieces: Piece[],
  pose: ModelLoopPose,
  o: LoopOptions,
): LoopResult {
  const { Manifold } = wasm;
  const { R, r } = loopRadii(o.holeDiameterMm);
  const T = LOOP_TAB_MM;
  const s = (pose.spinDeg * Math.PI) / 180;
  const t = (pose.tiltDeg * Math.PI) / 180;
  // The way the ring faces out; its arm runs back the other way.
  const d = [Math.cos(t) * Math.cos(s), Math.cos(t) * Math.sin(s), Math.sin(t)];
  const c = [pose.x, pose.y, pose.z];
  // Built round the origin, ring flat and facing +X, then turned and set where the pose says.
  const put = (m: Solid) => sc.keep(sc.keep(m.rotate([0, -pose.tiltDeg, pose.spinDeg])).translate(c));
  const along = (len: number, w: number, h: number) =>
    sc.keep(sc.keep(Manifold.cube([len, w, h], true)).translate([-len / 2, 0, 0]));
  const live = pieces.map((q, i) => ({ q, i })).filter(({ q }) => !q.solid.isEmpty());

  // The first piece the arm meets, along its middle.
  const probe = put(along(LOOP_REACH_MM, 0.3, 0.3));
  let first: { i: number; at: number } | null = null;
  for (const { q, i } of live) {
    const hit = sc.keep(probe.intersect(q.solid));
    if (hit.isEmpty()) continue;
    const mesh = hit.getMesh();
    const vp: Float32Array = mesh.vertProperties;
    let at = Infinity;
    for (let k = 0; k < vp.length; k += mesh.numProp) {
      at = Math.min(at, -((vp[k] - c[0]) * d[0] + (vp[k + 1] - c[1]) * d[1] + (vp[k + 2] - c[2]) * d[2]));
    }
    at = Math.max(0, at);
    if (!first || at < first.at) first = { i, at };
  }
  if (!first) return { warning: 'The keyring loop does not reach the model. Move it closer.' };
  const target = pieces[first.i];

  const disc = sc.keep(Manifold.cylinder(T, R, R, 64, true));
  const hole = sc.keep(Manifold.cylinder(T + 2, r, r, 48, true));
  const arm = along(first.at + LOOP_WELD_MM, 2 * R, T);
  let loop = put(sc.keep(sc.keep(disc.add(arm)).subtract(hole)));
  const ring = put(sc.keep(disc.subtract(hole)));
  const holeAt = put(sc.keep(Manifold.cylinder(T, r, r, 48, true)));

  // The switch's room, at every switch.
  const room = sc.keep(Manifold.union([movingPocket(wasm, sc, kit, o.travel), socketCutter(sc, kit, o.socketFitPct), switchBody(wasm, sc, kit)]));
  loop = sc.keep(loop.subtract(sc.keep(Manifold.union(poses.map((p) => place(sc, room, p))))));

  // Every other piece, wherever it goes in a press relative to this one, and a gap round it. Only
  // what is near the loop: a few copies of a corner, not of the model.
  const g = Math.max(0.3, o.gap);
  const bb = loop.boundingBox();
  const pad = [g + 1, g + 1, o.travel + g + 1];
  const box = sc.keep(sc.keep(Manifold.cube([0, 1, 2].map((k) => bb.max[k] - bb.min[k] + 2 * pad[k]), true))
    .translate([0, 1, 2].map((k) => (bb.min[k] + bb.max[k]) / 2)));
  const keepOut: Solid[] = [];
  for (const { q, i } of live) {
    if (i === first.i) continue;
    const near = sc.keep(q.solid.intersect(box));
    if (near.isEmpty()) continue;
    // Pieces that ride the same switch move together; a button is pressed on its own.
    const together = q.moving === target.moving && (!q.moving || (q.objectKey ?? '') === (target.objectKey ?? ''));
    const [lo, hi] = together ? [0, 0]
      : target.moving && !q.moving ? [0, o.travel]
      : !target.moving && q.moving ? [-o.travel, 0]
      : [-o.travel, o.travel];
    const steps = Math.max(1, Math.ceil((hi - lo + 2 * g) / g));
    for (let k = 0; k <= steps; k++) {
      const dz = lo - g + ((hi - lo + 2 * g) * k) / steps;
      for (const [dx, dy] of [[0, 0], [g, 0], [-g, 0], [0, g], [0, -g]]) keepOut.push(sc.keep(near.translate([dx, dy, dz])));
    }
  }
  const whole = loop.volume();
  if (keepOut.length) loop = sc.keep(loop.subtract(sc.keep(Manifold.union(keepOut))));
  const inTheWay = whole - loop.volume() > 1;
  const blocked = { warning: 'The keyring loop is in the way of the button there. Move it.' };

  // The piece's hollows that open nowhere (an identity void, a sealed pocket): what is left of a
  // box round the piece once the piece is out, but for the outside itself. The loop never fills
  // one, and never counts reaching into one as being in the open.
  const tb = target.solid.boundingBox();
  const big = sc.keep(sc.keep(Manifold.cube([0, 1, 2].map((k) => tb.max[k] - tb.min[k] + 4), true))
    .translate([0, 1, 2].map((k) => (tb.min[k] + tb.max[k]) / 2)));
  const islands: Solid[] = sc.keep(big.subtract(target.solid)).decompose().map((x: Solid) => sc.keep(x));
  const outside = islands.reduce((a, b) => (b.volume() > a.volume() ? b : a), islands[0]);
  const sealedParts = islands.filter((x) => x !== outside);
  const sealed = sealedParts.length ? sc.keep(Manifold.union(sealedParts)) : null;
  const filled = sealed ? sc.keep(target.solid.add(sealed)) : target.solid;

  // What stays: the loop in the open air that is joined to its ring. The rest of what is outside
  // the piece is behind a wall of it.
  const air = sc.keep(loop.subtract(filled));
  const keep: Solid[] = [];
  const drop: Solid[] = [];
  for (const m of air.decompose().map((x: Solid) => sc.keep(x))) {
    (sc.keep(m.intersect(ring)).volume() > 0.05 ? keep : drop).push(m);
  }
  if (!keep.length) {
    const buried = sc.keep(ring.intersect(filled)).volume() > 0.5 * ring.volume();
    return buried ? { warning: 'The keyring loop is inside the model. Move it out.' } : blocked;
  }
  let solid = sc.keep(target.solid.add(loop));
  if (drop.length) solid = sc.keep(solid.subtract(sc.keep(Manifold.union(drop))));
  if (sealed && sc.keep(loop.intersect(sealed)).volume() > 1e-6) solid = sc.keep(solid.subtract(sealed));

  // Joined to the piece: the loop adds no piece of its own.
  const count = (m: Solid) => {
    const parts = m.decompose();
    for (const x of parts) x.delete();
    return parts.length;
  };
  if (count(solid) > count(target.solid)) return inTheWay ? blocked : { warning: 'The keyring loop does not reach the model. Move it closer.' };

  const warnings: string[] = [];
  if (live.some(({ q }) => sc.keep(holeAt.intersect(q.solid)).volume() > 0.5)) {
    warnings.push('Move the keyring loop out so its hole is clear.');
  }
  // Flat on the bed or stood up, a loop prints as it is; tipped part way, or flat in the air, its
  // underside hangs.
  const bed = Math.min(...live.map(({ q }) => q.solid.boundingBox().min[2]));
  const lowest = pose.z - (R * Math.sin(t) + (T / 2) * Math.cos(t));
  if (pose.tiltDeg < 45 && lowest - bed > 0.3) warnings.push('The keyring loop overhangs: turn on supports when you slice it.');
  return { index: first.i, solid, warnings };
}
