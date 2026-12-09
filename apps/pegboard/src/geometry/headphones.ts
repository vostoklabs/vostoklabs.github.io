// The Headphone holder, built in the worker with manifold-3d: an arm for a headband to rest on, its
// top crowned across so it never dents the band, lying on the bed at the foot of a back plate; or the
// same arm raised over a small tray.
//
// Module frame, as the Bin's: x across (centred), z up from the bed, the back against the board at
// y = 0, the front toward -y. The headband's width runs along the arm. It prints as it hangs: with no
// tray the arm lies flat on the bed, every layer runs along it and nothing needs a support. Raised
// over a tray the arm starts in the air, so the slicer adds supports.
import { csOf, extrude, withScope, type Keep } from '@vostok/manifold';
import { DIAGONAL_WIDTH, type Fit, type HangCount } from '@vostok/pegboard';
import { backPlate, frontRounded, heightFloorOf, sidewaysSection, type Hang, type RGB } from '@vostok/pegboard/solids';
import { BACK_TOP_R, finishModule, lineWall, type BuildResult, type Placing } from './build';

export interface HeadphonesSpec {
  kind: 'headphones';
  /** The headband's width where it rests, mm. */
  band: number;
  /** How far the arm's tip stands out from the board, mm. */
  reach: number;
  tray: boolean;
  hang: Hang;
  hangCount?: HangCount | null;
  /** The spots the customer picked and how far the set is slid; absent, the engine's. */
  place?: Placing;
  fit: Fit;
  /** The board's thickness, mm: the hooks' and clips' stems span it. Absent, the 5 mm board. */
  boardThickness?: number;
  color: RGB;
  seed: string;
  board: boolean;
}

type Pt = [number, number];

/** The back plate's thickness, mm: the clips and the mark live in it. */
export const HEADPHONES_BACK = 4;
/** The arm across, its height at the crown, how far the lip rises above the crown and how long it is
 *  along the arm, mm. */
export const ARM_WIDTH = 24;
export const ARM_HEIGHT = 10;
export const LIP_RISE = 8;
export const LIP_LENGTH = 6;
/** Reach is never less than the band plus this: the back, the lip, and 2 mm to set the band down in. */
export const REACH_OVER_BAND = HEADPHONES_BACK + LIP_LENGTH + 2;
/** The tray: across, its floor, its rim above the floor, its rim's wall, its front corners, mm. Its
 *  depth is the reach less `TRAY_SHORT`, so the arm's tip stands past the tray. */
export const TRAY_WIDTH = 60;
export const TRAY_FLOOR = 2;
export const TRAY_LIP = 6;
export const TRAY_WALL = lineWall(5);
export const TRAY_SHORT = 20;
const TRAY_CORNER = 6;
/** How far the arm's flat bottom stands above the tray's floor, mm. */
export const ARM_LIFT = 45;
/** The back stands this far above a raised arm's crown, mm. */
const BACK_ABOVE_ARM = 5;
/** A cantilever wants two rows of mounts: how tall a back it takes, mm. */
const TWO_ROWS: Record<Hang, number> = { clips: 52, hooks: 60 };
/** Curves: how many straight pieces to a crown, and the radius of the arm's tip seen from above, mm. */
const CROWN_SEGMENTS = 48;
const TIP_RADIUS = 8;
/** Every union overlaps by at least this, mm. */
const OVERLAP = 0.5;
/** The rib under a raised arm: how far it runs out and down, and how wide it is, mm. */
export const BRACE = 18;
const BRACE_WIDTH = 8;

/** The arm's flat bottom above the bed, mm. */
export const armBottom = (s: Pick<HeadphonesSpec, 'tray'>): number => (s.tray ? TRAY_FLOOR + ARM_LIFT : 0);
/** Across the back, mm: the tray's width, or enough for the arm and two mounts. */
export const headphonesWidth = (s: Pick<HeadphonesSpec, 'tray'>): number => (s.tray ? TRAY_WIDTH : Math.max(ARM_WIDTH + 6, DIAGONAL_WIDTH + 1));
/** How tall the back stands, mm: two rows of mounts, and past a raised arm. */
export const headphonesBack = (s: Pick<HeadphonesSpec, 'tray' | 'hang'>): number =>
  Math.max(TWO_ROWS[s.hang], heightFloorOf(headphonesWidth(s), s.hang), s.tray ? armBottom(s) + ARM_HEIGHT + BACK_ABOVE_ARM : 0);

/** The arm's cross-section, a half ellipse on a flat bottom, run `length` toward -y from y = 0. */
function crownBar(wasm: any, keep: Keep, height: number, length: number): any {
  const pts: Pt[] = Array.from({ length: CROWN_SEGMENTS + 1 }, (_, i) => {
    const t = (i / CROWN_SEGMENTS) * Math.PI;
    return [(ARM_WIDTH / 2) * Math.cos(t), i === 0 || i === CROWN_SEGMENTS ? 0 : height * Math.sin(t)];
  });
  const bar = keep(extrude(wasm, keep(csOf(wasm, pts)), length));
  return keep(bar.rotate([90, 0, 0]));
}

/** The arm: a crowned bar from the back to the tip, a rounded lip rising at the tip, the tip rounded
 *  seen from above. Its flat bottom at z = `base`. */
function armSolid(wasm: any, keep: Keep, reach: number, base: number): any {
  const backOverlap = -HEADPHONES_BACK + OVERLAP;
  const bar = keep(keep(crownBar(wasm, keep, ARM_HEIGHT, reach + backOverlap)).translate([0, backOverlap, base]));

  // The lip: rounded on top along the arm, crowned across like the arm.
  const top = base + ARM_HEIGHT + LIP_RISE, r = LIP_LENGTH / 2, y0 = -reach;
  const side: Pt[] = [[y0, base], [y0 + LIP_LENGTH, base]];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI;
    side.push([y0 + r + r * Math.cos(a), top - r + r * Math.sin(a)]);
  }
  const wall = sidewaysSection(wasm, keep, keep(csOf(wasm, side)), ARM_WIDTH + 2);
  const tall = keep(keep(crownBar(wasm, keep, ARM_HEIGHT + LIP_RISE, LIP_LENGTH + 2)).translate([0, y0 + LIP_LENGTH + 1, base]));
  const lip = keep(wall.intersect(tall));

  // The tip, seen from above.
  const plan = keep(csOf(wasm, frontRounded(-ARM_WIDTH / 2 - 1, ARM_WIDTH / 2 + 1, -reach, 0, TIP_RADIUS)));
  const prism = keep(keep(extrude(wasm, plan, ARM_HEIGHT + LIP_RISE + 2)).translate([0, 0, base - 1]));
  return keep(keep(bar.add(lip)).intersect(prism));
}

/** The tray: a floor on the bed and a low rim all round, its back the back plate. */
function traySolid(wasm: any, keep: Keep, depth: number): any {
  const w = TRAY_WIDTH / 2;
  const outside = keep(csOf(wasm, frontRounded(-w, w, -depth, 0, TRAY_CORNER)));
  const inside = keep(csOf(wasm, frontRounded(-w + TRAY_WALL, w - TRAY_WALL, -depth + TRAY_WALL, -HEADPHONES_BACK, TRAY_CORNER - TRAY_WALL)));
  const block = keep(extrude(wasm, outside, TRAY_FLOOR + TRAY_LIP));
  const cavity = keep(keep(extrude(wasm, inside, TRAY_LIP + 1)).translate([0, 0, TRAY_FLOOR]));
  return keep(block.subtract(cavity));
}

export function buildHeadphones(wasm: any, s: HeadphonesSpec): BuildResult {
  return withScope((keep) => {
    const W = headphonesWidth(s), H = headphonesBack(s);
    let body = backPlate(wasm, keep, W, H, HEADPHONES_BACK);
    if (s.tray) body = keep(body.add(traySolid(wasm, keep, s.reach - TRAY_SHORT)));
    body = keep(body.add(armSolid(wasm, keep, s.reach, armBottom(s))));
    // Over a tray the arm stands in the air: a 45 degree rib under its root carries it into the back,
    // and prints on itself.
    if (s.tray) {
      const base = armBottom(s), g = Math.min(BRACE, base - TRAY_FLOOR - 1, s.reach / 2), y = -HEADPHONES_BACK + OVERLAP;
      const rib: Pt[] = [[y, base + OVERLAP], [-HEADPHONES_BACK - g, base + OVERLAP], [y, base - g]];
      body = keep(body.add(sidewaysSection(wasm, keep, keep(csOf(wasm, rib)), BRACE_WIDTH)));
    }

    const bb = body.boundingBox();
    return finishModule(wasm, keep, {
      body, name: 'Headphone holder', color: s.color, width: W, back: H, thick: HEADPHONES_BACK, margin: 0.6, topRound: BACK_TOP_R,
      hang: s.hang, hangCount: s.hangCount ?? null, place: s.place, fit: s.fit, boardThickness: s.boardThickness, seed: s.seed, board: s.board,
      size: [W, -bb.min[1], bb.max[2]],
      supports: s.tray,
    });
  });
}
