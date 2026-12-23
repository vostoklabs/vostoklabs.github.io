// What the flat, written gifts share: the small capitals, the fine line, fitting words into a
// shape, and lists with one piece a line. One set of measures, so they read as one stationery.
import { STROKE, type Kit } from '../kit/kit';
import type { Pose } from '../gift';
import type { Pt, Section } from '../kit/section';
import { Written } from '../kit/written';
import { hasSymbol } from '@vostok/ui-kit/symbol-rules';
import type { Solid } from '../kit/solid';

/** The face of all small print: plain, narrow capitals. */
export const SMALL_FACE = 'bebas-neue';
/** The fine line round every piece, mm. */
export const LINE = 1;

/** One line of a list field, and where it stands in it, counted from 1. */
export interface Row {
  text: string;
  at: number;
}
/** The lines of a list field, empty ones left out. */
export const listOf = (v: unknown): Row[] =>
  String(v ?? '').split('\n').map((s, i) => ({ text: s.trim(), at: i + 1 })).filter((r) => r.text);
/** What to say of a list longer than one file takes; nothing when it is not. */
export const tooMany = (rows: Row[], what: string, most: number): string[] =>
  rows.length > most ? [`${rows.length} ${what}. One file takes ${most}.`] : [];

/** Raised print on a face at `z`, its top edge just broken. A long set goes without, which nobody
 *  sees on a small letter and which keeps forty pieces quick. */
export function print(k: Kit, s: Section, z: number, set = 1): Solid {
  return set > 6 ? k.prism(s, z, k.raise) : k.plate(s, z, k.raise, { top: { r: 0.2, kind: 'chamfer' } });
}

/** Strokes thickened until they print, like `Kit.printable`, and on to `thin` where a face can take
 *  it. On an outline with no more points than show.
 *  `by` is how much, once it is known for a face and a size. Symbols among the letters stay as they
 *  are, and do not count. */
function thickened(s: Section, thin: number, by?: number, eps = 0.02): { shape: Section; by: number } {
  if (s instanceof Written) {
    let much = by ?? 0;
    const shape = s.simplify(eps) as Written;
    return { shape: shape.bolder((letters) => { const t = thickened(letters, thin, by, eps); much = t.by; return t.shape; }), by: much };
  }
  const t = s.simplify(eps);
  if (by !== undefined) return { shape: t.grow(by).simplify(eps), by };
  const whole = t.area();
  const reaches = (g: Section, floor: number) => g.sub(g.grow(0.01 - floor / 2).grow(floor / 2 + 0.03)).area() <= 0.045 * whole;
  let d = 0;
  while (d < 0.35 && !reaches(t.grow(d), STROKE)) d += 0.05;
  // Past what prints, only for looks: no further than the letters stay open and apart.
  const rings = t.grow(d).rings().length;
  while (d < 0.45 && !reaches(t.grow(d), thin) && t.grow(d + 0.1).rings().length === rings) d += 0.05;
  return { shape: t.grow(d).simplify(eps), by: d };
}

/** Small print on one line, `cap` high, centred on the origin, letters set apart a little. Set
 *  closer first and then smaller, down to `min`, to stay within `w`. Null when it cannot. */
export function smallCaps(k: Kit, text: string, cap: number, w = Infinity, min = 5): Section | null {
  const t = text.trim().toUpperCase();
  if (!t) return k.none();
  for (const track of [0.07, 0.03, 0]) {
    const s = k.line(t, SMALL_FACE, 10, track);
    if (s.empty()) return s;
    const c = Math.min(cap, (w / s.box().w) * 10 * 0.995);
    if (c >= (track ? cap * 0.94 : min)) return thickened(s.scale(c / 10).move(0, -c / 2), 0).shape;
  }
  return null;
}

/** From one baseline to the next, mm, so that rows drawn each on y = 0 keep `air` mm between them: the
 *  dots of an Ë or the tail of a y reach further than its capitals. */
export function stepOf(rows: Section[], air: number): number {
  return Math.max(0, ...rows.slice(1).map((low, i) => {
    const near = rows[i]!.grow(air);
    let [no, yes] = [0, low.box().y1 - near.box().y0];
    while (yes - no > 0.03) {
      const mid = (no + yes) / 2;
      if (near.and(low.move(0, -mid)).empty()) yes = mid;
      else no = mid;
    }
    return yes;
  }));
}

/** Letters to cut out of a colour, shaved a little where the colour left between them would be too thin
 *  to print: in the eye of a 4, and round the dots of an ë. */
export function shaved(k: Kit, s: Section): Section {
  let t = s;
  for (let i = 0; i < 3; i++) {
    const dots = k.union(...t.islands().filter((x) => x.area() < 2.2));
    const whole = t.fillHoles();
    const thin = t.roundIn(0.3).sub(t).islands().filter((x) => x.area() > 0.1 && (whole.holds(x) || !x.grow(0.05).and(dots).empty()));
    if (!thin.length) break;
    t = t.sub(k.union(...thin).grow(0.08));
  }
  return t;
}

/** Half the width there is for a row centred on the room's axis, over a span of heights. */
export type Room = (y0: number, y1: number) => number;

/** A shape as a room for rows centred on `x`. */
export function roomOf(s: Section, x = 0): Room {
  const STEP = 0.25;
  const b = s.box();
  const rings = s.rings();
  const half: number[] = [];
  for (let y = b.y0; y <= b.y1 + STEP; y += STEP) {
    const cuts: number[] = [];
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[j]!;
      const [bx, by] = r[i]!;
      if (ay > y !== by > y) cuts.push(ax + ((bx - ax) * (y - ay)) / (by - ay));
    }
    const left = cuts.filter((c) => c < x);
    const right = cuts.filter((c) => c >= x);
    half.push(left.length % 2 ? Math.min(x - Math.max(...left), Math.min(...right) - x) : 0);
  }
  return (y0, y1) => {
    if (y0 < b.y0 || y1 > b.y1) return 0;
    let w = Infinity;
    for (let i = Math.floor((y0 - b.y0) / STEP); i <= Math.ceil((y1 - b.y0) / STEP); i++) w = Math.min(w, half[i] ?? 0);
    return w;
  };
}

export interface FitOptions {
  /** Middle of the capitals, and how far it may move up or down to make room. */
  y: number;
  slide?: number;
  /** Most rows. Default 1. */
  lines?: number;
  max: number;
  min?: number;
  /** Baseline to baseline, in capitals. */
  leading?: number;
  /** Rows stepped to the right one after the other, by this many capitals, as in old lettering. */
  stagger?: number;
  /** Thinnest stroke as a share of the capitals: more makes a light face carry further. */
  weight?: number;
  /** Rather one more row than a long one, as long as the letters stay about as large. */
  stacked?: boolean;
  /** How much larger than the smallest of a set a short text may be. Default 1: all one size. */
  loose?: number;
  /** With `loose`: a few letter sizes for the whole set, not one for every text. Calmer to look at,
   *  and quicker to draw. */
  stepped?: boolean;
  /** Share of the size the words get by themselves, what a gift's Text size gives. Over 1 each grows
   *  past `max` as far as its own room goes, so a set is then less alike. Default 1. */
  size?: number;
}
export interface Fitted {
  shape: Section;
  cap: number;
  rows: string[];
  /** From the first baseline to the last, mm. */
  down: number;
}

/** The ink of a row with capitals 10 high: its width, and how far it reaches from its baseline. */
interface Ink {
  w: number;
  y0: number;
  y1: number;
}

/** Writes words into rooms with plain sums instead of cutting shapes, so a list of forty is quick. */
export class Writer {
  private readonly rows = new Map<string, { s: Section; ink: Ink }>();
  private readonly weight = new Map<string, number>();
  private gap = 0;
  private readonly steps = new Map<string, number>();
  /** Which of a set did not fit last, counted from 1: the line to name when nothing helps. */
  tooLong = 0;
  /** `set`: how many pieces it writes for. A long set is drawn with fewer points. */
  constructor(private readonly k: Kit, readonly face: string, private readonly set = 1) {}

  /** One row on its baseline, capitals 10 high. */
  private row(t: string): { s: Section; ink: Ink } {
    let r = this.rows.get(t);
    if (!r) {
      const s = this.k.line(t, this.face, 10);
      const b = s.empty() ? { w: 0, y0: 0, y1: 0 } : s.box();
      this.rows.set(t, (r = { s, ink: { w: b.w, y0: b.y0, y1: b.y1 } }));
    }
    return r;
  }
  /** The ink of a row, near enough to choose by, from its words alone. */
  private near(t: string): Ink {
    const words = t.split(' ');
    if (words.length === 1) return this.row(t).ink;
    this.gap ||= this.row('n n').ink.w - 2 * this.row('n').ink.w;
    const inks = words.map((w) => this.row(w).ink);
    return { w: inks.reduce((a, i) => a + i.w, (words.length - 1) * this.gap), y0: Math.min(...inks.map((i) => i.y0)), y1: Math.max(...inks.map((i) => i.y1)) };
  }

  /** How far under the first baseline each row stands, in capitals: `leading` from one to the next, and
   *  more where a symbol in one would run into the other. `near`: enough to choose by, and quick. */
  private downs(rows: string[], o: FitOptions, near = false): number[] {
    const leading = o.leading ?? 1.5;
    let more = 0;
    return rows.map((r, i) => {
      if (i && hasSymbol(rows[i - 1]! + r)) more += Math.max(0, (near ? this.about(rows[i - 1]!, r) : this.apart(rows[i - 1]!, r, o.stagger ?? 0)) - leading);
      return i * leading + more;
    });
  }
  private apart(upper: string, lower: string, stagger: number): number {
    const key = `${upper}\n${lower}\n${stagger}`;
    if (!this.steps.has(key)) this.steps.set(key, this.k.apart(this.row(upper).s, this.row(lower).s.move(stagger * 10), 10) / 10);
    return this.steps.get(key)!;
  }
  private about(upper: string, lower: string): number {
    return (this.near(lower).y1 - this.near(upper).y0) / 10 + this.k.airIn(upper + lower);
  }

  private place(inks: Ink[], downs: number[], room: Room, o: FitOptions, cap: number): number | null {
    const top = (downs.at(-1)! * cap - cap) / 2;
    const slide = o.slide ?? 0;
    for (let i = 0; i <= (slide ? 16 : 0); i++) {
      const y = o.y + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (slide / 8);
      if (inks.every((b, n) => {
        const at = y + top - downs[n]! * cap;
        return room(at + (b.y0 * cap) / 10, at + (b.y1 * cap) / 10) >= (b.w * cap) / 20 + Math.abs(shift(o, n, inks.length)) * cap;
      })) return y;
    }
    return null;
  }

  private largest(inks: Ink[], downs: number[], room: Room, o: FitOptions): number {
    let lo = o.min ?? 5;
    if (this.place(inks, downs, room, o, lo) === null) return 0;
    let hi = o.max;
    if (hi <= lo || this.place(inks, downs, room, o, hi) !== null) return Math.max(lo, hi);
    while (hi - lo > 0.02) {
      const mid = (lo + hi) / 2;
      if (this.place(inks, downs, room, o, mid) !== null) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** The rows and the largest capitals for these words. Cap 0 when they do not fit. */
  measure(text: string, room: Room, o: FitOptions): { rows: string[]; cap: number } {
    const words = text.trim().split(/\s+/);
    const ways = splits(words, o.lines ?? 1);
    let best = { rows: ways[0]!, cap: 0, score: 0 };
    for (const rows of ways) {
      const inks = rows.map((r) => this.near(r));
      const cap = this.largest(inks, this.downs(rows, o, true), room, o);
      const widths = inks.map((i) => i.w);
      // Large letters first, then rows of about one length; a lone "A" on a row is neither. One
      // more row has to be worth it, unless the gift is made for stacked words.
      const even = Math.min(...widths) / Math.max(...widths);
      const score = cap * (0.75 + 0.25 * even) * (o.stacked ? 1.1 : 0.96) ** (rows.length - 1) * (rows.length > 1 && rows.some((r) => r.length < 2) ? 0.7 : 1);
      if (score > best.score * 1.002) best = { rows, cap, score };
    }
    if (best.cap) best.cap = this.largest(best.rows.map((r) => this.row(r).ink), this.downs(best.rows, o), room, o);
    return { rows: best.rows, cap: best.cap };
  }

  /** Rows drawn at a size, in place, thick enough to print. */
  draw(rows: string[], room: Room, o: FitOptions, cap: number): Section {
    const inks = rows.map((r) => this.row(r).ink);
    const downs = this.downs(rows, o);
    const y = this.place(inks, downs, room, o, cap) ?? this.place(inks, downs, room, o, cap * 0.99) ?? o.y;
    const top = (downs.at(-1)! * cap - cap) / 2;
    const key = cap.toFixed(3);
    const made = thickened(this.k.union(...rows.map((r, i) => this.row(r).s.scale(cap / 10).move(shift(o, i, rows.length) * cap, y + top - downs[i]! * cap))), cap * (o.weight ?? 0.14), this.weight.get(key), this.set > 6 ? 0.04 : 0.02);
    // One letter or a heart alone says nothing about the face.
    if (/\p{L}.*\p{L}.*\p{L}/su.test(rows.join('\n'))) this.weight.set(key, made.by);
    return made.shape;
  }

  /** The same, with what the rest of a gift is laid out by. */
  written(rows: string[], room: Room, o: FitOptions, cap: number): Fitted {
    return { rows, cap, shape: this.draw(rows, room, o, cap), down: this.downs(rows, o).at(-1)! * cap };
  }

  fit(text: string, room: Room, o: FitOptions): Fitted | null {
    return this.fitAll([text], room, o)?.[0] ?? null;
  }

  /** A set in one room each, all at the size of the longest. Null when one does not fit. */
  fitAll(texts: string[], room: Room, o: FitOptions): Fitted[] | null {
    const size = o.size ?? 1;
    const made = texts.map((t) => this.measure(t, room, size > 1 ? { ...o, max: o.max * size } : o));
    this.tooLong = made.findIndex((m) => !m.cap) + 1;
    if (this.tooLong) return null;
    const small = Math.min(...made.map((m) => m.cap));
    const least = Math.min(o.max, small) * (o.loose ?? 1);
    const most = Math.log((least * Math.max(1, size)) / small);
    const step = most / Math.ceil(most / STEP);
    const stepped = (cap: number) => (o.stepped && cap > small * 1.001 ? small * Math.exp(step * Math.floor(Math.log(cap / small) / step + 1e-6)) : cap);
    return made.map((m, i) => {
      const cap = size > 1 ? stepped(Math.min(m.cap, least * size)) : Math.max(o.min ?? 5, stepped(Math.min(m.cap, least)) * size);
      // At the shared size a short one may not need its second row, if it leaves some air beside it.
      const airy = m.cap > cap * 1.08 && !o.stacked ? this.measure(texts[i]!, room, { ...o, max: cap * 1.08 }) : null;
      const rows = airy && airy.cap >= cap * 1.07 ? airy.rows : m.rows;
      return this.written(rows, room, o, cap);
    });
  }
}

/** From one letter size of a set to the next, at most: a tenth. */
const STEP = Math.log(1.1);
const shift = (o: FitOptions, i: number, n: number): number => (o.stagger ?? 0) * (i - (n - 1) / 2);

/** Every way to break words over up to `most` rows. */
function splits(words: string[], most: number): string[][] {
  const out: string[][] = [];
  const walk = (from: number, rows: string[]) => {
    if (from === words.length) { out.push(rows); return; }
    if (rows.length === most) return;
    for (let i = from + 1; i <= words.length; i++) {
      if (rows.length === most - 1 && i < words.length) continue;
      walk(i, [...rows, words.slice(from, i).join(' ')]);
    }
  };
  walk(0, []);
  return out.sort((a, b) => a.length - b.length);
}

/** A thin rule with round ends. */
export function rule(k: Kit, w: number, x = 0, y = 0, thick = LINE): Section {
  return k.rect(w, thick, thick / 2, x, y);
}

/** The slots of a tear line at `x` down a ticket `h` high: right through, as paper is perforated.
 *  `bridge` is what is left between two of them: 1 snaps in the hands. */
export function tearLine(k: Kit, x: number, h: number, ends = 3.5, bridge = 1.4): Section {
  const n = Math.round((h - 2 * ends) / 3.4);
  const pitch = (h - 2 * ends) / n;
  return k.union(...Array.from({ length: n }, (_, i) => k.rect(1.1, pitch - bridge, 0.55, x, (i - (n - 1) / 2) * pitch)));
}

/** Small turns, never the same twice running, so a set looks laid down by hand. */
const TURNS = [-4, 3, -2.5, 4.5, -3.5, 2];

/** Every place moved away from the middle of the set, and every piece turned a little. */
function spread(at: Pt[], by: number, lean: number): Pose[] {
  return at.map(([x, y], i) => ({ about: [x, y, 0], turn: [0, 0, TURNS[i % 6]! * lean], move: [x * (by - 1), y * (by - 1), 0] }));
}

/**
 * How a small set of tickets or cards lies in its picture: in columns, like shingles, each lower
 * edge resting on the piece below it. A larger set lies side by side. `at` is where each one
 * prints, `t` how thick it is, `lap` how far one covers the next, `step` how far each one is set
 * to the side.
 */
export function laidOut(at: Pt[], w: number, h: number, t: number, o: { lap?: number; cols?: number; step?: number } = {}): Pose[] {
  const n = at.length;
  const { lap = 0, cols = 1 } = o;
  const step = cols > 1 ? w * 0.03 : (o.step ?? w * 0.06);
  const rows = Math.ceil(n / cols);
  if (rows > 3) return spread(at, 1.08, 0.8);
  const rise = Math.asin(Math.min(0.5, (t + 0.9) / (h - lap)));
  return at.map(([x, y], i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const a = i + cols < n ? rise : 0;
    return {
      about: [x, y, 0],
      turn: [(-a * 180) / Math.PI, 0, TURNS[i]!],
      move: [(c - (cols - 1) / 2) * w * 1.12 + (r - (rows - 1) / 2) * step - x, ((rows - 1) / 2 - r) * (h - lap) - (c % 2) * h * 0.18 - y, (h / 2) * Math.sin(a)],
    };
  });
}

/** Hearts lying close, each row set into the gaps of the one before, every one a little turned.
 *  `air` keeps them further apart, for the key rings. */
export function nested(at: Pt[], w: number, h: number, lean = 1.5, air = 0): Pose[] {
  const cols = Math.max(2, Math.round(Math.sqrt(at.length * 1.05)));
  const spots = at.map((_, i): Pt => {
    const row = Math.floor(i / cols);
    return [((i % cols) + (row % 2) / 2) * (w * 1.07 + air * 0.6), -row * (h * 0.92 + air)];
  });
  const mid = (n: 0 | 1) => (Math.min(...spots.map((p) => p[n])) + Math.max(...spots.map((p) => p[n]))) / 2;
  return at.map(([x, y], i) => ({ about: [x, y, 0], turn: [0, 0, TURNS[i % 6]! * lean], move: [spots[i]![0] - mid(0) - x, spots[i]![1] - mid(1) - y, 0] }));
}
