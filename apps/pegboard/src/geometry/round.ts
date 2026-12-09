// The Round holder, built in the worker with manifold-3d: a row of cups for round things that stand
// up (cans, bottles, glue, brushes), sharing one back plate.
//
// Module frame, as the Bin's: x across (centred), z up from the bed, the back against the board at
// y = 0, the front toward -y. It prints as it hangs, open end up, so every wall stands straight and
// nothing needs a support but a hook's lip above the bed.
import { csOf, extrude, withScope, type Keep } from '@vostok/manifold';
import { DIAGONAL_WIDTH, type Fit, type HangCount } from '@vostok/pegboard';
import { backPlate, heightFloorOf, type Hang, type MeshOut, type RGB } from '@vostok/pegboard/solids';
import { finishModule, lineWall, type BuildResult, type Placing } from './build';
import { heldMesh, turned, type Pt } from './held';

/** What is drawn standing in the cups: a plain round thing, or the one a ready-made is for. */
export type RoundThing = 'plain' | 'can' | 'dropper' | 'pot' | 'bottle' | 'battery';
export const ROUND_THINGS: readonly RoundThing[] = ['plain', 'can', 'dropper', 'pot', 'bottle', 'battery'];

export interface RoundSpec {
  kind: 'round';
  /** What it holds, across its widest part, mm. */
  diameter: number;
  /** Room between the cup and what it holds, all round, mm; absent, half of `ROUND_FIT`. */
  clearance?: number;
  /** How tall the cup is, mm. */
  depth: number;
  /** How many cups in a row. */
  count: number;
  /** What is drawn in the cups, for the screen only. Absent: plain. */
  thing?: RoundThing;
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

/** The fit round a held thing: a cup's inside is this much wider, mm. */
export const ROUND_FIT = 0.5;
/** The cup's wall, its floor, and the back plate, mm: whole nozzle lines, and 3 mm for the mounts. */
export const ROUND_WALL = lineWall(4);
export const ROUND_FLOOR = 1.6;
export const ROUND_BACK = 3;

type Sized = Pick<RoundSpec, 'diameter' | 'clearance' | 'depth' | 'count' | 'hang'>;
/** The cup's inside, mm: what it holds and the room all round it. */
export const boreOf = (s: Pick<RoundSpec, 'diameter' | 'clearance'>): number => s.diameter + 2 * (s.clearance ?? ROUND_FIT / 2);
const bore = boreOf;
/** Across the row of cups, mm. */
const rowWidth = (s: Sized): number => +(s.count * (bore(s) + ROUND_WALL) + ROUND_WALL).toFixed(2);
/** Across the whole part, mm: the row, on a back at least wide enough to carry two mounts. */
export const roundWidth = (s: Sized): number => Math.max(rowWidth(s), DIAGONAL_WIDTH + 1);
/** How tall the back stands: the cup's height, or taller when it takes that to carry two mounts. */
export const roundBack = (s: Sized): number => Math.max(s.depth, heightFloorOf(roundWidth(s), s.hang));
/** Front to back, mm. */
export const roundReach = (s: Sized): number => +(ROUND_BACK + bore(s) + ROUND_WALL).toFixed(2);

/** How tall each is in its own diameters, and its outline: share of the height, share of the radius. */
const THINGS: Record<Exclude<RoundThing, 'plain'>, { tall: number; outline: Pt[] }> = {
  can: { tall: 2.9, outline: [[0, 0.94], [0.015, 1], [0.78, 1], [0.8, 0.94], [0.86, 0.5], [0.87, 0.5], [0.87, 0.32], [0.97, 0.32], [1, 0.26]] },
  dropper: { tall: 3.2, outline: [[0, 0.94], [0.02, 1], [0.6, 1], [0.68, 0.5], [0.7, 0.5], [0.7, 0.6], [0.82, 0.5], [0.97, 0.2], [1, 0.12]] },
  pot: { tall: 1.35, outline: [[0, 0.82], [0.58, 0.92], [0.58, 1], [0.94, 1], [1, 0.94]] },
  bottle: { tall: 3.2, outline: [[0, 0.94], [0.02, 1], [0.58, 1], [0.68, 0.8], [0.74, 0.42], [0.76, 0.42], [0.76, 0.5], [0.84, 0.42], [0.98, 0.16], [1, 0.12]] },
  battery: { tall: 3.5, outline: [[0, 0.94], [0.01, 1], [0.96, 1], [0.97, 0.94], [0.97, 0.38], [1, 0.38]] },
};

/** What it holds, shown on the stage and never exported: one standing in each cup. */
function items(wasm: any, keep: Keep, s: RoundSpec): MeshOut {
  const r = s.diameter / 2, cy = -ROUND_BACK - bore(s) / 2, pitch = bore(s) + ROUND_WALL, W = rowWidth(s);
  const thing = THINGS[s.thing as keyof typeof THINGS];
  const tall = thing ? Math.max(thing.tall * s.diameter, s.depth + 0.6 * s.diameter) : Math.max(s.depth * 1.6, s.diameter * 1.5);
  const one = thing ? turned(wasm, keep, thing.outline.map(([z, k]): Pt => [z * tall, k * r]), 48) : keep(wasm.Manifold.cylinder(tall, r, r, 48));
  return heldMesh(wasm, keep, Array.from({ length: s.count }, (_, i) => keep(one.translate([-W / 2 + ROUND_WALL + bore(s) / 2 + i * pitch, cy, ROUND_FLOOR]))));
}

export function buildRound(wasm: any, s: RoundSpec): BuildResult {
  return withScope((keep) => {
    const W = roundWidth(s), H = roundBack(s), D = bore(s);
    const r = D / 2, pitch = D + ROUND_WALL, cy = -ROUND_BACK - r, row = rowWidth(s);
    const centres = Array.from({ length: s.count }, (_, i) => -row / 2 + ROUND_WALL + r + i * pitch);

    // In plan: each cup's outside, run straight back to the plate so no pocket is left behind it.
    const circle = (x: number, radius: number) => keep(keep(wasm.CrossSection.circle(radius, 96)).translate([x, cy]));
    const outsides = centres.flatMap((x) => [
      circle(x, r + ROUND_WALL),
      keep(csOf(wasm, [[x - r - ROUND_WALL, cy], [x + r + ROUND_WALL, cy], [x + r + ROUND_WALL, -ROUND_BACK + 0.5], [x - r - ROUND_WALL, -ROUND_BACK + 0.5]])),
    ]);
    const plan = keep(wasm.CrossSection.union(outsides));
    let body = keep(extrude(wasm, plan, s.depth));
    body = keep(body.add(backPlate(wasm, keep, W, H, ROUND_BACK)));
    const bores = keep(wasm.CrossSection.union(centres.map((x) => circle(x, r))));
    body = keep(body.subtract(keep(keep(extrude(wasm, bores, s.depth + 1)).translate([0, 0, ROUND_FLOOR]))));

    const built = finishModule(wasm, keep, {
      body, name: 'Round holder', color: s.color, width: W, back: H, thick: ROUND_BACK, margin: 0.6,
      hang: s.hang, hangCount: s.hangCount ?? null, place: s.place, fit: s.fit, boardThickness: s.boardThickness, seed: s.seed, board: s.board,
      size: [W, roundReach(s), H],
    });
    built.item = [items(wasm, keep, s)];
    return built;
  });
}
