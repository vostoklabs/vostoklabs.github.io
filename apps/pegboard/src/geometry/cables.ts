// Cable clips, built in the worker with manifold-3d: a strip of C-shaped rings on one back plate, each
// holding a cable that snaps in through a gap narrower than the cable.
//
// Module frame, as the Bin's: x across (centred), z up from the bed, the back against the board at
// y = 0, the front toward -y.
//
// Across: rings side by side along x, the cable running up and down through them. The ring is drawn
// from above and stood up, every wall vertical, the opening at the front.
//
// Down: rings stacked up the back, the cable running across. The ring is drawn from the side and run
// across x, so its layers are stacked across the ring and every roof has to stand up by itself: the
// bore and the outside each end in a 45 degree peak, the outside meets the back at 45 degrees below
// the ring, and the opening is turned up out of the front. An opening straight at the front would
// leave its upper jaw hanging in the air with nothing under it.
import { csOf, extrude, withScope, type Keep } from '@vostok/manifold';
import { DIAGONAL_WIDTH, type Fit, type HangCount } from '@vostok/pegboard';
import { backPlate, heightFloorOf, sidewaysSection, type Hang, type MeshOut, type RGB } from '@vostok/pegboard/solids';
import { BACK_TOP_R, finishModule, lineWall, type BuildResult, type Placing } from './build';
import { heldMesh } from './held';

export type CableDirection = 'across' | 'down';

export interface CablesSpec {
  kind: 'cables';
  /** The cable's thickness, mm. */
  cable: number;
  /** How many clips in the strip. */
  count: number;
  direction: CableDirection;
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

/** The back plate, mm: 3 mm for the mounts and the mark. */
export const CABLES_BACK = 3;
/** The ring's wall, whole nozzle lines, mm, and how much wider than the cable the bore is. */
export const CABLES_WALL = lineWall(4);
export const CABLES_FIT = 0.4;
/** The opening, as a share of the cable's diameter: narrower than the cable, so it snaps in. */
export const CABLES_OPENING = 0.85;
/** Across: how tall a ring stands. Down: how far a ring runs across, mm. */
export const CABLES_TALL = 12;
export const CABLES_RUN = 14;
/** Between neighbouring rings, and past the ends of the strip, mm. */
const GAP = 2;
/** Every union overlaps by at least this, mm. */
const OVERLAP = 0.5;
/** Convex corners of the ring are rounded by this, mm: a cable slides over them. */
const TIP = 0.5;
/** Where the Down ring's opening faces, degrees from straight back toward straight up: 90 is up, 180
 *  is the front. 120 is as far toward the front as it can face and leave no jaw hanging. */
const DOWN_OPENING_DEG = 120;
const CIRCLE = 96;

type Sized = Pick<CablesSpec, 'cable' | 'count' | 'direction' | 'hang'>;
export const cableBore = (cable: number): number => cable + CABLES_FIT;
/** The ring's outside radius, mm. */
const outsideR = (cable: number): number => cableBore(cable) / 2 + CABLES_WALL;
/** From one ring to the next along the strip, mm: across, the ring's outside; down, its height on the
 *  centre line, peak to the 45 degree foot, so neighbours stand `GAP` apart there too. */
export const cablePitch = (s: Pick<CablesSpec, 'cable' | 'direction'>): number => {
  const R = outsideR(s.cable);
  return +((s.direction === 'across' ? 2 * R : 2 * Math.SQRT2 * R) + GAP).toFixed(4);
};
/** How long the strip runs, mm: to the last ring's far end, with room past it for a plate. */
const stripLength = (s: Sized): number => s.count * cablePitch(s);
/** Across the part, mm. */
export const cablesWidth = (s: Sized): number =>
  Math.max(s.direction === 'across' ? stripLength(s) : CABLES_RUN + 2 * GAP, DIAGONAL_WIDTH + 1);
/** How tall the back stands, mm: the strip, or what it takes to carry two mounts. */
export const cablesBack = (s: Sized): number => Math.max(s.direction === 'across' ? CABLES_TALL : stripLength(s), heightFloorOf(cablesWidth(s), s.hang));

/** Where a Down ring's rings sit: y of their centres, and each centre's z. */
function downFrame(s: Sized) {
  const R = outsideR(s.cable), pitch = cablePitch(s);
  return { R, pitch, cy: -CABLES_BACK + OVERLAP - R, cz: (i: number) => R + i * pitch };
}

/** A point at `deg` round a centre, in the plane it is drawn in. */
const polar = (c: Pt, r: number, deg: number): Pt => [c[0] + r * Math.cos((deg * Math.PI) / 180), c[1] + r * Math.sin((deg * Math.PI) / 180)];
const arc = (c: Pt, r: number, from: number, to: number, steps: number): Pt[] => Array.from({ length: steps + 1 }, (_, i) => polar(c, r, from + ((to - from) * i) / steps));

/** Across: every ring drawn from above, its outside run square back to the plate so no pocket is left
 *  behind it, the bore and the opening cut, the tips rounded. */
function acrossRings(wasm: any, keep: Keep, s: CablesSpec): any {
  const r = cableBore(s.cable) / 2, R = r + CABLES_WALL, pitch = cablePitch(s), halfOpen = (s.cable * CABLES_OPENING) / 2;
  const back = -CABLES_BACK + OVERLAP, cy = back - R;
  const centres = Array.from({ length: s.count }, (_, i) => (i - (s.count - 1) / 2) * pitch);
  const circle = (x: number, radius: number) => keep(keep(wasm.CrossSection.circle(radius, CIRCLE)).translate([x, cy]));
  const outside = keep(wasm.CrossSection.union(centres.flatMap((x) => [
    circle(x, R),
    keep(csOf(wasm, [[x - R, cy], [x + R, cy], [x + R, back], [x - R, back]])),
  ])));
  const bores = keep(wasm.CrossSection.union(centres.map((x) => circle(x, r))));
  const openings = keep(wasm.CrossSection.union(centres.map((x) => keep(csOf(wasm, [[x - halfOpen, cy - R - 1], [x + halfOpen, cy - R - 1], [x + halfOpen, cy], [x - halfOpen, cy]])))));
  const plan = keep(keep(outside.subtract(bores)).subtract(openings));
  const rounded = keep(keep(plan.offset(-TIP, 'Round', 2, 32)).offset(TIP, 'Round', 2, 32));
  return keep(extrude(wasm, rounded, CABLES_TALL));
}

/** Down: every ring drawn from the side (y, z), then run across x. */
function downRings(wasm: any, keep: Keep, s: CablesSpec): any {
  const { R, pitch, cy, cz } = downFrame(s);
  const r = cableBore(s.cable) / 2, back = -CABLES_BACK + OVERLAP, halfOpen = (s.cable * CABLES_OPENING) / 2;
  const a: Pt = [Math.cos((DOWN_OPENING_DEG * Math.PI) / 180), Math.sin((DOWN_OPENING_DEG * Math.PI) / 180)];
  const n: Pt = [a[1], -a[0]];
  // The opening runs from the centre out just past the outside's furthest point, and no further: a
  // neighbour's foot starts close above.
  const cutLength = Math.SQRT2 * R + 1;

  const outsideOf = (i: number): Pt[] => {
    const c: Pt = [cy, cz(i)];
    // Peak, down the front, the 45 degree foot back to the plate, up the plate, back to the peak.
    const peak: Pt = [cy, c[1] + Math.SQRT2 * R];
    const [fx, fz] = polar(c, R, 225);
    return [peak, ...arc(c, R, 135, 225, 32), [back, fz - (back - fx)], [back, peak[1] - R]];
  };
  const boreOf = (i: number): Pt[] => {
    const c: Pt = [cy, cz(i)];
    return [[cy, c[1] + Math.SQRT2 * r], ...arc(c, r, 135, 405, 96)];
  };
  const openingOf = (i: number): Pt[] => {
    const c: Pt = [cy, cz(i)];
    const at = (t: number, w: number): Pt => [c[0] + t * a[0] + w * n[0], c[1] + t * a[1] + w * n[1]];
    return [at(0, halfOpen), at(cutLength, halfOpen), at(cutLength, -halfOpen), at(0, -halfOpen)];
  };

  const last = s.count - 1;
  const lastTop = cz(last) + (Math.SQRT2 - 1) * R;
  const spine = keep(csOf(wasm, [[cy, 0], [back, 0], [back, lastTop], [cy, lastTop]]));
  const rings = Array.from({ length: s.count }, (_, i) => keep(csOf(wasm, outsideOf(i))));
  const outside = keep(wasm.CrossSection.union([spine, ...rings]));
  const bed = keep(csOf(wasm, [[-1000, 0], [1000, 0], [1000, 2000], [-1000, 2000]]));
  const bores = keep(wasm.CrossSection.union(Array.from({ length: s.count }, (_, i) => keep(csOf(wasm, boreOf(i))))));
  const openings = keep(wasm.CrossSection.union(Array.from({ length: s.count }, (_, i) => keep(csOf(wasm, openingOf(i))))));
  const side = keep(keep(keep(outside.intersect(bed)).subtract(bores)).subtract(openings));
  return sidewaysSection(wasm, keep, side, CABLES_RUN);
}

/** What it holds, shown on the stage and never exported: a length of cable through each ring. */
function items(wasm: any, keep: Keep, s: CablesSpec): MeshOut {
  const past = 45, across = s.direction === 'across', long = (across ? CABLES_TALL : CABLES_RUN) + 2 * past;
  const one = keep(keep(wasm.Manifold.cylinder(long, s.cable / 2, s.cable / 2, 32)).translate([0, 0, -past]));
  const { R, pitch, cy, cz } = downFrame(s), lying = keep(keep(one.rotate([0, 90, 0])).translate([-CABLES_RUN / 2, 0, 0]));
  return heldMesh(wasm, keep, Array.from({ length: s.count }, (_, i) =>
    keep(across ? one.translate([(i - (s.count - 1) / 2) * pitch, -CABLES_BACK + OVERLAP - R, 0]) : lying.translate([0, cy, cz(i)]))));
}

export function buildCables(wasm: any, s: CablesSpec): BuildResult {
  return withScope((keep) => {
    const W = cablesWidth(s), H = cablesBack(s);
    const rings = s.direction === 'across' ? acrossRings(wasm, keep, s) : downRings(wasm, keep, s);
    const body = keep(backPlate(wasm, keep, W, H, CABLES_BACK).add(rings));
    const bb = body.boundingBox();
    const built = finishModule(wasm, keep, {
      body, name: 'Cable clips', color: s.color, width: W, back: H, thick: CABLES_BACK, margin: 0.6, topRound: BACK_TOP_R,
      hang: s.hang, hangCount: s.hangCount ?? null, place: s.place, fit: s.fit, boardThickness: s.boardThickness, seed: s.seed, board: s.board,
      size: [W, -bb.min[1], H],
    });
    built.item = [items(wasm, keep, s)];
    return built;
  });
}
