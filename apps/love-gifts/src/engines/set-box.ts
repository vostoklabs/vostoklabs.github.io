// The box a set of flat pieces comes in: walls that follow their outline, a lid with a soft edge
// that drops over them, and a heart through the floor, where a finger pushes the pile up and out.
import type { Piece, Pose } from '../gift';
import type { Kit } from '../kit/kit';
import type { Pt, Section } from '../kit/section';
import type { Solid, V3 } from '../kit/solid';
import { bend, loft } from './loft';

const WALL = 2;
export const FLOOR = 1.6;
/** Air round the pieces, mm. */
const AIR = 0.6;
/** The lid, and how deep the wall goes into it. */
const LID = 6;
const GROOVE = 3.4;
/** From the edge of the lid in to the wall. */
const SKIRT = 1.7;
/** The soft top edge of the lid. */
const EDGE = 1.6;

/** Loose, Normal, Tight: the air on each side of the wall, mm. */
const GAPS: Record<string, number> = { loose: 0.35, normal: 0.25, tight: 0.18 };
export const gapOf = (fit: unknown): number => GAPS[String(fit)] ?? 0.25;
export const FIT_HELP = 'Lid too tight? Pick Loose. Falling off? Pick Tight.';

/** The box seen from above, before it has a height. */
export interface Casing {
  room: Section;
  outer: Section;
  top: Section;
  /** The flat of the lid, inside its soft edge. */
  face: Section;
  gap: number;
}
/** `soft`: how round the inside corners of the outline are in the box, mm. */
export function casing(piece: Section, gap: number, soft: number): Casing {
  const room = piece.grow(AIR).roundIn(soft).simplify(0.01);
  const outer = room.grow(WALL);
  const top = outer.grow(gap + SKIRT);
  return { room, outer, top, face: top.grow(-EDGE), gap };
}

/** A symbol alone on a lid, made smaller until it lies inside `room`. */
export function alone(k: Kit, mark: Section | null, room: Section, x: number, y: number): Section {
  let s = mark;
  for (let i = 0; s && i < 40 && !room.holds(s.move(x, y), 0.05); i++) s = s.scale(0.95);
  return s ? s.move(x, y) : k.none();
}

export interface SetBox {
  box: Solid;
  lid: Solid;
  /** Height of the lid's top as it prints: where art goes. */
  top: number;
  /** How high the lid sits when it is on. */
  shut: number;
  /** Where piece `i` lies in the pile, the first on top. */
  at: (i: number) => number;
  /** Closed, across, deep and high. */
  size: string;
}

/** A box for `n` pieces, each `each` thick. */
export function setBox(k: Kit, c: Casing, n: number, each: number): SetBox {
  const { room, outer, top, gap } = c;
  // A printed piece comes out a hair thicker than it is drawn.
  const depth = n * (each + 0.05) + 1;
  // The lid reaches down into the box: that much more wall, and the pile stays free of it.
  const H = FLOOR + depth + GROOVE - 0.4;
  const b = room.box();
  const push = k.heart(Math.min(24, Math.min(b.w, b.h) * 0.44)).move(0, b.cy);
  const box = loft(k, [
    { of: outer, steps: [[0.5, 0], [0, 0.5], [0, H - 0.5], [0.5, H]] },
    { of: room, steps: [[-0.5, H], [0, H - 0.5], [0, FLOOR]] },
  ], push);
  const lid = loft(k, [
    { of: room.grow(-gap), steps: [[0.6, 0], [0, 0.8], [0, GROOVE]] },
    { of: outer.grow(gap + 0.1), steps: [[0, GROOVE], [0, 0.6], [-0.4, 0]] },
    { of: top, steps: [[0.4, 0], [0, 0.4], ...bend([0, LID - EDGE], [EDGE, LID], 'end'), [EDGE + 0.05, LID]] },
  ]);
  const t = top.box();
  const shut = H - GROOVE;
  return { box, lid, top: LID, shut, at: (i) => FLOOR + (n - 1 - i) * each, size: `Box ${Math.round(t.w)} × ${Math.round(t.h)} × ${Math.round(shut + LID)} mm` };
}

/** Where something is shown: its middle, and how it is turned. */
export interface Seat {
  at: V3;
  turn?: V3 | number;
}
/** A piece drawn round the origin, set down at its place on the plate, and its seat in each view. */
export function set(p: Piece, [x, y]: Pt, seats: Record<string, Seat>): Piece {
  const pose = ({ at, turn = 0 }: Seat): Pose => ({ about: [x, y, 0], turn: typeof turn === 'number' ? [0, 0, turn] : turn, move: [at[0] - x, at[1] - y, at[2]] });
  return {
    ...p,
    bodies: p.bodies.map((b) => ({ ...b, solid: b.solid.move(x, y) })),
    show: Object.fromEntries(Object.entries(seats).map(([view, seat]) => [view, pose(seat)])),
  };
}

export interface Boxed {
  /** The pieces, each drawn round the origin, and how much room one takes. */
  pieces: Piece[];
  w: number;
  h: number;
  /** How thick one is, its print and all. */
  each: number;
  casing: Casing;
  /** What stands on the lid. */
  art: Section;
  /** The colours of the box, the lid, and what stands on it. */
  slots: [box: string, lid: string, art: string];
  /** With the lid off: where the lid lies, and the first pieces, taken out. */
  lid: Seat;
  out: Seat[];
}

/** The pieces, their box and its lid: on the plate, `closed`, and `open`. */
export function boxed(k: Kit, o: Boxed): { pieces: Piece[]; size: string } {
  const n = o.pieces.length;
  const b = setBox(k, o.casing, n, o.each);
  const { w, h } = o.casing.top.box();
  const GAP = 5;
  // As many in a row as makes the whole, with the box and the lid under it, nearest to a square.
  const span = (cols: number) => Math.max(cols * (o.w + GAP), Math.ceil(n / cols) * (o.h + GAP) + h, 2 * w + GAP);
  const cols = Array.from({ length: n }, (_, i) => i + 1).reduce((a, c) => (span(c) < span(a) ? c : a), 1);
  const rows = Math.ceil(n / cols);
  const at = (i: number): Pt => [((i % cols) - (cols - 1) / 2) * (o.w + GAP), (rows - 1 - Math.floor(i / cols)) * (o.h + GAP)];
  const y = -(o.h + h) / 2 - GAP;
  const art = k.plate(o.art, b.top, k.raise, { top: 0.25 });
  // One piece at least stays in the box, unless there is only one.
  const taken = n > 1 ? Math.min(o.out.length, n - 1) : 1;
  return {
    pieces: [
      ...o.pieces.map((p, i) => {
        const inside: Seat = { at: [0, 0, b.at(i)] };
        return set(p, at(i), { open: i < taken ? o.out[i]! : inside, closed: inside });
      }),
      set({ id: 'box', name: 'Box', bodies: [{ slot: o.slots[0], name: 'Box', solid: b.box }] }, [-(w + GAP) / 2, y], { open: { at: [0, 0, 0] }, closed: { at: [0, 0, 0] } }),
      set({ id: 'lid', name: 'Lid', bodies: [{ slot: o.slots[1], name: 'Lid', solid: b.lid }, { slot: o.slots[2], name: 'Title', solid: art }] }, [(w + GAP) / 2, y], { open: o.lid, closed: { at: [0, 0, b.shut] } }),
    ],
    size: b.size,
  };
}
