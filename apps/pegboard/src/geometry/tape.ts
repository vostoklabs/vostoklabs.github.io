// The Tape holder, built in the worker with manifold-3d: an arm lying on the bed at the foot of a back
// plate, its top a round the roll's core sits on, a small bump near the tip that a roll has to be
// pushed over.
//
// Module frame, as the Bin's: x across (centred), z up from the bed, the back against the board at
// y = 0, the front toward -y. The arm's flat underside is on the bed and its layers run along it,
// where a roll pulls hardest, so nothing starts in the air but a hook's lip above the bed.
import { csOf, extrude, withScope, type Keep } from '@vostok/manifold';
import { DIAGONAL_WIDTH, type Fit, type HangCount } from '@vostok/pegboard';
import { backPlate, heightFloorOf, type Hang, type MeshOut, type RGB } from '@vostok/pegboard/solids';
import { BACK_TOP_R, finishModule, type BuildResult, type Placing } from './build';
import { heldMesh } from './held';

/** What is drawn on the arm: rolls of tape, or spools of filament. */
export type TapeThing = 'roll' | 'spool';

export interface TapeSpec {
  kind: 'tape';
  /** How wide each roll is, mm. */
  rollWidth: number;
  /** Across the hole in the roll, mm. */
  core: number;
  /** How many rolls, side by side along the arm. */
  count: number;
  /** What is drawn on the arm, for the screen only. Absent: rolls. */
  thing?: TapeThing;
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

/** The back plate, mm. A little thicker than a bin's: the arm's whole load comes through it. */
export const TAPE_BACK = 4;
/** The arm's round is this far inside the core's, mm. */
export const CORE_CLEARANCE = 0.5;
/** The bump's crest stands this far outside the core's radius, mm: a cardboard core flexes over it. */
export const BUMP_OVER = 0.6;
/** The arm past the last roll, mm: the bump, its ramps and its crest. */
export const BUMP_LENGTH = 6;
const BUMP_RAMP = 2.5;
/** However big the core, the arm's section is no bigger than this, mm: its top still follows the core. */
export const ARM_HEIGHT_MAX = 22;
export const ARM_WIDTH_MAX = 30;
/** Past each side of the arm, the back plate, mm. */
const PLATE_PAST_ARM = 2;
/** How tall the back stands, mm: two rows on clips or hooks, so the arm's pull is shared. */
const BACK_MIN = { clips: 52, hooks: 60 } as const;
/** How thick the roll is drawn, mm, and a spool: its flanges' radius and thickness, and how far out the
 *  filament is wound. */
const ROLL_THICK = 14;
const SPOOL = { r: 100, flange: 4, wound: 90 } as const;

type Sized = Pick<TapeSpec, 'rollWidth' | 'core' | 'count' | 'hang'>;
/** The arm's round, the round at the crest of the bump, mm. */
export const armRadius = (core: number): number => core / 2 - CORE_CLEARANCE;
export const crestRadius = (core: number): number => core / 2 + BUMP_OVER;
/** The arm's height, mm. A full round cut flat where its sides lean 45 degrees, so it needs no support,
 *  held to the cap. */
export const armHeight = (core: number): number => Math.min(ARM_HEIGHT_MAX, armRadius(core) * (1 + Math.SQRT1_2));
/** Across the plate, mm: past the arm's widest part, at least wide enough for two mounts. */
export const tapeWidth = (s: Pick<TapeSpec, 'core'>): number => +Math.max(Math.min(ARM_WIDTH_MAX, 2 * crestRadius(s.core)) + 2 * PLATE_PAST_ARM, DIAGONAL_WIDTH + 1).toFixed(2);
/** How tall the back stands, mm. */
export const tapeBack = (s: Pick<TapeSpec, 'core' | 'hang'>): number => Math.max(BACK_MIN[s.hang], heightFloorOf(tapeWidth(s), s.hang));
/** The arm from the plate's face to its tip, mm: the rolls, a millimetre of play each, and the bump. */
export const armLength = (s: Pick<Sized, 'rollWidth' | 'count'>): number => s.count * (s.rollWidth + 1) + BUMP_LENGTH;
/** Front to back, mm. */
export const tapeReach = (s: Pick<Sized, 'rollWidth' | 'count'>): number => TAPE_BACK + armLength(s);

/** The arm's section at this round: a circle on the arm's centre, flat on the bed, held to the width
 *  cap. Its top is the arm's height for the arm's own round, a little over for the bump's. */
function armSection(wasm: any, keep: Keep, core: number, radius: number): any {
  const cz = armHeight(core) - armRadius(core), hw = ARM_WIDTH_MAX / 2, top = armHeight(core) + BUMP_OVER + CORE_CLEARANCE + 1;
  const round = keep(keep(wasm.CrossSection.circle(radius, 128)).translate([0, cz]));
  return keep(round.intersect(keep(csOf(wasm, [[-hw, 0], [hw, 0], [hw, top], [-hw, top]]))));
}

/** A section run `length` toward the front, starting at `y`. */
function run(wasm: any, keep: Keep, section: any, y: number, length: number): any {
  return keep(keep(keep(extrude(wasm, section, length)).rotate([90, 0, 0])).translate([0, y, 0]));
}

/** What it holds, shown on the stage and never exported: a ring per roll or spool, its core resting on
 *  the arm. */
function rolls(wasm: any, keep: Keep, s: TapeSpec): MeshOut {
  const ri = s.core / 2, ro = ri + ROLL_THICK;
  const circle = (r: number) => keep(wasm.CrossSection.circle(r, 64));
  const ring = (r: number) => keep(circle(r).subtract(circle(ri)));
  const spool = (y: number) => {
    const flange = ring(SPOOL.r);
    return [run(wasm, keep, flange, y, SPOOL.flange), run(wasm, keep, ring(SPOOL.wound), y - SPOOL.flange + 0.5, s.rollWidth - 2 * SPOOL.flange + 1), run(wasm, keep, flange, y - s.rollWidth + SPOOL.flange, SPOOL.flange)];
  };
  const cz = armHeight(s.core) - ri;
  const isSpool = s.thing === 'spool' && s.rollWidth > 3 * SPOOL.flange;
  const solids = Array.from({ length: s.count }, (_, i) => -TAPE_BACK - 0.5 - i * (s.rollWidth + 1)).flatMap((y) => (isSpool ? spool(y) : [run(wasm, keep, ring(ro), y, s.rollWidth)]));
  return heldMesh(wasm, keep, solids.map((m) => keep(m.translate([0, 0, cz]))));
}

export function buildTape(wasm: any, s: TapeSpec): BuildResult {
  return withScope((keep) => {
    const W = tapeWidth(s), H = tapeBack(s);
    const root = -TAPE_BACK + 0.5;
    const stop = -TAPE_BACK - s.count * (s.rollWidth + 1);
    const tip = -TAPE_BACK - armLength(s);
    const low = armSection(wasm, keep, s.core, armRadius(s.core));
    const high = armSection(wasm, keep, s.core, crestRadius(s.core));

    const arm = run(wasm, keep, low, root, root - stop + 0.5);
    // The bump: ramp up, crest, ramp down. A hull, since the section only grows and then only shrinks
    // along it, so each ramp is straight.
    const slice = (section: any, y: number) => run(wasm, keep, section, y, 0.01);
    const bump = keep(wasm.Manifold.hull([slice(low, stop), slice(high, stop - BUMP_RAMP), slice(high, stop - BUMP_LENGTH + BUMP_RAMP), slice(low, tip + 0.01)]));

    const body = keep(wasm.Manifold.union([backPlate(wasm, keep, W, H, TAPE_BACK), arm, bump]));
    const built = finishModule(wasm, keep, {
      body, name: 'Tape holder', color: s.color, width: W, back: H, thick: TAPE_BACK, margin: 0.6, topRound: BACK_TOP_R,
      hang: s.hang, hangCount: s.hangCount ?? null, place: s.place, fit: s.fit, boardThickness: s.boardThickness, seed: s.seed, board: s.board,
      size: [W, tapeReach(s), H],
    });
    built.item = [rolls(wasm, keep, s)];
    return built;
  });
}
