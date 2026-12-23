// The switch parts every Model-mode cutter needs are on the shelf; what is this app's own is here:
// burying its identity voids round the socket, and weighing the moving piece.
import { type Scope, type SwitchKit, type SwitchPose } from '@vostok/clicker/switch-kit';
import { getMarkSeed, hardcodedVoids, markVoids } from '../geometry/identityMark';
import { sphereBuried } from './section';

export * from '@vostok/clicker/switch-kit';

type Wasm = any;
type Solid = any;

/**
 * The identity voids round the socket that the static piece can bury — the image clicker's two
 * tiers (a secret constellation when the build has a seed, and the hardcoded one always), at the
 * same radii and depths relative to the switch, turned with it. A void is only kept if the piece
 * contains all of it: one breaking a surface would show on a print, and invariant #2 says the
 * mark never does. What did not land is counted, never silent.
 *
 * Returned rather than subtracted, so the caller cuts them in the same boolean as the socket —
 * against an uploaded model every separate boolean is a full copy of it. The buried test is the
 * ray test in section.ts for the same reason, asked of `body` BEFORE the socket is cut: the socket
 * is the one cavity near the voids, and `clearR` already keeps every void clear of it.
 *
 * `clearR` is buildClicker's `voidClearR`, not a new rule: the pocket is a square, so its boundary
 * is further out off-axis, and a void is pushed out only as far as that bearing needs.
 */
export function buryIdentityVoidsPlan(
  wasm: Wasm,
  sc: Scope,
  body: Solid,
  kit: SwitchKit,
  fitPct: number,
  pose: SwitchPose,
): { voids: Solid[]; attempted: number } {
  const half = (kit.socketDim * (1 + fitPct / 100)) / 2;
  const clearR = (d: number, theta: number): number =>
    half / Math.max(Math.abs(Math.cos(theta)), Math.abs(Math.sin(theta)), 1e-6) + d / 2 + 0.15;
  const seed = getMarkSeed();
  const marks = [...(seed ? markVoids(seed) : []), ...hardcodedVoids()];
  const rot = (pose.rotation * Math.PI) / 180;
  const voids: Solid[] = [];
  for (const v of marks) {
    const theta = (v.thetaDeg * Math.PI) / 180;
    const r = Math.max(v.r, clearR(v.d, theta));
    const a = theta + rot;
    const cx = pose.x + r * Math.cos(a);
    const cy = pose.y + r * Math.sin(a);
    const cz = pose.z + v.z;
    if (!sphereBuried(body, cx, cy, cz, v.d / 2)) continue;
    voids.push(sc.keep(sc.keep(wasm.Manifold.sphere(v.d / 2, 16)).translate([cx, cy, cz])));
  }
  return { voids, attempted: marks.length };
}

/** Rough print weight of a solid, grams, the way a slicer's defaults would print it: PLA at
 *  1.24 g/cm³, a millimetre of solid skin all round (two walls plus top and bottom layers) and
 *  15 % infill inside it. Only ever compared with a threshold, so it needs to be the right size,
 *  not exact — a flat "half full" guess called a 60 mm ball 70 g when it prints at about 33. */
export function gramsOf(solid: Solid): number {
  const v = solid.volume();
  const skin = Math.min(v, solid.surfaceArea() * 1.0);
  return ((skin + (v - skin) * 0.15) / 1000) * 1.24;
}

/** Past this the moving piece is heavy enough that a light MX spring (about 35 g of force at
 *  rest) may not lift it back — the popular clickers are 5–20 g all in, base included. */
export const HEAVY_TOP_GRAMS = 25;
