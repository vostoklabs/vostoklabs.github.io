// Where a body that does not print as one piece standing on a foot disc differs from the bauble's
// own path: the Icicle, printed upside down standing on its neck so its point is a true point; the
// Open bell, standing on the rim of its open mouth; and the jingle bell, two halves screwed
// together with a ball inside (`jingle.ts` cuts them). The core decides the outline and the
// cavity (`@vostok/turned`'s `BodyBase`); this file holds the plain numbers: where each one's
// provenance mark goes, where the jingle bell's joint is, and how a piece goes from where it hangs
// to where it prints and back.
import type { Keep } from '@vostok/manifold';
import type { polarVoids } from '@vostok/watermark';
import { BODY, THREAD, tipPlug, type BodyOutline, type BodyStyle } from '@vostok/turned';

/** Where a printed piece sits as the ornament hangs, from where it prints: turned over about the
 *  x axis (y and z change sign) when `over`, then moved by (x, y, z), mm. */
export interface Pose {
  over: boolean;
  x: number;
  y: number;
  z: number;
}

/** The jingle bell's numbers, mm and degrees. */
export const JINGLE = {
  /** The collar on the lower half that the top half screws onto: 1.5 turns and the tip's 45°
   *  chamfer, the hanger's own stub length. */
  collar: 5.5,
  /** The top half's thread runs on this far past the collar's tip, then out at 45°. */
  gap: 0.3,
  /** Plastic outside the top half's thread grooves, and inside the collar's teeth at the loosest
   *  Fit. */
  wallOut: 1.2,
  wallIn: 1.2,
  fitMax: 0.45,
  /** The four holes: across, this share of the bell's width (at least `holeMin`), their middles on
   *  the ball `holePolar` up from the bottom (just under the band, where the stage's camera, from
   *  above, still sees them), drilled down and out at 45° so a hole's ceiling leans 45° as it
   *  prints; the first `holeTurn` round from the front (0: facing the stage, its slit running down
   *  under it), the others a quarter turn on: an X from below. */
  hole: 0.16,
  holeMin: 6,
  holePolar: 65,
  holeTurn: 0,
  /** The cross slot, each arm from the bottom up into a hole: this share of the width, at least
   *  3 mm (seven 0.42 mm lines: a clean gap). */
  slot: 0.05,
  slotMin: 3,
  /** The ball, across: a hole and this much more, so it can never get out. */
  ballOver: 3,
  /** Between the brims of the pieces on the plate. */
  apart: 4,
} as const;

/** The jingle bell's joint: the band's middle (`z`, the groove between its beads, where the halves
 *  meet and the ball's centre), where the band ends above it (`bandTop`: the outline back on the
 *  ball) and the lower bead's crest (`bead`), the ball's own radius under the band (`ballR`), the
 *  top of the top half's thread (`top`), the thread's nominal diameter (`major`), the collar's
 *  inside (`rCollar`), and the lowest a letter may go (`wordsFrom`: above the thread's run-out,
 *  where a letter's key may reach as deep as a pattern's grooves). */
export interface Joint {
  z: number;
  bandTop: number;
  bead: number;
  ballR: number;
  top: number;
  major: number;
  rCollar: number;
  wordsFrom: number;
}

/** The style made in two halves screwed together: the Sleigh bell, the jingle bell. */
export const isJingle = (style: BodyStyle) => style === 'sleigh-bell';

/**
 * Where the jingle bell's halves meet and the thread that joins them: at the middle of its band,
 * the widest stretch (the groove between its two beads). The thread is the hanger's own profile
 * (45° flanks, pitch 3) on the widest circle that leaves `JINGLE.wallOut` of plastic outside its
 * grooves from the rim up past its run-out.
 */
export function jointOf(o: BodyOutline): Joint {
  // Both beads' crests: within 0.1 mm of the widest (the sampling grid leaves one a few hundredths
  // wider than the other).
  const crest = o.maxR - 0.1;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const p of o.outer)
    if (p.r >= crest && p.z < o.neckStart) {
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
  const z = (z0 + z1) / 2;
  // The lower bead's crest: the middle of the widest stretch under the groove.
  let n = 0;
  let sum = 0;
  for (const p of o.outer)
    if (p.r >= crest && p.z < z) {
      n++;
      sum += p.z;
    }
  // The ball's radius, from a point of the outline well under the band and above the foot's cone.
  const zb = z - 0.3 * o.maxR;
  let q = o.outer[0]!;
  for (const p of o.outer) if (Math.abs(p.z - zb) < Math.abs(q.z - zb)) q = p;
  const ballR = Math.hypot(q.r, q.z - z);
  // The band ends where the outline above the upper bead is back on the ball.
  let bandTop = z1;
  for (const p of o.outer)
    if (p.z > z1 && Math.hypot(p.r, p.z - z) <= ballR + 0.05) {
      bandTop = p.z;
      break;
    }
  const top = z + JINGLE.collar + JINGLE.gap;
  let rOut = Infinity;
  for (const p of o.outer) if (p.z >= z - 0.5 && p.z <= top + 2.5) rOut = Math.min(rOut, p.r);
  const major = (2 * Math.floor((rOut - JINGLE.wallOut) * 10)) / 10;
  const rCollar = major / 2 - THREAD.depth - JINGLE.fitMax - JINGLE.wallIn;
  return { z, bandTop, bead: n ? sum / n : z0, ballR, top, major, rCollar, wordsFrom: top + 3.5 };
}

/**
 * The outline as the words see it: on the jingle bell, no letter on or near the joint. A letter
 * keyed only `WRAP.key` deep (a smooth bell, or words on a smooth patch) leaves 0.8 mm of the
 * thread's 1.2 mm wall, so it may stand from 1 mm above the band; keyed into a pattern's grooves,
 * only above the thread's run-out.
 */
export function wordsOutline(o: BodyOutline, shallow = false): BodyOutline {
  if (!isJingle(o.style)) return o;
  const j = jointOf(o);
  return { ...o, wordsFrom: shallow ? j.bandTop + 1 : j.wordsFrom };
}

/** The jingle bell's holes (across), cross slot (across) and ball (across), mm. */
export function jingleSizes(o: BodyOutline): { hole: number; slot: number; ball: number } {
  const D = 2 * o.maxR;
  const hole = Math.max(JINGLE.holeMin, Math.round(JINGLE.hole * D * 10) / 10);
  return { hole, slot: Math.max(JINGLE.slotMin, Math.round(JINGLE.slot * D * 10) / 10), ball: hole + JINGLE.ballOver };
}

/** Where the jingle bell's pieces stand on plate 1, from the middle: the top half and the lower
 *  half on a diagonal, the ball in a free corner, their brims `JINGLE.apart` clear. */
export function jinglePlaces(o: BodyOutline): { top: [number, number]; lower: [number, number]; ball: [number, number] } {
  const brim = 5;
  const d = (2 * o.maxR + 2 * brim + JINGLE.apart) / (2 * Math.SQRT2);
  return { top: [-d, -d], lower: [d, d], ball: [d, -d] };
}

/** Whether the jingle bell's pieces, with their 5 mm brims, fit plate 1 (`size`, mm); a problem to
 *  show when they do not. Nothing for any other style. */
export function piecesFit(o: BodyOutline, size: readonly [number, number]): { level: 'error'; code: string; message: string; fix: string }[] {
  if (!isJingle(o.style)) return [];
  const brim = 5;
  const at = jinglePlaces(o);
  const ballR = jingleSizes(o).ball / 2;
  const span = (k: 0 | 1) => Math.max(at.lower[k] + o.maxR, at.ball[k] + ballR) - Math.min(at.top[k] - o.maxR, at.ball[k] - ballR) + 2 * brim;
  if (span(0) <= size[0] && span(1) <= size[1]) return [];
  return [{ level: 'error', code: 'jingle-plate', message: 'The two halves do not fit this printer’s plate', fix: 'Make the bell smaller, or pick a printer with a bigger plate.' }];
}

/**
 * The provenance mark's place in the body (invariant 2): voids of Ø 0.5–0.7 with 0.9 mm of solid
 * all round them, in the foot disc (z 1.25–1.75, 2 mm inside its edge), in a point's solid tip
 * (`tipPlug`: within 0.9 mm of the axis, a zone 2 mm tall where the outside stays 1.5 mm clear
 * after the relief's deepest `cut`), or in an open mouth's rim (z 1.25–1.75, 1.25–1.75 mm in
 * from its outer edge, 0.9 mm from the rim's inner face). None here on the jingle bell: its cross
 * slot cuts through the foot, so `jingle.ts` buries them in the band's lower bead.
 */
export function markSpec(outline: BodyOutline, cut: number): Parameters<typeof polarVoids>[1] {
  if (isJingle(outline.style)) return { count: 0, minGapDeg: 40, r: [0, 0], z: [0, 0], d: [0, 0] };
  if (outline.base === 'point') return { count: 6, minGapDeg: 40, r: [0.3, 0.6], z: [tipPlug(outline.outer, cut).voidZ, 2], d: [0.5, 0.2] };
  if (outline.base === 'mouth') return { count: 6, minGapDeg: 40, r: [outline.footR - BODY.rimWidth + 1.25, 0.5], z: [1.25, 0.5], d: [0.5, 0.2] };
  return { count: 6, minGapDeg: 40, r: [1.5, Math.max(0.5, outline.footR - 3.5)], z: [1.25, 0.5], d: [0.5, 0.2] };
}

/** How the body (and its words) go from where they hang to where they print: turned over about x
 *  first when `over`, then moved. The Icicle turns over onto its neck; the jingle bell's top half
 *  moves down onto its rim and to its corner of the plate; any other prints as it hangs. */
function placing(o: BodyOutline): Pose | null {
  if (o.base === 'point') return { over: true, x: 0, y: 0, z: o.height };
  if (isJingle(o.style)) {
    const [x, y] = jinglePlaces(o).top;
    return { over: false, x, y, z: -jointOf(o).z };
  }
  return null;
}

/** A solid of the body, or of its words, moved from where it hangs to where it prints; kept by
 *  `keep`. */
export function onPlate(solid: any, outline: BodyOutline, keep: Keep): any {
  const p = placing(outline);
  if (!p) return solid;
  const turned = p.over ? keep(solid.rotate([180, 0, 0])) : solid;
  return keep(turned.translate([p.x, p.y, p.z]));
}

/** Where the body printed `onPlate` hangs again: null when it prints as it hangs. */
export function hangOf(outline: BodyOutline): Pose | null {
  const p = placing(outline);
  if (!p) return null;
  // Undo the move, then the turn (which is its own undoing).
  return p.over ? { over: true, x: -p.x, y: p.y, z: p.z } : { over: false, x: -p.x, y: -p.y, z: -p.z };
}
