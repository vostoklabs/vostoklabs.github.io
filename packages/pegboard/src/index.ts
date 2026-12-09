// The slotted pegboard the accessories hang on: the board sizes, the slot lattice, which slots
// can carry one part together, where a module's clips go, and the fit gaps. Millimetres; no
// screen, no machine, no geometry kernel.
//
// Board frame: origin at the board's top-left corner on its front face, x to the right, y down.
// Module frame: u across the module's back from its centre (+ to the right, seen from the
// front), v up from the bottom of the back.

/** A vertical stadium slot, mm: width, height, end radius. Real boards measure a little over. */
export const SLOT = { w: 5, h: 15, r: 2.5 } as const;
/** Nominal board thickness, mm (real boards 4.8 to 5.2). */
export const THICKNESS = 5;
/** Slot centres this far apart in a row, and in a column (two rows down). */
export const PITCH = 40;
/** Rows are this far apart; every other row is shifted this far sideways. */
export const ROW = 20;
/** From each edge of a board to the nearest slot centre. */
export const EDGE = 20;
/** Behind the board: the gap to the wall, and how far a part may reach behind the board's back
 *  face (the rest stays clear of the wall). */
export const BEHIND = { wall: 20, reach: 14 } as const;
/** The board's corner radius, for the picture only. */
export const CORNER_RADIUS = 10;

/** Which rows hold one slot fewer. `short-first`: the top row is the short one, so the corner
 *  position (20, 20) is empty; that is how the store boards are made. `long-first` is the other
 *  phase, for a printed board with a slot in the corner. */
export type Phase = 'short-first' | 'long-first';
export const PHASE: Phase = 'short-first';

export interface Board {
  id: string;
  /** Outer size, mm. */
  w: number;
  h: number;
}

/** The three wall-hung board sizes, all 560 tall. */
export const BOARDS: readonly Board[] = [
  { id: '360x560', w: 360, h: 560 },
  { id: '560x560', w: 560, h: 560 },
  { id: '760x560', w: 760, h: 560 },
];

/** A slot centre, board frame, mm. */
export interface Slot {
  x: number;
  y: number;
}

const whole = (v: number) => Math.abs(v - Math.round(v)) < 1e-6;

/** Whether an offset between two points of the lattice lands both on slots: whole steps of 20
 *  each way, an even number of them in all, and not nothing. So 40 across, 40 down, 20 and 20 on
 *  the diagonal, and any sum of those; never 20 straight across or straight down. */
export function fitsLattice(dx: number, dy: number): boolean {
  const a = dx / ROW;
  const b = dy / ROW;
  if (!whole(a) || !whole(b)) return false;
  const n = Math.round(a) + Math.round(b);
  return n % 2 === 0 && (Math.round(a) !== 0 || Math.round(b) !== 0);
}

/** Whether a slot is centred at (x, y) on an endless board of this phase. */
export function isSlot(x: number, y: number, phase: Phase = PHASE): boolean {
  const c = (x - EDGE) / ROW;
  const r = (y - EDGE) / ROW;
  if (!whole(c) || !whole(r)) return false;
  const odd = Math.abs(Math.round(c) + Math.round(r)) % 2 === 1;
  return phase === 'short-first' ? odd : !odd;
}

/** Slot centres inside a rectangle of the board frame, on an endless board: the piece of board
 *  drawn round a module. Row by row from the top, left to right. */
export function slotsIn(x0: number, y0: number, x1: number, y1: number, phase: Phase = PHASE): Slot[] {
  const out: Slot[] = [];
  const first = (v: number) => EDGE + Math.ceil((v - EDGE) / ROW - 1e-9) * ROW;
  for (let y = first(y0); y <= y1 + 1e-9; y += ROW)
    for (let x = first(x0); x <= x1 + 1e-9; x += ROW) if (isSlot(x, y, phase)) out.push({ x, y });
  return out;
}

/** Every slot of a board: whole slots only, 20 mm in from each edge. */
export function boardSlots(board: Board, phase: Phase = PHASE): Slot[] {
  return slotsIn(EDGE, EDGE, board.w - EDGE, board.h - EDGE, phase);
}

/* ------------------------------------------------------------------ clips */

/** What the lattice needs of a clip: its root on the back wall is this tall, and the prongs this
 *  wide over the barbs. */
export const CLIP = { h: 12, w: 6.1 } as const;
/** Fewer clips than this lets a part pivot. */
export const MIN_CLIPS = 2;
/** A part at least this tall can take a second clip on the diagonal (20 across, 20 up). */
export const DIAGONAL_HEIGHT = CLIP.h + ROW;
/** A back narrower than this cannot take the diagonal pair at any height. */
export const DIAGONAL_WIDTH = ROW + CLIP.w;
/** Counting columns, each column's centre stays this far in from the module's sides. */
const COLUMN_EDGE = 10;
/** A part taller than this gets a middle row of clips. */
const MIDDLE_ROW_ABOVE = 120;

/** A clip, module frame: `u` its centre across the back, `v` the bottom of its root. */
export interface Clip {
  u: number;
  v: number;
}

export interface Placement {
  /** Bottom row first, left to right. */
  clips: Clip[];
  columns: number;
  rows: number;
  /** The second clip is on the diagonal: one column was not enough. */
  diagonal: boolean;
}

/** One clip column per 40 mm of width, at least one. */
export const clipColumns = (w: number): number => Math.max(1, Math.floor((w - 2 * COLUMN_EDGE) / PITCH) + 1);

/** How many lattice steps of 40 the highest clip row can stand above the bed on a back `h` tall. */
const topStep = (h: number): number => Math.max(0, Math.floor((h - CLIP.h) / PITCH + 1e-9));

/** `rows` clip rows from the bed up on a back `h` tall, spread as far apart as the lattice allows:
 *  the bottom row on the bed, the top one as high as fits, the rest between them on lattice rows.
 *  Held to the rows that fit. */
function spreadRows(h: number, rows: number): number[] {
  const k = topStep(h);
  const n = Math.max(1, Math.min(rows, k + 1));
  if (n === 1) return [0];
  return Array.from({ length: n }, (_, i) => Math.round((i * k) / (n - 1)) * PITCH);
}

/** The clip rows' heights: one row on the bed for a part under 52 mm; otherwise the bottom row and
 *  the top row as far up as fits, a multiple of 40 apart, with a middle row for a tall or heavy
 *  part when there is a lattice row between them. */
function rowHeights(h: number, heavy: boolean): number[] {
  const k = topStep(h);
  if (k < 1) return [0];
  return spreadRows(h, (h > MIDDLE_ROW_ABOVE || heavy) && k >= 2 ? 3 : 2);
}

/** Whether the diagonal pair (one clip on the bed, one 20 across and 20 up) fits on this back. */
const diagonalFits = (w: number, h: number): boolean => h >= DIAGONAL_HEIGHT - 1e-9 && ROW / 2 + CLIP.w / 2 <= w / 2 + 1e-9;

/** The diagonal pair, centred. */
const diagonalPair = (): Placement => ({ clips: [{ u: -ROW / 2, v: 0 }, { u: ROW / 2, v: ROW }], columns: 1, rows: 1, diagonal: true });

/** `across` columns 40 apart, centred, in each of the given rows. */
const grid = (across: number, vs: readonly number[]): Placement => {
  const us = Array.from({ length: across }, (_, i) => (i - (across - 1) / 2) * PITCH);
  return { clips: vs.flatMap((v) => us.map((u) => ({ u, v }))), columns: across, rows: vs.length, diagonal: false };
};

/** The smallest height that takes two clips at this width: a part under 60 mm wide has one
 *  column, so it needs the diagonal pair, 32 mm tall. 0 when the width alone is enough. The
 *  height slider takes it as its minimum. */
export const clipFloorHeight = (w: number): number => (clipColumns(w) >= 2 ? 0 : DIAGONAL_HEIGHT);

/** Where the engine puts a module's clips, on the lattice: columns centred, rows from the bed
 *  up, the diagonal pair when one column and one row would leave a single clip. */
export function placeClips(w: number, h: number, opts: { heavy?: boolean } = {}): Placement {
  const columns = clipColumns(w);
  const vs = rowHeights(h, !!opts.heavy);
  if (columns === 1 && vs.length === 1 && diagonalFits(w, h)) return diagonalPair();
  return grid(columns, vs);
}

/** How many lattice steps of 20 the highest row can stand above the bed on a back `h` tall. */
const topRow = (h: number): number => Math.max(0, Math.floor((h - CLIP.h) / ROW + 1e-9));

/** The columns 20 across from the centred ones, kept to those whose centre stays `COLUMN_EDGE` in
 *  from the sides: where a row an odd number of 20 mm steps from the centred row has its slots. */
function staggered(w: number, columns: number): number[] {
  const us = Array.from({ length: columns + 1 }, (_, i) => (i - columns / 2) * PITCH);
  return us.filter((u) => Math.abs(u) <= w / 2 - COLUMN_EDGE + 1e-9);
}

/** Where the engine puts hooks, on the lattice. A hook holds by its lip over the board, so the load
 *  goes on the top row and the bottom row only stops the part swinging out: every column in the top
 *  row, as high as the back goes (in steps of 20, the board's diagonal), and one hook at each end of
 *  the bottom row, on the bed, on the slots that row lines up with (20 across when the top row is an
 *  odd number of steps up; the one in the middle when only one fits). A back too short for rows 40
 *  apart: one row on the bed, every column, so it prints with no supports. One column, the same way
 *  round: one hook on the bed and one as high as the back goes, the longest lever against the part
 *  tipping forward; straight above it when the top is an even number of steps up, 20 across when
 *  odd (a step lower when too narrow for that). A back with room for one step only: the diagonal
 *  pair, 20 up; less, the one hook. */
export function placeHooks(w: number, h: number): Placement {
  const columns = clipColumns(w);
  const n = topRow(h);
  if (columns === 1) {
    if (n >= 2) {
      if (n % 2 === 0) return grid(1, [0, n * ROW]);
      if (diagonalFits(w, h)) return { clips: [{ u: -ROW / 2, v: 0 }, { u: ROW / 2, v: n * ROW }], columns: 1, rows: 2, diagonal: false };
      return grid(1, [0, (n - 1) * ROW]);
    }
    return n >= 1 && diagonalFits(w, h) ? diagonalPair() : grid(1, [0]);
  }
  if (n < 2) return grid(columns, [0]);
  const top = grid(columns, [n * ROW]).clips;
  const low = n % 2 === 0 ? top.map((c) => c.u) : staggered(w, columns);
  const ends = low.length > 1 ? [low[0]!, low[low.length - 1]!] : low;
  return { clips: [...ends.map((u) => ({ u, v: 0 })), ...top], columns, rows: 2, diagonal: false };
}

/** A count of clips: columns across and rows up. 1 x 1 is the diagonal pair when it fits. */
export interface HangCount {
  across: number;
  rows: number;
}

/** What a module of this size can carry: the engine's own choice, the fewest that hold it (never
 *  under two clips in all), and the most that fit on its back. `auto` is what `placeClips` chooses
 *  (the diagonal pair counts as 1 x 1); `min` is 1 across when the diagonal pair fits, else 2, and
 *  1 row; `max` is a column per 40 mm of width and every lattice row 40 apart that fits on the
 *  back. A part too small for two clips (under 60 wide, under 32 tall) has min = max = 1 x 1. */
export function hangOptions(w: number, h: number): { auto: HangCount; min: HangCount; max: HangCount } {
  const max = { across: clipColumns(w), rows: topStep(h) + 1 };
  const auto = placeClips(w, h);
  return {
    auto: { across: auto.columns, rows: auto.rows },
    min: { across: Math.min(max.across, diagonalFits(w, h) ? 1 : 2), rows: 1 },
    max,
  };
}

/** The clips for a chosen count, held to `hangOptions`' range: `across` columns centred 40 apart,
 *  `rows` rows from the bed up spread as far apart as the lattice allows (a multiple of 40 apart),
 *  1 x 1 being the diagonal pair. At `hangOptions(w, h).auto` it is `placeClips(w, h)`. */
export function placeGrid(w: number, h: number, across: number, rows: number): Placement {
  const o = hangOptions(w, h);
  const held = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? Math.round(v) : lo));
  const a = held(across, o.min.across, o.max.across);
  const r = held(rows, o.min.rows, o.max.rows);
  if (a === 1 && r === 1 && diagonalFits(w, h)) return diagonalPair();
  return grid(a, spreadRows(h, r));
}

/** A stretch of a module's back, module frame, mm: `u0`..`u1` across, `v0`..`v1` up from the bed. */
export interface BackBox {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/** Every lattice point in `box` where a root `root.w` wide and `root.h` tall fits whole, in the
 *  lattice of `anchor` (any point of it, inside the box or not). `fits` turns down a spot the box
 *  alone would take: a back that is not a rectangle. Bottom row first, left to right. */
export function spotsIn(anchor: Clip, box: BackBox, root: { w: number; h: number } = CLIP, fits?: (c: Clip) => boolean): Clip[] {
  const out: Clip[] = [];
  const lo = box.u0 + root.w / 2, hi = box.u1 - root.w / 2;
  for (let b = Math.ceil((box.v0 - anchor.v) / ROW - 1e-9); anchor.v + b * ROW + root.h <= box.v1 + 1e-9; b++)
    for (let a = Math.ceil((lo - anchor.u) / ROW - 1e-9); anchor.u + a * ROW <= hi + 1e-9; a++) {
      if ((((a + b) % 2) + 2) % 2 !== 0) continue;
      const c = { u: anchor.u + a * ROW, v: anchor.v + b * ROW };
      if (!fits || fits(c)) out.push(c);
    }
  return out;
}

/** Every lattice point on a module's back where a clip fits, in the lattice of `anchor` (a clip
 *  the part already has): the targets the Board view offers. Bottom row first, left to right. */
export function backSlots(w: number, h: number, anchor: Clip): Clip[] {
  return spotsIn(anchor, { u0: -w / 2, u1: w / 2, v0: 0, v1: h });
}

/** The slots the clips go into when the first clip is in the slot at `at`: board frame, so v up
 *  the module is y up the board. */
export function onBoard(clips: readonly Clip[], at: Slot): Slot[] {
  const c0 = clips[0];
  if (!c0) return [];
  return clips.map((c) => ({ x: at.x + (c.u - c0.u), y: at.y - (c.v - c0.v) }));
}

/* ------------------------------------------------------------------ fit */

export type Fit = 'snug' | 'standard' | 'loose';

/** The gap that holds the board, mm (board thickness plus 0, 0.1 or 0.2); the hook bar's grip at
 *  the end of its ramp, which moves with it; and a clip's width over its barbs, against the 5 mm
 *  slot (a squeeze of 1.1, 0.8 or 0.4). Starting values: the print tests set them. */
export const FITS: Readonly<Record<Fit, { gap: number; grip: number; barb: number }>> = {
  snug: { gap: 5.0, grip: 4.95, barb: 6.1 },
  standard: { gap: 5.1, grip: 5.05, barb: 5.8 },
  loose: { gap: 5.2, grip: 5.15, barb: 5.4 },
};
/** The gap that holds a board `thickness` mm thick: the fit's gap moved by what the board differs
 *  from the 5 mm one. A 3 mm acrylic board takes 3.1 at Standard. */
export const boardGap = (fit: Fit, thickness: number = THICKNESS): number => FITS[fit].gap + (thickness - THICKNESS);
/** The hook bar's ramp starts this wide whatever the fit, mm. */
export const RAMP_LEAD_IN = 5.6;
/** The hook bar in its dovetail, mm a side, whatever the fit. */
export const DOVETAIL_CLEARANCE = 0.15;
/** At this many clips pressing in together gets hard, so the fit loosens one step. */
const LOOSEN_AT = 4;

/** The fit the engine builds: one step looser at four or more clips, and whether it did that. */
export function fitFor(fit: Fit, clips: number): { fit: Fit; loosened: boolean } {
  if (clips < LOOSEN_AT || fit === 'loose') return { fit, loosened: false };
  return { fit: fit === 'snug' ? 'standard' : 'loose', loosened: true };
}
