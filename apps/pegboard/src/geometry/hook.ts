// The Hook, built in the worker with manifold-3d. How it is built follows how it hangs.
//
// On hooks, in one column (the default): one flat outline run 4.6 mm across, thin enough to go
// through a slot whole: a back plate, a lip in the top slot, a straight peg in each slot below it
// to stop it swinging, and the arm, all in the plane the load is in. It prints lying on its side, so layers run along the arm and round the bend, and every wall
// stands straight up: the strongest way a hook can print, and nothing in it needs a support.
//
// On clips, or in two or more columns: neither fits that outline, so a back plate as wide as the
// mounts ask for, carrying the same clips and hooks a Bin has, with the arm at its foot. It prints
// upright, as it hangs: the arm lies on the bed, so its layers still run along it and it starts on
// something, and the plate and the mounts stand up as they do on a Bin.
//
// Module frame, as the Bin's: x across (centred), z up, the back against the board at y = 0, the
// front toward -y. `hung` is that frame, when it differs from `parts`, which is the file.
import { csOf, withScope, type Keep } from '@vostok/manifold';
import { PITCH, type Clip, type Fit, type HangCount } from '@vostok/pegboard';
import { HOOK, backForCount, backPlate, boardPiece, frontRounded, hookProfile, markVoids, meshOut, sidewaysSection, type Hang } from '@vostok/pegboard/solids';
import { finishModule, type BuildResult, type RGB } from './build';

type Pt = [number, number];

export type HookShape = 'peg' | 'short-j' | 'long-j' | 'double' | 'angled';

export interface HookSpec {
  kind: 'hook';
  shape: HookShape;
  /** How far it reaches out from the face of the board, mm. */
  reach: number;
  /** How it hangs, and how many; absent, the flat hook's lip and peg in one column. */
  hang?: Hang;
  hangCount?: HangCount | null;
  fit: Fit;
  /** The board's thickness, mm: the hooks' and clips' stems span it. Absent, the 5 mm board. */
  boardThickness?: number;
  color: RGB;
  /** The covert mark's seed; empty for none. */
  seed: string;
  /** Build the piece of board it hangs on, for the screen. */
  board: boolean;
}

/** The arm's thickness, the plate's, the corner radius of the plate, mm. */
export const HOOK_ARM = 5;
export const HOOK_PLATE = 4;
const PLATE_R = 2;
/** How wide the arm is on a back plate, across the board, mm. */
export const HOOK_ARM_WIDE = 8;
/** The plate's extent up the back of a flat hook with this many stems, mm: from just above the lowest
 *  stem's foot to past the top one. */
export const hookSpan = (rows: number) => ({ low: 2, high: HOOK.drop + (rows - 1) * PITCH + HOOK.stem + 4 });
/** The default hook's plate: a lip and a peg. */
export const HOOK_PLATE_SPAN = hookSpan(2);
/** How many a Hook can carry, the engine's choice among them. 1 x 1 is the diagonal pair. */
export const HOOK_COUNT = { auto: { across: 1, rows: 2 }, min: { across: 1, rows: 1 }, max: { across: 3, rows: 3 } } as const;
/** The arm's centre line, mm up the back of a flat hook: low on the plate, so a tall tip stays below
 *  its top. */
const ARM_AT = 14;
/** How far up the back the Double's short arm stands above the long one, mm. */
const DOUBLE_ABOVE = 24;
/** The radius of the bend where the arm turns up. */
const BEND = 6;
/** The Angled tip's rise: 45 degrees, so it prints either way up. */
const ANGLED = Math.PI / 4;

/** Whether this count is the flat hook: stems in one column, at least two of them. */
export const isFlatHook = (hang: Hang, count: HangCount): boolean => hang === 'hooks' && count.across === 1 && count.rows >= 2;

/** A quarter turn from heading along the arm to heading straight up, as points on the centre line. */
function bend(fromY: number, z: number, r: number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 1; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    pts.push([fromY - r * Math.sin(a), z + r - r * Math.cos(a)]);
  }
  return pts;
}

/** The arm's centre lines (more than one for the Double), y then z, starting in the middle of the
 *  plate at height `at`. `reach` is the outermost point of the finished arm, its thickness
 *  included. */
export function hookLines(shape: HookShape, reach: number, at = ARM_AT): Pt[][] {
  const half = HOOK_ARM / 2;
  const tip = -reach + half;
  const start: Pt = [-HOOK_PLATE / 2, at];
  /** Straight out, then a turn up to `rise` above the arm. */
  const hooked = (from: Pt, end: number, rise: number): Pt[] => {
    const r = Math.min(BEND, Math.max(1, rise - 0.5), Math.max(1, from[0] - end));
    const turn = end + r;
    const up = bend(turn, from[1], r);
    return [from, [turn, from[1]], ...up, [end, from[1] + rise]];
  };
  switch (shape) {
    case 'peg':
      return [hooked(start, tip, 6)];
    case 'short-j':
      return [hooked(start, tip, 11)];
    case 'long-j':
      return [hooked(start, tip, 24)];
    case 'angled': {
      // The last part of the arm rises at 45 degrees, as far out as the reach.
      const run = Math.min(14, (tip * -1 - HOOK_PLATE) * 0.6);
      return [[start, [tip + run, at], [tip, at + run * Math.tan(ANGLED)]]];
    }
    case 'double': {
      // Two arms: a long one with a short one above it, tips clear of each other.
      const upper: Pt = [-HOOK_PLATE / 2, at + DOUBLE_ABOVE];
      return [hooked(start, tip, 12), hooked(upper, Math.min(-HOOK_PLATE - 8, tip * 0.55), 9)];
    }
  }
}

/** A stroke of constant thickness along each line, its joints and far end round. Its first point
 *  has no round end, so the arm ends square inside the plate and never stands proud of its back. */
function strokes(wasm: any, keep: Keep, lines: readonly Pt[][], t: number): any[] {
  const out: any[] = [];
  const r = t / 2;
  for (const line of lines) {
    line.forEach(([y, z], i) => {
      if (i > 0) out.push(keep(keep(wasm.CrossSection.circle(r, 32)).translate([y, z])));
      const next = line[i + 1];
      if (!next) return;
      const dy = next[0] - y, dz = next[1] - z, len = Math.hypot(dy, dz) || 1;
      const ny = (-dz / len) * r, nz = (dy / len) * r;
      out.push(keep(csOf(wasm, [[y + ny, z + nz], [y - ny, z - nz], [next[0] - ny, next[1] - nz], [next[0] + ny, next[1] + nz]])));
    });
  }
  return out;
}

/** The flat hook: one outline, stems in one column, lying on its side in the file. Only the top stem
 *  has a lip: the ones below are straight pegs that sit in their slots and keep it from swinging. A
 *  peg is a stem's 5 mm in a 15 mm slot, so it goes in with the lip and drops the lip's 8 mm with it. */
function flatHook(wasm: any, keep: Keep, s: HookSpec, rows: number): BuildResult {
  const stems = Array.from({ length: rows }, (_, i) => HOOK.drop + i * PITCH);
  const { low, high } = hookSpan(rows);
  // Its back flat on the board, its front corners rounded.
  const plate = keep(csOf(wasm, frontRounded(low, high, -HOOK_PLATE, 0, PLATE_R).map(([z, y]): Pt => [y, z]).reverse()));
  const profile = hookProfile(s.fit, s.boardThickness);
  const lip = keep(csOf(wasm, profile));
  // The stem alone: the lip's profile without the part that turns down behind the board.
  const [rootLow, backLow, , , , rootHigh] = profile as [Pt, Pt, Pt, Pt, Pt, Pt];
  const peg = keep(csOf(wasm, [rootLow, backLow, [backLow[0], rootHigh[1]], rootHigh]));
  const lips = stems.map((v, i) => keep((i === rows - 1 ? lip : peg).translate([0, v - HOOK.drop])));
  const arm = strokes(wasm, keep, hookLines(s.shape, s.reach), HOOK_ARM);
  const outline = keep(wasm.CrossSection.union([plate, ...lips, ...arm]));
  let hung = sidewaysSection(wasm, keep, outline, HOOK.w);

  // The mark: a few sub-millimetre voids in the middle of the plate, above the arm's root.
  let voids = 0;
  if (s.seed) {
    const mid = HOOK.w / 2 - 1.15;
    ({ body: hung, voids } = markVoids(wasm, keep, hung, s.seed, HOOK_PLATE, { u: [-mid, mid], v: [ARM_AT + HOOK_ARM + 2, high - PLATE_R - 2] }));
  }

  // Lying as it prints: its side on the bed, the middle of it on the origin across the bed.
  const bb = hung.boundingBox();
  const midZ = (bb.min[2] + bb.max[2]) / 2, midY = (bb.min[1] + bb.max[1]) / 2;
  const flat = keep(keep(hung.rotate([0, 90, 0])).translate([-midZ, -midY, HOOK.w / 2]));
  const hangers: Clip[] = stems.map((v) => ({ u: 0, v }));
  const length = bb.max[2] - bb.min[2], across = bb.max[1] - bb.min[1];
  return {
    parts: [meshOut(flat, 'Hook', s.color)],
    hung: [meshOut(hung, 'Hook', s.color)],
    board: s.board ? boardPiece(wasm, keep, 30, high, s.reach, hangers, PITCH, s.boardThickness) : null,
    report: {
      size: [HOOK.w, +s.reach.toFixed(2), +high.toFixed(2)],
      footprint: [+length.toFixed(2), +across.toFixed(2)],
      sections: [],
      hangers,
      // The plate is made for its lips: there is nowhere else on it to put one.
      spots: [],
      // The pegs only steady it: the one lip is what it hangs by.
      hooks: 1,
      clips: 0,
      pegs: rows - 1,
      supports: false,
      fit: s.fit,
      loosened: false,
      voids,
      // The hung frame to the frame it prints in: x = z - midZ, y = y - midY, z = -x + w / 2.
      flatMatrix: [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -midZ, -midY, HOOK.w / 2, 1],
    },
  };
}

/** How tall an arm stands on a back plate, mm. */
const armTop = (shape: HookShape) => (shape === 'double' ? HOOK_ARM + DOUBLE_ABOVE : HOOK_ARM);

/** The back plate a count asks for, tall enough for the arms too and at least 20 mm. */
export function hookBack(hang: Hang, count: HangCount, shape: HookShape): { width: number; height: number } {
  const b = backForCount(count, hang);
  return { width: b.width, height: Math.max(b.height, armTop(shape) + 3, 20) };
}

/** The hook on a back plate, standing up as it hangs, its arm on the bed. */
function plateHook(wasm: any, keep: Keep, s: HookSpec, hang: Hang, count: HangCount): BuildResult {
  const { width, height } = hookBack(hang, count, s.shape);
  const arm = keep(wasm.CrossSection.union(strokes(wasm, keep, hookLines(s.shape, s.reach, HOOK_ARM / 2), HOOK_ARM)));
  const body = keep(backPlate(wasm, keep, width, height, HOOK_PLATE).add(sidewaysSection(wasm, keep, arm, HOOK_ARM_WIDE)));
  const built = finishModule(wasm, keep, {
    body, name: 'Hook', color: s.color, width, back: height, thick: HOOK_PLATE, margin: 0.6,
    hang, hangCount: count, fit: s.fit, boardThickness: s.boardThickness, seed: s.seed, board: s.board,
    size: [width, s.reach, height], supports: s.shape === 'double', beyond: PITCH,
  });
  // Its plate is sized for this count: there is no free spot on it to offer.
  return { ...built, report: { ...built.report, spots: [] } };
}

export function buildHook(wasm: any, s: HookSpec): BuildResult {
  const hang = s.hang ?? 'hooks';
  const count = s.hangCount ?? HOOK_COUNT.auto;
  return withScope((keep) => (isFlatHook(hang, count) ? flatHook(wasm, keep, s, count.rows) : plateHook(wasm, keep, s, hang, count)));
}
