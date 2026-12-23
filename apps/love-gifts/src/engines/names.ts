// Two names in one colour on a plate of the other: on a band across a heart ring, on a whole heart, or
// on a band by themselves. A band is straight with round ends whatever the letters do. What the
// standing names and the cake topper share.
import type { Values } from '../gift';
import type { Kit } from '../kit/kit';
import type { Section } from '../kit/section';
import { bandOn, bandShape, type Band } from './lettering';
import { NameLine } from './stand';

/** Names as two flat shapes, one lying on the other. */
export interface Crest {
  /** The letters and the symbol: the front. */
  ink: Section;
  /** What they lie on: their bands, and the heart. */
  back: Section;
  /** The whole heart, when they lie across one. */
  heart?: Section;
}

/** The least capital, mm. */
const LEAST = 5.5;
/** Two names go under each other when one line would make their capitals lower than this share of the
 *  width. */
const LOW = 0.14;
/** How far names reach across the heart they lie on, and how far a band comes out on each side of it at
 *  least, so that it looks meant, in hearts. */
const ACROSS = 1.12;
const OUT = 0.075;
/** Where the dip of a heart is, over its middle, in hearts. */
const DIP = 0.25;
/** The rounding of its point, in hearts. */
const TIP = 0.05;
/** Half the narrowest place left open in a heart, mm. */
const OPEN = 2.4;
/** The capitals names are laid out with before their size is known, mm. */
const TRY = 15;

export const namesOf = (v: Values): string[] => [v.you, v.them].map((n) => String(n ?? '').trim()).filter(Boolean);

/** Whether anything is drawn: a name, or a symbol that stands without one. */
export const isBlank = (v: Values): boolean => !namesOf(v).length && (v.symbol === 'none' || v.symbol === 'and');

/** What stands beside names with capitals 10 mm high: the symbol, `size` capitals large, or an "&" in
 *  their font, which only two names take. */
function between(k: Kit, v: Values, size: number): Section | null {
  if (v.symbol !== 'and') return k.mark(v, 10 * size);
  if (namesOf(v).length < 2) return null;
  return k.line('&', String(v.font), Number(v.symbolSize || 100) / 10).turn(-Number(v.symbolTurn || 0));
}

/** The margin round letters, and round a symbol by itself: wide enough to be a second colour, never so
 *  wide that it is a slab. */
const EDGE = 3.6;
const reach = (cap: number): number => Math.max(2, Math.min(EDGE, cap * 0.17));

/** Two names on two lines. What stands between them ends the first or begins the second, whichever
 *  is shorter. */
function twoLines(k: Kit, [a, b]: string[], mark: Section | null, face: string): NameLine[] {
  const made = [new NameLine(k, [a], face), new NameLine(k, [b], face)];
  if (!mark) return made;
  const first = made[0]!.width < made[1]!.width;
  return first ? [new NameLine(k, [a, mark], face), made[1]!] : [made[0]!, new NameLine(k, [mark, b], face)];
}

/** Lines of names, each with its band in the middle, drawn in any size: the last stands on y = 0, and
 *  the one over it comes down until its letters nearly touch. */
function rowsOf(lines: NameLine[]): (cap: number) => Section[] {
  const draw = (l: NameLine, cap: number) => {
    const row = l.at(cap, Math.max(1.5, cap * 0.1)).simplify(0.02);
    const b = bandOn(row, reach(cap));
    return row.move(-(b.x0 + b.x1) / 2);
  };
  let up = 0;
  if (lines.length > 1) {
    const [top, low] = lines.map((l) => draw(l, TRY).simplify(0.05));
    const wall = low!.grow(0.14 * TRY);
    for (up = 2.4 * TRY; up > 1.1 * TRY && top!.move(0, up - 0.5).and(wall).area() < 0.1; ) up -= 0.5;
  }
  return (cap) => lines.map((l, i) => draw(l, cap).move(0, i < lines.length - 1 ? (up * cap) / TRY : 0));
}

const across = (b: Band): number => b.x1 - b.x0;
const under = (k: Kit, y: number): Section => k.rect(2000, 1000, 0, 0, y - 500);

/** The plate of two bands under each other: one block when they are about as wide, and otherwise two
 *  steps with soft inner corners. */
function steps(k: Kit, top: Band, low: Band): Section {
  const R = Math.min(top.y1 - top.y0, low.y1 - low.y0) / 2;
  const wide = Math.max(across(top), across(low));
  if (wide - Math.min(across(top), across(low)) < 3 * R) return k.rect(wide, top.y1 - low.y0, R, 0, (top.y1 + low.y0) / 2);
  // The shorter one runs on into the middle of the longer one.
  const [long, short] = across(top) > across(low) ? [top, low] : [low, top];
  const mid = (long.y0 + long.y1) / 2;
  const [y0, y1] = short === low ? [low.y0, mid] : [mid, top.y1];
  return bandShape(k, long).add(k.rect(across(short), y1 - y0, R, 0, (y0 + y1) / 2)).roundIn(R * 0.6);
}

/** The symbol in the foot of a heart, `size` large or as large as the room there takes, no smaller than
 *  `least`: half way between the highest place it goes and the lowest, or as low as it goes. */
function inFoot(k: Kit, v: Values, room: Section, size: number, least: number, low = false): Section | null {
  const whole = (Number(v.symbolSize) || 100) / 100;
  for (let q = size; q * whole >= Math.min(least, size * whole); q *= 0.94) {
    const s = k.mark(v, q)?.centre();
    if (!s) return null;
    const [h, b, shape] = [s.box().h / 2, room.box(), s.simplify(0.05)];
    const at: number[] = [];
    for (let y = b.y0 + h; y <= b.y1 - h && !(low && at.length); y += 0.75) if (room.holds(shape.move(0, y), 0.05)) at.push(y);
    if (at.length) return s.move(0, (at[0]! + at[at.length - 1]!) / 2);
  }
  return null;
}

/** How high things may reach in a heart ring: clear of its dip. Two small windows, one on each side of
 *  it, would look like eyes. */
const topOf = (D: number, thick: number): number => DIP * D - thick - 2 * OPEN - 0.4;

/** The windows of a heart ring: what is left of its hole, with round corners. A slot, or a window too
 *  small to look meant, is closed. */
function windows(k: Kit, hole: Section, D: number): Section {
  return k.union(...hole.roundOut(Math.max(OPEN, D * 0.028)).islands().filter((s) => s.area() > 0.034 * D * D));
}

/** The names across a heart ring, `W` wide over all: they reach a little past the heart on both sides,
 *  or stay inside it when they are short. Two lines lie on a whole heart. `thick` is how wide the ring
 *  is on a heart of a width, `sunk` how much of the heart's point is out of sight, mm. Null when the
 *  letters would be too small. */
export function acrossHeart(k: Kit, v: Values, W: number, thick: (heart: number) => number, sunk = 0): Crest | null {
  const names = namesOf(v);
  const face = String(v.font);
  if (!names.length) return symbolIn(k, v, W, thick(W), sunk);
  const mark = between(k, v, 0.95);
  const both = new NameLine(k, [names[0], mark, names[1]], face);
  if (names.length > 1 && (v.rows === 'two' || (v.rows !== 'one' && ACROSS / both.width < LOW))) return onHeart(k, v, W, sunk, twoLines(k, names, v.symbol === 'and' ? mark : null, face));
  // A name long enough by itself leaves the foot of the heart for the symbol, like two lines do. An "&"
  // stays with the names.
  const alone = names.length === 1 && v.symbol !== 'none' && v.symbol !== 'and' ? new NameLine(k, [names[0]], face) : null;
  const below = !!alone && alone.width > 2.4;
  return onRing(k, v, W, thick, sunk, below ? alone : both, below);
}

/** A heart ring round the symbol, which stands in its foot. */
function symbolIn(k: Kit, v: Values, W: number, thick: number, sunk: number): Crest {
  const heart = k.heart(W, { tip: TIP });
  const hole = heart.grow(-thick);
  const room = hole.sub(under(k, heart.box().y0 + sunk + 2)).and(under(k, topOf(W, thick) - EDGE));
  const s = inFoot(k, v, room, 0.46 * W, 5, true);
  if (!s) return { ink: k.none(), back: heart.sub(hole.roundOut(OPEN)), heart };
  // One window goes round the symbol, on a line calmer than its own, down to where that is widest.
  const plate = s.grow(EDGE).roundIn(W * 0.15);
  const side = plate.and(k.rect(1, W, 0, plate.box().x1 - 0.5, 0)).box().cy;
  const open = windows(k, hole.sub(plate, under(k, side)).roundOut(W * 0.035), W).islands();
  return { ink: s, back: heart.sub(open.reduce((a, b) => (b.area() > a.area() ? b : a), k.none())), heart };
}

/** One line on a band across a heart ring. */
function onRing(k: Kit, v: Values, W: number, thick: (heart: number) => number, sunk: number, line: NameLine, below: boolean): Crest | null {
  const draw = rowsOf([line]);
  const plain = draw(TRY)[0]!.simplify(0.05);
  const tallest = (D: number) => (2 * (topOf(D, thick(D)) + 0.05 * D - reach(D * 0.2)) * TRY) / plain.box().h / D;
  let share = Math.min(0.34, tallest(W), ACROSS / line.width);
  // A name a little narrower than the heart would end in two stubs: it stays inside.
  const out = share * line.width > 0.85;
  let D = W;
  for (let i = 0; out && i < 5; i++) {
    share = Math.min(share, tallest(D));
    D = W / Math.max(1 + 2 * OUT, across(bandOn(plain.scale((share * D) / TRY), reach(share * D))) / D);
  }
  const heart = k.heart(D, { tip: TIP });
  const { y0 } = heart.box();
  const T = thick(D);
  for (; share * D >= LEAST; share *= 0.96) {
    const cap = share * D;
    const m = reach(cap);
    const row = draw(cap)[0]!;
    const { h, y1 } = row.box();
    const ink = row.move(0, Math.min(topOf(D, T), 0.05 * D + h / 2 + m) - m - y1);
    if (!out && !heart.grow(-m).holds(ink)) continue;
    const band = bandOn(ink, m);
    const hole = heart.grow(-T);
    const room = heart.grow(-Math.max(3, T * 0.7)).and(under(k, band.y0 + 1)).sub(under(k, y0 + sunk + 2.5));
    const s = below ? inFoot(k, v, room, 0.2 * D, 5) : null;
    // The lower window ends in a point of its own, over what the heart stands in.
    const lower = s ? k.none() : windows(k, hole.and(hole.move(0, sunk * 0.4)).and(under(k, band.y0)), D);
    const half = Math.max(across(band) / 2, (0.5 + OUT) * D);
    const whole = out ? heart.add(bandShape(k, { ...band, x0: -half, x1: half })).roundIn(D * 0.035) : heart;
    return { ink: s ? ink.add(s) : ink, back: whole.sub(windows(k, hole.sub(under(k, band.y1)), D), lower), heart };
  }
  return null;
}

/** Two lines on a whole heart, with a band under one that is wider than the heart is there, and the
 *  symbol in the point. */
function onHeart(k: Kit, v: Values, W: number, sunk: number, lines: NameLine[]): Crest | null {
  const below = v.symbol !== 'none' && v.symbol !== 'and';
  const draw = rowsOf(lines);
  const plain = draw(TRY).map((r) => r.simplify(0.05));
  const unit = k.heart(100, { tip: TIP });
  const lay = (share: number, D: number) => {
    const cap = share * D;
    const m = reach(cap);
    const rows = plain.map((r) => r.scale(cap / TRY));
    const [y0, y1] = [rows[1]!.box().y0, rows[0]!.box().y1];
    const up = Math.min(DIP * D - m, (below ? 0.1 : 0.03) * D + (y1 - y0) / 2) - y1;
    const heart = unit.scale(D / 100);
    const inner = heart.grow(-m);
    let pokes = false;
    const bands = rows.map((r) => {
      const at = r.move(0, up);
      if (inner.holds(at)) return null;
      // A short line that meets the edge low down gets smaller letters, not a band.
      pokes ||= r.box().w < 0.8 * D;
      const b = bandOn(at, m);
      const side = heart.and(k.rect(2 * D, b.y1 - b.y0, 0, 0, (b.y0 + b.y1) / 2)).box().x1 + OUT * D;
      return { ...b, x0: Math.min(b.x0, -side), x1: Math.max(b.x1, side) };
    });
    return { cap, up, heart, bands, pokes, foot: y0 + up, wide: Math.max(D, ...bands.map((b) => (b ? across(b) : 0))) };
  };
  for (let share = Math.min(0.25, ACROSS / lines[0]!.width, (ACROSS - 0.08) / lines[1]!.width); share * W >= LEAST; share *= 0.95) {
    let D = W;
    let set = lay(share, D);
    for (let i = 0; i < 4 && Math.abs(set.wide - W) > 0.2; i++) set = lay(share, (D *= W / set.wide));
    const { cap, up, heart, bands, pokes, foot } = set;
    if (cap < LEAST) return null;
    if (pokes || foot < -0.27 * D) continue;
    const names = k.union(...draw(cap)).move(0, up);
    const room = heart.grow(-Math.max(3, D * 0.045)).and(under(k, foot + cap / 2)).sub(under(k, heart.box().y0 + sunk + 2.5), names.grow(Math.max(2, D * 0.025)));
    const s = below ? inFoot(k, v, room, 0.19 * D, 0.12 * D) : null;
    if (below && !s) continue;
    const [top, low] = bands;
    const plate = top && low ? steps(k, top, low) : top || low ? bandShape(k, (top ?? low)!) : null;
    return { ink: s ? names.add(s) : names, back: plate ? heart.add(plate).roundIn(D * 0.035) : heart, heart };
  }
  return null;
}

/** The names by themselves, `W` wide: on one band, or on two under each other. `size` is how large the
 *  symbol is, in capitals. */
export function byThemselves(k: Kit, v: Values, W: number, size: number): Crest | null {
  const names = namesOf(v);
  const face = String(v.font);
  const mark = between(k, v, size);
  if (!names.length) {
    const s = mark!.scale(W / 20).centre();
    const plate = s.grow(EDGE).roundIn(W * 0.12).fillHoles();
    // What stands on two legs is closed between them: it has to stand on something.
    const { y0, h } = plate.box();
    return { ink: s, back: plate.add(k.hull(plate.and(under(k, y0 + h * 0.25)))) };
  }
  const both = new NameLine(k, [names[0], mark, names[1]], face);
  const two = names.length > 1 && (v.rows === 'two' || (v.rows !== 'one' && 1 / both.width < LOW));
  const draw = rowsOf(two ? twoLines(k, names, mark, face) : [both]);
  const plain = draw(TRY).map((r) => r.simplify(0.05));
  let cap = W * (two ? 0.27 : 0.34);
  for (let i = 0; i < 5; i++) cap *= Math.min(1, W / Math.max(...plain.map((r) => across(bandOn(r.scale(cap / TRY), reach(cap))))));
  if (cap < LEAST) return null;
  const rows = draw(cap);
  const [top, low] = rows.map((r) => bandOn(r, reach(cap)));
  return { ink: k.union(...rows), back: low ? steps(k, top!, low) : bandShape(k, top!) };
}
