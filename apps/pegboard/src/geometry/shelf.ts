// The Shelf, built in the worker with manifold-3d: a flat floor, a back wall behind it that carries
// the mounts, a lip along its edge if asked for, and a gusset at each end unless the lip's own sides
// already stiffen it.
//
// Module frame, as the Bin's: x across (centred), z up from the bed, the back against the board at
// y = 0, the front toward -y. It prints as it hangs: the floor lies on the bed, the back and the lip
// stand straight up from it, the gussets lean at 45 degrees and the hex holes run straight through,
// so nothing starts in the air but a hook's lip above the bed.
import { csOf, extrude, withScope, type Keep } from '@vostok/manifold';
import type { Fit, HangCount } from '@vostok/pegboard';
import { HOOK, backPlate, frontRounded, heightFloorOf, sidewaysSection, type Hang, type MeshOut, type RGB } from '@vostok/pegboard/solids';
import { finishModule, lineWall, type BuildResult, type Placing } from './build';
import { heldMesh, roundedRect, standing } from './held';

type Pt = [number, number];

export type ShelfBorder = 'none' | 'front' | 'all' | 'gap';
export type ShelfHoles = 'solid' | 'hex';
/** What is drawn standing on it. */
export type ShelfThing = 'none' | 'phone' | 'tablet';
export const SHELF_THINGS: readonly ShelfThing[] = ['none', 'phone', 'tablet'];
/** The back: a wall up the board with two rows of mounts, or flat, a strip that carries one row of
 *  hooks level with the floor. */
export type ShelfBack = 'tall' | 'flat';

export interface ShelfSpec {
  kind: 'shelf';
  /** Across, mm. */
  width: number;
  /** Front to back, the back wall included, mm. */
  depth: number;
  border: ShelfBorder;
  holes: ShelfHoles;
  /** Absent: tall. */
  back?: ShelfBack;
  /** What is drawn standing on it, for the screen only. Absent: nothing. */
  thing?: ShelfThing;
  /** A flat back hangs on hooks whatever this says. */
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

/** The floor's and the back wall's thickness, mm. */
export const SHELF_FLOOR = 3;
export const SHELF_BACK = 3;
/** The lip stands this far above the floor, this thick, mm. */
export const SHELF_LIP = 10;
export const SHELF_LIP_WALL = lineWall(4);
/** A gusset's thickness, mm. */
export const SHELF_GUSSET = lineWall(5);
/** The gap in the middle of the front lip, for a charging cable, mm. */
export const SHELF_CABLE_GAP = 22;
/** The floor's front corners, mm. */
export const SHELF_CORNER = 4;
/** The hex holes: across the flats, the web between two, how far they keep from an edge, mm. */
export const SHELF_HEX = { across: 8, web: 1.6, clear: 6 } as const;

/** A flat back's height, mm: one hook's, its lip standing on the bed beside the floor and its root on
 *  top. The same height as the lip, so a flat shelf with a border all round is level all round. */
export const SHELF_FLAT_BACK = HOOK.drop + HOOK.stem;
/** The narrowest flat shelf, mm: two columns of hooks, so it cannot swing on one. */
export const SHELF_FLAT_MIN_WIDTH = 80;

type Sized = Pick<ShelfSpec, 'width' | 'depth' | 'hang' | 'back'>;
/** How tall the back wall stands, mm: two rows of mounts, three lattice rows on a deep shelf; a flat
 *  back one hook's height. */
export const shelfBack = (s: Sized): number =>
  s.back === 'flat' ? SHELF_FLAT_BACK : Math.max(s.depth > 150 ? 100 : 60, heightFloorOf(s.width, s.hang));

const CORNER_TO_CORNER = SHELF_HEX.across / Math.sqrt(3);
const HEX_PITCH = SHELF_HEX.across + SHELF_HEX.web;
const HEX_ROW_GAP = (HEX_PITCH * Math.sqrt(3)) / 2;

/** Each row of holes' y, front to back, centred in the room the floor leaves; none on a shelf too
 *  shallow for one row. */
function holeRows(depth: number): number[] {
  const back = -SHELF_BACK - SHELF_HEX.clear - CORNER_TO_CORNER;
  const front = -depth + SHELF_HEX.clear + CORNER_TO_CORNER;
  if (back < front) return [];
  const n = Math.floor((back - front) / HEX_ROW_GAP + 1e-9) + 1;
  const mid = (back + front) / 2;
  return Array.from({ length: n }, (_, j) => mid + (j - (n - 1) / 2) * HEX_ROW_GAP);
}

/** Whether a shelf this deep has room for a row of holes at all. */
export const hexFits = (depth: number): boolean => holeRows(depth).length > 0;

/** The hex holes' outlines: pointy ends front and back, flat sides across, every other row half a
 *  pitch over, mirrored about x = 0. */
export function shelfHoleRings(width: number, depth: number): Pt[][] {
  const across = width / 2 - SHELF_HEX.clear - SHELF_HEX.across / 2;
  const hex = (cx: number, cy: number): Pt[] => Array.from({ length: 6 }, (_, i): Pt => {
    const a = (Math.PI / 3) * (i + 0.5);
    return [cx + CORNER_TO_CORNER * Math.cos(a), cy + CORNER_TO_CORNER * Math.sin(a)];
  });
  const rings: Pt[][] = [];
  holeRows(depth).forEach((y, j) => {
    for (let x = j % 2 ? HEX_PITCH / 2 : 0; x <= across + 1e-9; x += HEX_PITCH) {
      rings.push(hex(x, y));
      if (x > 0) rings.push(hex(-x, y));
    }
  });
  return rings;
}

/** A rectangle, counter-clockwise. */
const rect = (wasm: any, x0: number, y0: number, x1: number, y1: number) => csOf(wasm, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);

/** The lip, standing on the floor: the outline's outer band, cut back to the front edge unless it runs
 *  all the way round, and opened in the middle for a cable. */
function lipOf(wasm: any, keep: Keep, s: ShelfSpec, outline: any): any {
  const W = s.width, D = s.depth, t = SHELF_LIP_WALL;
  const inside = keep(csOf(wasm, frontRounded(-W / 2 + t, W / 2 - t, -D + t, 1, SHELF_CORNER - t)));
  let band = keep(outline.subtract(inside));
  const front = -D + SHELF_CORNER;
  if (s.border !== 'all') band = keep(band.intersect(keep(rect(wasm, -W, -D - 1, W, front))));
  if (s.border === 'gap') band = keep(band.subtract(keep(rect(wasm, -SHELF_CABLE_GAP / 2, -D - 1, SHELF_CABLE_GAP / 2, front))));
  return keep(keep(extrude(wasm, band, SHELF_LIP + 0.5)).translate([0, 0, SHELF_FLOOR - 0.5]));
}

/** The two gussets: a right triangle up the back wall and along the floor at 45 degrees, its long
 *  side rising from the floor as far out as the floor's corner allows and never to the wall's top. */
function gussetsOf(wasm: any, keep: Keep, s: ShelfSpec, back: number): any[] {
  const run = Math.min(s.depth - SHELF_CORNER - SHELF_BACK - 0.5, back - SHELF_FLOOR - 1.5);
  const y = -SHELF_BACK + 0.5, z = SHELF_FLOOR - 0.5;
  const side = keep(csOf(wasm, [[y, z], [y, z + run + 1], [y - run - 1, z]]));
  const one = sidewaysSection(wasm, keep, side, SHELF_GUSSET);
  const at = s.width / 2 - SHELF_GUSSET / 2;
  return [-at, at].map((x) => keep(one.translate([x, 0, 0])));
}

/** What it holds, shown on the stage and never exported: a phone or a tablet on end, its screen to
 *  the front, as close to the back as it goes. */
function items(wasm: any, keep: Keep, s: ShelfSpec): MeshOut[] {
  const size = s.thing === 'phone' ? { w: 72, h: 148, t: 8, r: 10, rim: 3 } : s.thing === 'tablet' ? { w: 178, h: 248, t: 6.5, r: 11, rim: 8 } : null;
  if (!size) return [];
  const { w, h, t, r, rim } = size, z = SHELF_FLOOR, y = -Math.min(SHELF_BACK + 6, s.depth - SHELF_LIP_WALL - t - 1);
  const outline = keep(csOf(wasm, roundedRect(-w / 2, z, w / 2, z + h, r)));
  const screen = keep(csOf(wasm, roundedRect(-w / 2 + rim, z + rim, w / 2 - rim, z + h - rim, Math.max(2, r - rim))));
  const body = standing(wasm, keep, outline, y, t);
  return [heldMesh(wasm, keep, [keep(body.subtract(standing(wasm, keep, screen, y - t + 0.8, 2)))])];
}

export function buildShelf(wasm: any, s: ShelfSpec): BuildResult {
  return withScope((keep) => {
    const W = s.width, D = s.depth, H = shelfBack(s);
    const outline = keep(csOf(wasm, frontRounded(-W / 2, W / 2, -D, -SHELF_BACK + 0.5, SHELF_CORNER)));
    const rings = s.holes === 'hex' ? shelfHoleRings(W, D) : [];
    const floor = rings.length ? keep(outline.subtract(keep(csOf(wasm, rings)))) : outline;

    const pieces = [keep(extrude(wasm, floor, SHELF_FLOOR)), backPlate(wasm, keep, W, H, SHELF_BACK, 0)];
    if (s.border !== 'none') pieces.push(lipOf(wasm, keep, s, outline));
    if (s.border !== 'all') pieces.push(...gussetsOf(wasm, keep, s, H));
    const body = keep(wasm.Manifold.union(pieces));

    // A flat back is one row of hooks, counted across, never picked or slid: there is nowhere up
    // its strip to move them to.
    const flat = s.back === 'flat';
    const hangCount = flat ? (s.hangCount ? { across: s.hangCount.across, rows: 1 } : null) : (s.hangCount ?? null);
    const built = finishModule(wasm, keep, {
      body, name: 'Shelf', color: s.color, width: W, back: H, thick: SHELF_BACK, margin: 0.6,
      hang: flat ? 'hooks' : s.hang, hangCount, place: flat ? undefined : s.place, fit: s.fit, boardThickness: s.boardThickness, seed: s.seed, board: s.board,
      size: [W, D, H],
    });
    const held = items(wasm, keep, s);
    if (held.length) built.item = held;
    return built;
  });
}
