// The drawing table every gift is made on. One Kit per build: it holds manifold, the build's
// scope and the loaded fonts, and draws shapes, words and solids in millimetres.
import { csOf, revolve } from '@vostok/manifold';
import { getHorizontalContours, measureLine } from '@vostok/fonts/textLayout';
import { isSymbolChar } from '@vostok/ui-kit/symbol-rules';
import type { ClickerParts } from '@vostok/clicker/load';
import type { KeycapSet } from '@vostok/clicker/types';
import { prism, puffy, softPlate, type Edges, type PuffOptions } from './soft';
import { ringOn, type Ring as KeyRing, type RingOptions, type Ringed } from './ring';
import { Section, type Keep, type Pt, type Ring } from './section';
import { Solid, type V3 } from './solid';
import { houseSymbol } from './symbols';
import { Written, flat, type Beside } from './written';
import type { Values } from '../gift';
import type { TextSymbol, TextSymbols } from '../text-symbols';

export type Face = Parameters<typeof getHorizontalContours>[0];

/** The nozzle every gift is drawn for, and what follows from it, mm. */
export const NOZZLE = 0.4;
export const LAYER = 0.2;
/** Thinnest raised stroke we let through. */
export const STROKE = 0.9;
/** Letters under this height stand a little apart, by this share of their size: closer than a line of
 *  plastic, one runs into the next and a word prints as a bar. */
export const SMALL = 5.5;
export const AIR = 0.05;
/** Fonts whose letters join: spacing them out would break them apart. */
export const JOINED = [
  'pacifico', 'dancing-script', 'courgette', 'lobster', 'lobster-two', 'satisfy', 'cookie', 'kaushan-script', 'yellowtail', 'great-vibes', 'parisienne', 'allura', 'alex-brush',
  'damion', 'grand-hotel', 'italianno', 'marck-script', 'niconne', 'norican', 'petit-formal-script', 'pinyon-script', 'rochester', 'sacramento', 'tangerine', 'bad-script',
];
/** Foot chamfer that keeps the first layer from bulging past the edge. */
export const FOOT = 0.3;

/** What a clicker is built from; of the keycaps only those asked for are there. */
export type ClickerKit = ClickerParts & { caps: KeycapSet };

export interface TextOptions {
  /** Letter size, mm (em). Default 10. */
  em?: number;
  /** Largest width and height, mm: the words shrink to fit, never grow. */
  w?: number;
  h?: number;
  /** Space added between letters, share of the letter size. */
  track?: number;
  /** Thickened by this much all round, mm. */
  bold?: number;
  /** Strokes thinner than this are thickened until they print. Default STROKE; 0 to leave them. */
  stroke?: number;
}

export interface WordsOptions {
  /** Middle of the words across. Default 0. */
  x?: number;
  /** Lowest and highest place for their middle. */
  y0: number;
  y1: number;
  /** Most lines. Default 1. */
  lines?: number;
  /** Largest and smallest capital, mm. Default 40 and 5. */
  max?: number;
  min?: number;
  /** Baseline to baseline, in capitals. Default 1.5. */
  leading?: number;
  stroke?: number;
  /** Turned clockwise, degrees: made as large as the room holds them that way, wherever in it that
   *  is. What a gift's Turn slider gives (`k.how(v)`). */
  turn?: number;
  /** Share of the size they get by themselves, as large as `max` or the room allows. Over 1 they
   *  grow past `max` while there is room, and never past the room; never under `min`. Default 1. */
  size?: number;
}
export interface FittedWords {
  shape: Section;
  /** Height of a capital, mm. */
  cap: number;
  rows: string[];
}

/** What a customer may type as a picture, and the symbol it prints as. */
export const SYMBOL_IN_TEXT: Record<string, string> = Object.fromEntries([
  ...'♡♥❤💕💖💗💓💞💘💝💟🧡💛💚💙💜🤎🖤🤍🩷🩵🩶'.match(/./gu)!.map((c) => [c, 'heart']),
  ...'⭐🌟★'.match(/./gu)!.map((c) => [c, 'star']),
  ['🐾', 'paw'],
  ...'🌸🌼🌺🌻💐'.match(/./gu)!.map((c) => [c, 'flower']),
  ['∞', 'infinity'],
  ['♾', 'infinity'],
]);

/** A picked symbol among letters, in capitals: a little over one high, as round letters are; the least
 *  air round it, which the last stroke of a handwritten word would else run through; and the thinnest
 *  line in it, about a letter's. */
const SYMBOL = { high: 1.05, air: 0.15, line: 0.12 };
/** And in mm, whatever size the letters are: a cat, a rose or a teddy bear smaller than this, or with
 *  its lines any closer, prints as a blob. */
const SYMBOL_LEAST = { high: 6, air: 1.2, line: 0.7 };

/** The measures of a symbol `size` % large, in capitals, where a capital is `cap` mm high. */
function measuresOf(size: number, cap: number): typeof SYMBOL {
  const least = SYMBOL_LEAST.high / cap;
  // Beside small letters the sizes lie closer together, so that each is still another one.
  const at = (n: number, over: number) => Math.max((SYMBOL.high * n) / 100, least * over);
  const [low, whole, top] = [at(70, 1), at(100, 1.1), at(150, 1.2)];
  const high = size < 100 ? low + ((whole - low) * (size - 70)) / 30 : whole + ((top - whole) * (size - 100)) / 50;
  return { high, air: Math.max(SYMBOL.air, SYMBOL_LEAST.air / cap), line: Math.max(SYMBOL.line * Math.min(1, high), SYMBOL_LEAST.line / cap) };
}

/** The ways to break words over up to `most` lines: for each number of lines, the evenest. Lines
 *  the customer broke by hand stay broken there. */
function breaks(text: string, most: number): string[][] {
  const typed = text.split(/\n/).map((r) => r.trim()).filter(Boolean);
  if (typed.length > 1) return [typed];
  const words = (typed[0] ?? '').split(/\s+/).filter(Boolean);
  const out: string[][] = [];
  for (let n = 1; n <= Math.min(most, words.length); n++) {
    let best: string[] = [];
    let cost = Infinity;
    const walk = (from: number, left: number, rows: string[]) => {
      if (left === 1) {
        const all = [...rows, words.slice(from).join(' ')];
        const long = all.map((r) => [...r].length);
        const c = Math.max(...long) * 100 - Math.min(...long);
        if (c < cost) { cost = c; best = all; }
        return;
      }
      for (let i = from + 1; i <= words.length - left + 1; i++) walk(i, left - 1, [...rows, words.slice(from, i).join(' ')]);
    };
    walk(0, n, []);
    out.push(best);
  }
  return out;
}

export interface HeartOptions {
  /** Height over width. Default 0.92. */
  tall?: number;
  /** Rounding of the point, share of the width. Default 0.055. */
  tip?: number;
}

export class Kit {
  /** Both colours are the same one: raised words then stand higher, so they still read. */
  oneColour = false;
  /** The symbols put in among the words, by their character. */
  picked: TextSymbols = new Map();
  /** How high the capitals beside each of them are on the finished gift, mm, where that is known: words
   *  are drawn before anyone knows how large they will be. */
  beside: Beside = new Map();
  /** How high they came out this time. */
  readonly found = new Map<string, number>();
  private readonly drawn = new Map<string, Section | null>();

  constructor(
    readonly wasm: any,
    readonly keep: Keep,
    private readonly faces: (id: string) => Face,
    private readonly library: (id: string) => Ring[] | null = () => null,
  ) {}

  /** The switch's pocket, the post, the switch and the keycaps. Whoever loads manifold puts them on
   *  it, for a gift that says `parts: 'clicker'`. */
  get clicker(): ClickerKit {
    return this.wasm.clicker;
  }

  /** How high words stand off a face, mm: whole layers, higher when there is only one colour. */
  get raise(): number {
    return this.oneColour ? 1.2 : 0.8;
  }

  // ---- flat shapes -------------------------------------------------------------------------
  sec(cs: any): Section {
    return new Section(this.wasm, this.keep, this.keep(cs));
  }
  shape(rings: Ring[] | Ring, rule: 'Positive' | 'NonZero' | 'EvenOdd' = 'NonZero'): Section {
    return this.sec(csOf(this.wasm, rings as Ring[], rule));
  }
  none(): Section {
    return this.shape([]);
  }
  union(...s: Section[]): Section {
    const words = s.find((x) => x instanceof Written);
    if (words) return words.add(...s.filter((x) => x !== words));
    return s.length ? this.sec(this.wasm.CrossSection.union(s.map((x) => x.cs))) : this.none();
  }
  circle(r: number, x = 0, y = 0, n = Math.max(24, Math.min(128, Math.round(r * 14)))): Section {
    return this.shape([Array.from({ length: n }, (_, i): Pt => [x + r * Math.cos((2 * Math.PI * i) / n), y + r * Math.sin((2 * Math.PI * i) / n)])]);
  }
  /** A rectangle centred on (x, y) with corners of radius `r`. */
  rect(w: number, h: number, r = 0, x = 0, y = 0): Section {
    const q = Math.min(r, w / 2 - 0.001, h / 2 - 0.001);
    const ring: Ring = [];
    for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]] as const) {
      const n = q > 0.02 ? Math.max(4, Math.ceil(q * 4)) : 0;
      for (let i = 0; i <= n; i++) {
        const a = ((a0 + (n ? (90 * i) / n : 0)) * Math.PI) / 180;
        ring.push(n ? [x + sx * (w / 2 - q) + q * Math.cos(a), y + sy * (h / 2 - q) + q * Math.sin(a)] : [x + (sx * w) / 2, y + (sy * h) / 2]);
      }
    }
    return this.shape([ring]);
  }
  /** A smooth closed outline through cubic Bezier pieces: [start, [c1, c2, end], ...]. */
  curve(start: Pt, pieces: [Pt, Pt, Pt][], n = 26): Section {
    const ring: Ring = [start];
    let p = start;
    for (const [a, b, c] of pieces) {
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const q = 1 - t;
        ring.push([q ** 3 * p[0] + 3 * q * q * t * a[0] + 3 * q * t * t * b[0] + t ** 3 * c[0], q ** 3 * p[1] + 3 * q * q * t * a[1] + 3 * q * t * t * b[1] + t ** 3 * c[1]]);
      }
      p = c;
    }
    return this.shape([ring]);
  }

  /** The house heart, `w` wide, centred on its bounds: full lobes, a soft point, no straight side. */
  heart(w: number, o: HeartOptions = {}): Section {
    const h = o.tall ?? 0.92;
    const dip = 0.775;
    const right: [Pt, Pt, Pt][] = [
      [[0.03, 0.905], [0.125, 1], [0.252, 1]],
      [[0.402, 1], [0.5, 0.888], [0.5, 0.7]],
      [[0.5, 0.46], [0.225, 0.155], [0, 0]],
    ];
    const left: [Pt, Pt, Pt][] = [
      [[-0.225, 0.155], [-0.5, 0.46], [-0.5, 0.7]],
      [[-0.5, 0.888], [-0.402, 1], [-0.252, 1]],
      [[-0.125, 1], [-0.03, 0.905], [0, dip]],
    ];
    return this.curve([0, dip], [...right, ...left])
      .scale(w, w * h)
      .roundOut((o.tip ?? 0.055) * w)
      .roundIn(w * 0.02)
      .centre()
      .simplify(0.006);
  }
  /** Where the dip between the lobes is, above the middle of a `heart(w)`, mm. */
  dip(w: number, o: HeartOptions = {}): number {
    const b = this.heart(w, o);
    const cut = b.and(this.rect(0.02, w * 4));
    return cut.box().y1;
  }

  /** A symbol by its id: a house one, or one from the library. Centred, larger side `size`.
   *  Null for 'none' and for one that is not there. */
  symbol(id: string, size: number): Section | null {
    if (!id || id === 'none') return null;
    const own = houseSymbol(this, id, size);
    if (own) return own;
    const rings = this.library(id);
    if (!rings?.length) return null;
    return this.printable(this.shape(rings, 'EvenOdd').fit(size, size), 0.8);
  }

  /** The symbol picked, as large and turned as the customer set it: `size` is what 100 % is. */
  mark(v: Values, size: number): Section | null {
    const s = this.symbol(String(v.symbol), (size * (Number(v.symbolSize) || 100)) / 100);
    const turn = Number(v.symbolTurn) || 0;
    return s && turn ? s.turn(-turn) : s;
  }

  // ---- words -------------------------------------------------------------------------------
  /** How the customer set the words: what `words` takes as `turn` and `size`. */
  how(v: Values): { turn: number; size: number } {
    return { turn: Number(v.textTurn) || 0, size: (Number(v.textSize) || 100) / 100 };
  }
  /** Whether the words draw anything. */
  has(text: unknown): boolean {
    return String(text ?? '').trim().length > 0;
  }
  /** The height of a capital, as a share of the letter size, in a face. */
  capOf(face: string): number {
    const b = getHorizontalContours(this.faces(face), null, 'H', '', 100, 0, 0, 'left', 0, 0, { segments: 4 }).box;
    return Math.max(0.4, Math.min(1, (b.maxY - b.minY) / 100));
  }
  private measures(c: string, cap = this.beside.get(c) ?? Infinity): typeof SYMBOL {
    return measuresOf(this.picked.get(c)?.size ?? 100, cap);
  }
  /** The air the symbols in a text keep round them, in capitals. 0 without one. */
  airIn(text: string): number {
    return Math.max(0, ...[...text].filter(isSymbolChar).map((c) => this.measures(c).air));
  }
  /** Capitals found this time that a symbol beside them was drawn too small for, by the symbol. */
  tooSmall(): Beside {
    return new Map([...this.found].filter(([c, cap]) => {
      const [is, needs] = [this.measures(c), this.measures(c, cap)];
      return needs.high > is.high * 1.02 || needs.line > is.line * 1.05 || needs.air > is.air * 1.1;
    }));
  }
  /** A symbol picked for the words, for capitals `cap` high, centred. */
  private inWords(c: string, cap: number): Section | null {
    const key = `${c}${cap}`;
    if (!this.drawn.has(key)) this.drawn.set(key, this.drawPicked(this.picked.get(c), this.measures(c), Math.min(10, this.beside.get(c) ?? 10))?.scale(cap) ?? null);
    return this.drawn.get(key)!;
  }
  /** For capitals 1 high, drawn for capitals `at` mm high: `printable` thickens by so many tenths. */
  private drawPicked(t: TextSymbol | undefined, { high, line }: typeof SYMBOL, at: number): Section | null {
    const rings = t && this.library(t.id);
    if (!t || !rings?.length) return null;
    const lies = this.shape(rings, 'EvenOdd').fit(high * at * 1.6, high * at);
    // A long one stood upright gets no higher than the row has room for.
    const over = lies.turn(-t.turn).box().h / (high * at * 1.04);
    const s = over > 1 ? lies.scale(1 / over) : lies;
    const { w, h } = s.box();
    const thick = this.printable(s, line * at).fit(w, h);
    return thick.turn(-t.turn).centre().scale(1 / at);
  }
  /** How far two lines have to be apart, baseline to baseline, to keep a symbol in one of them off the
   *  other. 0 when neither has one. */
  apart(upper: Section, lower: Section, cap: number): number {
    const air = (s: Section) => Math.max(0, ...[...(s instanceof Written ? s.beside.keys() : [])].map((c) => this.measures(c).air)) * cap;
    const over = (s: Section, i: Section, by: number) => {
      const b = i.box();
      const near = flat(s).and(this.rect(b.w + 2 * by, 99 * cap, 0, b.cx, 0));
      return near.empty() ? null : near.box();
    };
    const gaps = (s: Section, by: number, gap: (i: Section) => number) => (s instanceof Written ? s.symbols.islands().map(gap) : []).map((n) => n + by);
    return Math.max(
      0,
      ...gaps(lower, air(lower), (i) => i.box().y1 - (over(upper, i, air(lower))?.y0 ?? Infinity)),
      ...gaps(upper, air(upper), (i) => (over(lower, i, air(upper))?.y1 ?? -Infinity) - i.box().y0),
    );
  }
  private readonly note = (beside: Beside): void => {
    for (const [c, cap] of beside) this.found.set(c, Math.min(cap, this.found.get(c) ?? Infinity));
  };
  /** One line of words on its baseline (y = 0), centred across, capitals `cap` mm high. A heart
   *  typed in it is the house heart, a symbol picked for it stands in it like a letter. Empty for no
   *  words. */
  line(text: string, face: string, cap: number, track = 0): Section {
    const parts = text.trim().replace(/[\ufe0e\ufe0f\u200d]/g, '').split(/(\p{Extended_Pictographic}|[\u2661\u2665\u2605\u221e\u{f0000}-\u{10fffd}])/u).filter((p) => p.length);
    const font = this.faces(face);
    const back = this.faces('icon-fallback');
    const em = cap / this.capOf(face);
    let x = 0;
    // Where the ink ends, and what may not start before it: the letters after a symbol.
    let [ink, from] = [-Infinity, -Infinity];
    const out: Section[] = [];
    const symbols: Section[] = [];
    const beside = new Map<string, number>();
    for (const p of parts) {
      if (isSymbolChar(p)) {
        const s = this.inWords(p, cap);
        if (s) {
          const { w } = s.box();
          const air = this.measures(p).air * cap;
          x = Math.max(x, ink + air);
          symbols.push(s.move(x + w / 2, cap / 2));
          beside.set(p, cap);
          x += w + track * em;
          [ink, from] = [x, x + air];
        }
        continue;
      }
      const mark = SYMBOL_IN_TEXT[p] ?? null;
      if (mark) {
        const s = this.symbol(mark, cap * 1.05);
        if (s) {
          out.push(s.move(x + cap * 0.62, cap / 2));
          x += cap * 1.24;
          [ink, from] = [x, -Infinity];
        }
        continue;
      }
      if (/\p{Extended_Pictographic}/u.test(p)) continue;
      const made = getHorizontalContours(font, back, p, '', 100, 0, 0, 'left', 0, track, { segments: 9, baseline: true });
      // The layout pushes a first letter that reaches left of the start to 0; near enough here.
      if (made.contours.length) {
        const s = this.shape(made.contours as Ring[]).scale(em / 100);
        const { x0, x1 } = s.box();
        x = Math.max(x, from - x0);
        ink = x + x1;
        out.push(s.move(x));
      }
      from = -Infinity;
      x += (measureLine(font, back, p, 100, track) * em) / 100;
    }
    const letters = this.union(...out);
    const s = symbols.length ? new Written(letters, this.union(...symbols), beside, this.note) : letters;
    if (s.empty()) return s;
    const b = s.box();
    return s.move(-b.cx, 0);
  }
  /** Words as one flat shape centred on their ink. Empty for no words. */
  text(text: string, face: string, o: TextOptions = {}): Section {
    let s = this.line(text, face, (o.em ?? 10) * this.capOf(face), o.track ?? 0);
    if (s.empty()) return s;
    s = s.centre();
    if (o.w || o.h) {
      const b = s.box();
      const k = Math.min(1, (o.w ?? Infinity) / b.w, (o.h ?? Infinity) / b.h);
      if (k < 1) s = s.scale(k);
    }
    if (o.bold) s = s.grow(o.bold);
    const floor = o.stroke ?? STROKE;
    return floor > 0 ? this.printable(s, floor) : s;
  }
  /**
   * Words made as large as a room lets them be, broken over up to `lines` lines where that makes
   * them larger. `room` is where ink may go, in place; the words are centred on `x`, and sit
   * between `y0` and `y1`. Null when they cannot be drawn with capitals `min` mm high: the gift then
   * grows, or says so. The result is already thick enough to print.
   */
  words(text: string, face: string, room: Section, o: WordsOptions): FittedWords | null {
    const close = this.fitted(text, face, room, o, 0);
    return !close || close.cap >= SMALL || JOINED.includes(face) ? close : this.fitted(text, face, room, o, AIR);
  }
  private fitted(text: string, face: string, room: Section, o: WordsOptions, air: number): FittedWords | null {
    const min = (o.min ?? 5) / 10;
    const [cx, cy] = [o.x ?? 0, (o.y0 + o.y1) / 2];
    const [turn, max, size] = [o.turn ?? 0, o.max ?? 40, o.size ?? 1];
    // Turned words lie level in a room turned the other way. There the best place for them is not
    // under the middle any more, so it is looked for all over the room.
    const space = turn ? room.move(-cx, -cy).turn(turn) : room.move(-cx);
    const b = space.box();
    const across = turn ? [0, 1, -1, 2, -2, 3, -3].map((i) => b.cx + (i * b.w) / 12) : [0];
    const [y0, y1] = turn ? [b.cy - b.h / 4, b.cy + b.h / 4] : [o.y0, o.y1];
    let best: (FittedWords & { x: number; y: number }) | null = null;
    for (const rows of breaks(text, o.lines ?? 1)) {
      const set = this.stack(rows, face, 10, o.leading ?? 1.5, air);
      if (set.empty()) return null;
      for (const x of across) {
        const spot = this.fitIn(set, space.move(-x), y0, y1, (max * Math.max(1, size)) / 10, best ? Math.max(min, best.cap / 10) : min);
        if (spot && (!best || spot.k * 10 > best.cap * 1.04)) best = { shape: set, cap: spot.k * 10, rows, x, y: spot.y };
      }
    }
    if (!best) return null;
    const cap = Math.max(min * 10, Math.min(best.cap, Math.min(best.cap, max) * size));
    const set = best.shape.scale(cap / 10).move(best.x, best.y);
    return { shape: this.printable(turn ? set.turn(-turn).move(cx, cy) : set.move(cx), o.stroke ?? STROKE), cap, rows: best.rows };
  }
  /** Lines under each other, centred, capitals `cap` high, `leading` capitals from one baseline to
   *  the next; the block is centred on the capitals, not on a stray descender. */
  stack(rows: string[], face: string, cap: number, leading = 1.5, track = 0): Section {
    const made = rows.map((r) => this.line(r, face, cap, track));
    let down = 0;
    const at = made.map((s, i) => (down += i ? Math.max(cap * leading, this.apart(made[i - 1]!, s, cap)) : 0));
    const top = (down - cap) / 2;
    return this.union(...made.map((s, i) => s.move(0, top - at[i]!)));
  }
  /** Thin strokes thickened, a little at a time, until next to nothing is under `floor` wide. */
  printable(s: Section, floor = STROKE): Section {
    if (s instanceof Written) return s.bolder((letters) => this.printable(letters, floor));
    let t = s;
    for (let i = 0; i < 7; i++) {
      const thin = t.sub(t.grow(-floor / 2 + 0.01).grow(floor / 2 + 0.03)).area();
      if (thin <= 0.035 * t.area()) break;
      t = t.grow(0.05);
    }
    return t;
  }
  /** Where `s` fits largest in `room`: its scale and its height, or null when not even at `min`. */
  fitIn(s: Section, room: Section, y0: number, y1: number, max: number, min: number): { k: number; y: number } | null {
    // The hulls of the letters stand in for them: a few points instead of hundreds.
    const simple = this.union(...s.islands().map((i) => this.hull(i))).simplify(0.05);
    let best: { k: number; y: number } | null = null;
    // From the middle outwards: words that fit anywhere stay there.
    for (const i of [5, 4, 6, 3, 7, 2, 8, 1, 9, 0, 10]) {
      const y = y0 + ((y1 - y0) * i) / 10;
      let lo: number = best ? best.k * 1.002 : min;
      if (lo > max || !room.holds(simple.scale(lo).move(0, y))) continue;
      let hi = max;
      if (room.holds(simple.scale(hi).move(0, y))) lo = hi;
      for (let n = 0; n < 8 && hi - lo > 0.004 * hi; n++) {
        const mid = (lo + hi) / 2;
        if (room.holds(simple.scale(mid).move(0, y))) lo = mid;
        else hi = mid;
      }
      best = { k: lo, y };
      if (lo >= max) break;
    }
    return best;
  }
  /** Two names or more, each fitted in its own room, all at one letter size, so a pair reads as a
   *  pair. An empty text gives null in its place; the whole is null when they do not fit. */
  pair(rows: { text: string; face: string; room: Section; o: WordsOptions }[]): (FittedWords | null)[] | null {
    const made = rows.map((r) => (this.has(r.text) ? this.words(r.text, r.face, r.room, r.o) : null));
    if (rows.some((r, i) => this.has(r.text) && !made[i])) return null;
    const cap = Math.min(...made.filter(Boolean).map((m) => m!.cap));
    return made.map((m, i) => {
      if (!m || m.cap < cap * 1.01) return m;
      const { text, face, room, o } = rows[i]!;
      const mid = (o.y0 + o.y1) / 2;
      return this.words(text, face, room, { ...o, y0: mid, y1: mid, max: cap }) ?? this.words(text, face, room, { ...o, max: cap }) ?? m;
    });
  }
  /** The first size from `from` up to `to` at which `make` gives something: how a gift grows for
   *  long words. */
  grow<T>(from: number, to: number, make: (size: number) => T | null): { size: number; made: T } | null {
    for (let s = from; ; s = Math.min(to, s + Math.max(1, (to - from) / 8))) {
      const made = make(s);
      if (made) return { size: s, made };
      if (s >= to) return null;
    }
  }
  /** The plate behind words: their outline `d` out, gaps closed so it reads as one smooth shape. */
  backer(s: Section, d: number, smooth = 1.6): Section {
    return s.grow(d).roundIn(smooth).fillHoles().roundOut(Math.min(1, d * 0.6));
  }

  /** A line `width` wide that follows the edge, `inset` in from it. */
  frame(s: Section, inset: number, width = 1.1): Section {
    return s.grow(-inset).sub(s.grow(-inset - width));
  }
  /** Places for `n` pieces of one size on the plate, `gap` apart, as near a square as it comes. */
  grid(n: number, w: number, h: number, gap = 5): Pt[] {
    const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt((n * (h + gap)) / (w + gap)))));
    const rows = Math.ceil(n / cols);
    return Array.from({ length: n }, (_, i) => [((i % cols) - (cols - 1) / 2) * (w + gap), ((rows - 1) / 2 - Math.floor(i / cols)) * (h + gap)]);
  }

  // ---- the keyring -------------------------------------------------------------------------
  /** The outline with the tab the customer asked for, or the place of the hole in it (`ringOn`). */
  ring(s: Section, v: Values, o?: RingOptions): Ringed {
    return ringOn(this, s, v, o);
  }
  /** A flat shape with the key ring's hole cut. */
  pierce(s: Section, ring: KeyRing | null): Section {
    return ring ? s.sub(this.circle(ring.r, ...ring.at)) : s;
  }
  /** Where words and pictures may not go, round the hole: `air` mm of it kept clear. */
  clear(s: Section, ring: KeyRing | null, air = 1.6): Section {
    return ring ? s.sub(this.circle(ring.r + air, ...ring.at)) : s;
  }
  /**
   * A keyring eye grown onto a shape at (x, y): a round tab with its hole, its joints flared so it
   * looks part of the outline. Only the flare the tab makes is added; the design's own corners stay.
   */
  eye(s: Section, x: number, y: number, o: { hole?: number; wall?: number; flare?: number; neck?: Pt } = {}): Section {
    const r = (o.hole ?? 4.5) / 2;
    const R = r + (o.wall ?? 2);
    const tab = this.circle(R, x, y);
    const neck = o.neck ? this.hull(tab, this.circle(R * 0.9, o.neck[0], o.neck[1])) : tab;
    const body = s.add(neck);
    const flare = o.flare ?? 1.6;
    const grown = body.roundIn(flare).sub(s.roundIn(flare)).and(this.circle(R + flare * 2.2, x, y));
    return body.add(grown).sub(this.circle(r, x, y));
  }
  hull(...s: Section[]): Section {
    return this.sec(this.wasm.CrossSection.hull(s.map((x) => flat(x).cs)));
  }

  // ---- solids ------------------------------------------------------------------------------
  solid(m: any): Solid {
    return new Solid(this.wasm, this.keep, this.keep(m));
  }
  /** A shape about to become a solid: an edge rounded off it goes round letters and symbols alike. */
  private done(s: Section): Section {
    if (s instanceof Written) this.note(s.beside);
    return flat(s);
  }
  /** Straight up from `z0`, `h` high. */
  prism(s: Section, z0: number, h: number): Solid {
    return prism(this.done(s), z0, h);
  }
  /** A plate with soft edges: rounded on top, a small chamfer at the foot. */
  plate(s: Section, z0: number, h: number, edges: Edges = {}): Solid {
    return softPlate(this.done(s), z0, h, edges);
  }
  /** Blown up like a balloon, flat underneath. */
  puff(s: Section, z0: number, h: number, o: PuffOptions = {}): Solid {
    return puffy(this.done(s), z0, h, o);
  }
  /** Turned about the z axis: the section's x is the radius, its y the height. */
  lathe(s: Section, n = 96): Solid {
    return this.solid(revolve(this.wasm, s.cs, n));
  }
  rod(r: number, from: V3, to: V3, n = 32, r2 = r): Solid {
    const d: V3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    const len = Math.hypot(...d);
    const pitch = (Math.acos(d[2] / len) * 180) / Math.PI;
    const yaw = (Math.atan2(d[1], d[0]) * 180) / Math.PI;
    return this.solid(this.wasm.Manifold.cylinder(len, r, r2, n)).turn(0, pitch, yaw).move(...from);
  }
  ball(r: number, at: V3 = [0, 0, 0], n = 48): Solid {
    return this.solid(this.wasm.Manifold.sphere(r, n)).move(...at);
  }
  block(w: number, d: number, h: number, at: V3 = [0, 0, 0]): Solid {
    return this.solid(this.wasm.Manifold.cube([w, d, h], false)).move(at[0] - w / 2, at[1] - d / 2, at[2]);
  }
  join(...s: Solid[]): Solid {
    return this.solid(this.wasm.Manifold.union(s.map((x) => x.m)));
  }
}
