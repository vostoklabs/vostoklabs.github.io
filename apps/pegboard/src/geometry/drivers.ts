// The Screwdriver and bit holder, built in the worker with manifold-3d: a solid block with a grid of
// holes, standing on the bed so the holes run straight up and nothing needs a support. Turned by the
// Tilt, the block leans forward over its upright back the way a leaning Bin does, and the holes lean
// with it, at most 30 degrees from upright.
//
// Module frame, as the Bin's: x across (centred), z up from the bed, the back against the board at
// y = 0, the front toward -y.
import { csOf, extrude, withScope, type Keep } from '@vostok/manifold';
import { CLIP, DIAGONAL_WIDTH, type Fit, type HangCount } from '@vostok/pegboard';
import { backPlate, frontRounded, heightFloorOf, type Hang, type MeshOut, type RGB } from '@vostok/pegboard/solids';
import { backHeightOf, finishModule, standTurned, turnExtraOf, turnForward, type BuildResult, type Placing } from './build';
import { clamp, heldMesh, hexagon, turned, type Pt } from './held';

export type HoleType = 'driver' | 'bit' | 'hex';
/** What is drawn standing in a screwdriver's holes. */
export type DriverThing = 'screwdriver' | 'deburring';

export interface DriversSpec {
  kind: 'drivers';
  holeType: HoleType;
  /** What goes in, mm: a screwdriver's shaft across, a hex key across its flats. The hole adds its
   *  room to it. A bit's is fixed. */
  size: number;
  /** What is drawn in a screwdriver's holes, for the screen only. Absent: screwdrivers. */
  thing?: DriverThing;
  /** Holes in a row across. */
  count: number;
  /** Rows, front to back. */
  rows: number;
  /** How deep the holes are: the block's own height, mm. */
  depth: number;
  /** Degrees the block is turned forward: 0 is flat. */
  tilt: number;
  /** From the board to the back edge of the first row of holes, mm, so a fat handle clears the
   *  board; absent, as close as the plate and the margin allow. */
  fromBoard?: number;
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

/** A 1/4 inch bit's pocket, across its flats, and its floor, mm. */
export const BIT_FLATS = 6.6;
export const BIT_FLOOR = 1.6;
/** The room a hex key's hole gets across its flats, mm. */
export const HEX_FIT = 0.3;
/** The room a screwdriver's hole gets across, mm: a shaft slides in and out without catching. */
export const DRIVER_FIT = 0.5;
/** The least centre to centre for screwdrivers, mm: most handles are 25 to 35 across. */
export const DRIVER_PITCH = 28;
/** The back plate: 3 mm for the mounts and the mark. */
export const DRIVERS_BACK = 3;
/** What the block adds to its rows of holes, each way, mm. */
const MARGIN = 4;

type Holes = Pick<DriversSpec, 'holeType' | 'size'>;
type Placed = Holes & Pick<DriversSpec, 'fromBoard'>;
/** Centre to centre, mm: a handle has to clear its neighbour (a handle is about three and a half
 *  shafts across), a bit only needs its wall. */
export const pitchOf = (s: Holes): number => (s.holeType === 'bit' ? 10 : s.holeType === 'hex' ? Math.max(s.size + 4, 8) : +Math.max(3.5 * s.size, DRIVER_PITCH).toFixed(2));
/** A round hole across, mm: the shaft and its room. */
const driverHoleOf = (s: Holes): number => s.size + DRIVER_FIT;
/** From a hole's middle to its back edge, mm: a hex stands corner to the back. */
const holeBackOf = (s: Holes): number => (s.holeType === 'driver' ? driverHoleOf(s) / 2 : (s.holeType === 'bit' ? BIT_FLATS : s.size + HEX_FIT) / Math.sqrt(3));
/** The nearest the holes come to the board: the back plate and a 2 mm wall, mm. */
export const DRIVERS_FROM_BOARD_MIN = DRIVERS_BACK + 2;
/** From the board to the first row's middle, mm. Absent a distance, the plate and half the margin
 *  behind half a pitch. */
const firstRowOf = (s: Placed): number => (s.fromBoard === undefined ? DRIVERS_BACK + MARGIN / 2 + pitchOf(s) / 2 : s.fromBoard + holeBackOf(s));
/** Across the block, mm. */
export const blockWidth = (s: Holes & Pick<DriversSpec, 'count'>): number => s.count * pitchOf(s) + MARGIN;
/** Front to back along the block's floor, the back plate included, mm: to the first row, the rows,
 *  and half a pitch and half the margin past the last. */
export const blockDepth = (s: Placed & Pick<DriversSpec, 'rows'>): number => firstRowOf(s) + (s.rows - 0.5) * pitchOf(s) + MARGIN / 2;
type Sized = Placed & Pick<DriversSpec, 'count' | 'rows' | 'depth' | 'tilt' | 'hang'>;
/** Across the whole part, mm: the block, on a back at least wide enough to carry two mounts. */
export const driversWidth = (s: Holes & Pick<DriversSpec, 'count'>): number => Math.max(blockWidth(s), DIAGONAL_WIDTH + 1);
/** How tall the back stands: the block's top edge, or the height that carries two mounts. */
export const driversBack = (s: Sized): number => Math.max(backHeightOf(blockDepth(s), s.depth, s.tilt), heightFloorOf(driversWidth(s), s.hang), CLIP.h);
/** Front to back as it stands, mm: the top front edge reaches furthest. */
export const driversReach = (s: Placed & Pick<DriversSpec, 'rows' | 'depth' | 'tilt'>): number => {
  const a = (s.tilt * Math.PI) / 180;
  return +(blockDepth(s) * Math.cos(a) + s.depth * Math.sin(a)).toFixed(2);
};
/** A hole's outline at the origin. A hex stands corner to the front and back, so tilted it leans over
 *  on a point, not a flat. */
function holeRing(s: Holes): Pt[] {
  if (s.holeType === 'driver') {
    const r = driverHoleOf(s) / 2;
    return Array.from({ length: 48 }, (_, i): Pt => [r * Math.cos((i * Math.PI) / 24), r * Math.sin((i * Math.PI) / 24)]);
  }
  return hexagon(s.holeType === 'bit' ? BIT_FLATS : s.size + HEX_FIT);
}

/** The holes' middles in the block's own frame: x across, y front to back, the first row nearest the
 *  back. */
export function holeCentres(s: Placed & Pick<DriversSpec, 'count' | 'rows'>): Pt[] {
  const p = pitchOf(s), W = blockWidth(s), first = firstRowOf(s);
  const out: Pt[] = [];
  for (let j = 0; j < s.rows; j++) for (let i = 0; i < s.count; i++) out.push([-W / 2 + MARGIN / 2 + p / 2 + i * p, -first - j * p]);
  return out;
}

/** A bit's shank across its flats, a quarter inch, mm. */
const BIT_SHANK = 6.35;

/** A screwdriver hanging by its handle: the handle's foot on the block's top, the blade down through
 *  the hole and out below. A handle is about three shafts across, and never into the next one. */
function screwdriver(wasm: any, keep: Keep, s: DriversSpec): any {
  const H = s.depth, r = s.size / 2, R = clamp(3.2 * s.size, 12, Math.min(36, pitchOf(s) - 3)) / 2, tall = clamp(7 * R, 45, 100), low = -Math.max(45, 6 * s.size), tip = 1.4 * s.size;
  const handle: Pt[] = [[0, 0.56], [0.08, 0.62], [0.18, 1], [0.36, 0.84], [0.55, 0.92], [0.82, 1], [0.95, 0.84], [1, 0.5]].map(([z, k]): Pt => [H + z! * tall, k! * R]);
  const shaft = turned(wasm, keep, [[low + tip, r], [H, r], ...handle]);
  // The blade, ground flat toward its tip.
  const blade = keep(wasm.Manifold.hull([
    keep(keep(wasm.Manifold.cylinder(0.1, r, r, 32)).translate([0, 0, low + tip])),
    keep(keep(wasm.Manifold.cube([1.8 * r, 0.8, 0.1])).translate([-0.9 * r, -0.4, low])),
  ]));
  return keep(shaft.add(blade));
}

/** A deburring tool: a plain handle, a short neck down the hole and the hooked blade out below. */
function deburring(wasm: any, keep: Keep, s: DriversSpec): any {
  const H = s.depth, r = s.size / 2, R = r + 4, low = -14;
  const body = turned(wasm, keep, [[low, 0.7 * r], [low + 4, r], [H, r], [H, R - 1], [H + 2, R], [H + 78, R], [H + 84, R - 2], [H + 86, R - 5]]);
  const shank = keep(keep(wasm.Manifold.cylinder(16, 1.3, 1.3, 16)).translate([0, 0, low - 15]));
  const hook = keep(keep(keep(wasm.Manifold.cylinder(13, 1.3, 0.8, 16)).rotate([0, 125, 0])).translate([0, 0, low - 14]));
  return keep(wasm.Manifold.union([body, shank, hook]));
}

/** A bit standing on its pocket's floor, tip up: the common 25 mm one, or a longer one in a pocket that
 *  would swallow it. */
function bit(wasm: any, keep: Keep, s: DriversSpec): any {
  const len = s.depth <= 20 ? 25 : Math.max(50, s.depth + 15);
  const shank = keep(keep(extrude(wasm, keep(csOf(wasm, hexagon(BIT_SHANK))), 0.55 * len)).translate([0, 0, BIT_FLOOR]));
  return keep(shank.add(turned(wasm, keep, [[0.5 * len, 2.2], [0.72 * len, 2.2], [0.76 * len, 3], [0.88 * len, 3], [len, 0.8]].map(([z, r]): Pt => [BIT_FLOOR + z!, r!]))));
}

/** A hex key: its long arm down through the hole, its short one lying on the block, toward the front. */
function hexKey(wasm: any, keep: Keep, s: DriversSpec): any {
  const ring = keep(csOf(wasm, hexagon(s.size))), r = s.size / Math.sqrt(3), z = s.depth + r, low = -Math.max(25, 10 * s.size);
  const long = keep(keep(extrude(wasm, ring, z + r - low)).translate([0, 0, low]));
  const short = keep(keep(keep(extrude(wasm, ring, clamp(6 * s.size, 14, 40))).rotate([90, 0, 0])).translate([0, 0, z]));
  return keep(long.add(short));
}

/** What it holds, shown on the stage and never exported: one in every hole, turned with the block. */
function items(wasm: any, keep: Keep, s: DriversSpec): MeshOut {
  const one = (s.holeType === 'bit' ? bit : s.holeType === 'hex' ? hexKey : s.thing === 'deburring' ? deburring : screwdriver)(wasm, keep, s);
  const all = holeCentres(s).map(([x, y]) => keep(one.translate([x, y, 0])));
  return heldMesh(wasm, keep, [turnForward(keep, all.length === 1 ? all[0] : keep(wasm.Manifold.union(all)), blockDepth(s), s.tilt)]);
}

export function buildDrivers(wasm: any, s: DriversSpec): BuildResult {
  return withScope((keep) => {
    const W = driversWidth(s), B = blockWidth(s), D = blockDepth(s), H = s.depth, back = driversBack(s), tilt = s.tilt;
    const ext = turnExtraOf(D, H, tilt);

    // The block, in its own frame: upright, its back at y = 0, floor on z = 0, and turned it runs on
    // behind its back and below its floor, to reach the board and the bed.
    let body = keep(keep(extrude(wasm, keep(csOf(wasm, frontRounded(-B / 2, B / 2, -D, ext, 2))), H + ext)).translate([0, 0, -ext]));
    body = turnForward(keep, body, D, tilt);

    // Through holes run right down past the bed; a bit's pocket stops on a floor.
    const ring = holeRing(s);
    const rings = holeCentres(s).map(([cx, cy]) => ring.map(([x, y]): Pt => [cx + x, cy + y]));
    const through = s.holeType !== 'bit';
    const low = through ? -ext - 1 : BIT_FLOOR;
    const cutter = keep(keep(extrude(wasm, keep(csOf(wasm, rings)), H + 1 - low)).translate([0, 0, low]));
    body = keep(body.subtract(turnForward(keep, cutter, D, tilt)));
    body = standTurned(wasm, keep, body, B, D, H, tilt);

    // The back plate goes on last, so a hole that runs that far ends against it: it never opens the
    // back or cuts the mounts' seat.
    body = keep(body.add(backPlate(wasm, keep, W, back, DRIVERS_BACK)));

    const built = finishModule(wasm, keep, {
      body, name: 'Screwdriver holder', color: s.color, width: W, back, thick: DRIVERS_BACK, margin: 0.6,
      hang: s.hang, hangCount: s.hangCount ?? null, place: s.place, fit: s.fit, boardThickness: s.boardThickness, seed: s.seed, board: s.board,
      size: [W, driversReach(s), back],
    });
    built.item = [items(wasm, keep, s)];
    return built;
  });
}
