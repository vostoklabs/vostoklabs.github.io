// The pieces on their build plates, exactly as the 3MF holds them.
import { packShelf, plateSize } from '@vostok/plates';
import type { BodyOut, BuildOut, PieceOut } from './kit/build';

const MARGIN = 6;
const GAP = 4;

export interface Laid {
  /** For each piece, in order: how far it moves from where it was built, and its plate from 0. */
  at: { x: number; y: number; plate: number }[];
  plates: number;
  /** A piece has two colours in one layer, so no filament change by hand will do. */
  ams: boolean;
  /** The first piece no plate of this size takes, mm. */
  tooBig?: { name: string; set: number; w: number; d: number };
}

const size = (p: PieceOut) => ({ w: p.max[0] - p.min[0], d: p.max[1] - p.min[1] });

/** A colour, from one height to another. */
type Band = { colour: string; lo: number; hi: number };
const heights = new WeakMap<BodyOut, [number, number]>();
function bandsOf(p: PieceOut, colour: (slot: string) => string): Band[] {
  return p.bodies.map((b) => {
    let h = heights.get(b);
    if (!h) {
      h = [Infinity, -Infinity];
      for (let i = 2; i < b.positions.length; i += 3) h = [Math.min(h[0], b.positions[i]!), Math.max(h[1], b.positions[i]!)];
      heights.set(b, h);
    }
    return { colour: colour(b.slot), lo: h[0], hi: h[1] };
  });
}
/** Two colours meet in a layer. */
const clash = (a: Band[], b: Band[]) => a.some((x) => b.some((y) => x.colour !== y.colour && Math.min(x.hi, y.hi) - Math.max(x.lo, y.lo) > 0.05));

/** Pieces of different colours go on plates of their own: side by side they would cost a filament
 *  change on every layer they share. So does a piece with words on it beside a taller one, unless
 *  the gift needs an AMS anyway. Within a colour a gift keeps its own arrangement when that fits;
 *  else, and for a list, the pieces are packed. */
export function layOut(sets: BuildOut[], plate: [number, number], colour: (slot: string, piece: number) => string): Laid {
  const pieces = sets.flatMap((s) => s.pieces);
  const at: Laid['at'] = [];
  const bands = pieces.map((p, i) => bandsOf(p, (slot) => colour(slot, i)));
  const ams = bands.some((b) => clash(b, b));
  const groups: { colour: string; bands: Band[]; at: number[] }[] = [];
  pieces.forEach((p, i) => {
    const c = colour(p.main, i);
    const mate = groups.find((g) => g.colour === c && (ams || !clash(g.bands, bands[i]!)));
    if (!mate) groups.push({ colour: c, bands: [...bands[i]!], at: [i] });
    else {
      mate.at.push(i);
      mate.bands.push(...bands[i]!);
    }
  });
  const room = { w: plate[0] - 2 * MARGIN, d: plate[1] - 2 * MARGIN };
  const big = pieces.find((p) => size(p).w > room.w || size(p).d > room.d);
  let plates = 0;
  for (const { at: group } of groups) {
    const mine = group.map((i) => pieces[i]!);
    // Where each piece's corner goes, on which plate of this colour.
    const asBuilt = mine.map((p) => ({ x: p.min[0], y: p.min[1], plate: 0 }));
    const all = extent(asBuilt, mine);
    const spots = sets.length === 1 && (big || (all.w <= room.w && all.d <= room.d)) ? asBuilt : packShelf(mine.map(size), { plate, margin: MARGIN, gap: GAP });
    const count = Math.max(...spots.map((s) => s.plate)) + 1;
    // Each plate's own pieces are centred on it, as the 3MF writer does.
    const mid = Array.from({ length: count }, (_, n) => {
      const on = spots.flatMap((s, k) => (s.plate === n ? [k] : []));
      return extent(on.map((k) => spots[k]!), on.map((k) => mine[k]!));
    });
    spots.forEach((s, k) => {
      const p = mine[k]!;
      at[group[k]!] = { x: s.x - mid[s.plate]!.cx - p.min[0], y: s.y - mid[s.plate]!.cy - p.min[1], plate: plates + s.plate };
    });
    plates += count;
  }
  return { at, plates, ams, ...(big ? { tooBig: { name: big.name, set: sets.findIndex((s) => s.pieces.includes(big)), ...size(big) } } : {}) };
}

/** The plate the file is laid on: the one picked, but not wider than the A1 the file is set up for
 *  when it holds several, or one plate's pieces would lie on the next. */
export function layOnPlates(sets: BuildOut[], picked: [number, number], colour: (slot: string, piece: number) => string): { laid: Laid; plate: [number, number] } {
  const laid = layOut(sets, picked, colour);
  const a1 = plateSize('a1');
  const plate: [number, number] = [Math.min(picked[0], a1[0]), Math.min(picked[1], a1[1])];
  if (laid.plates < 2 || (plate[0] === picked[0] && plate[1] === picked[1])) return { laid, plate: picked };
  const again = layOut(sets, plate, colour);
  return again.tooBig ? { laid, plate: picked } : { laid: again, plate };
}

function extent(corners: { x: number; y: number }[], pieces: PieceOut[]) {
  const x0 = Math.min(...corners.map((c) => c.x));
  const y0 = Math.min(...corners.map((c) => c.y));
  const x1 = Math.max(...corners.map((c, i) => c.x + size(pieces[i]!).w));
  const y1 = Math.max(...corners.map((c, i) => c.y + size(pieces[i]!).d));
  return { w: x1 - x0, d: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}
