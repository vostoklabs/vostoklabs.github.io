// Words set the way a jeweller would engrave them: two names with a picture between them, or a line
// over it, and a date small at the foot, all as large as the room takes them together.
import type { Values } from '../gift';
import { SYMBOL_IN_TEXT, type Kit } from '../kit/kit';
import type { Section } from '../kit/section';

const HEART = new RegExp(`(?:${Object.keys(SYMBOL_IN_TEXT).filter((c) => SYMBOL_IN_TEXT[c] === 'heart').join('|')})\\ufe0f?`, 'gu');
const HERE = '♥';

export interface InscriptionOptions {
  /** Capitals at most, mm, when the customer does not ask for larger ones. */
  max: number;
  /** The date's letters at most, mm. */
  small: number;
}

/** The parts of it, drawn with capitals 10 mm high. */
interface Parts {
  lines: Section[];
  /** The symbol, where it is not between the words. */
  under: Section | null;
  date: Section;
}

/**
 * The words over up to three lines, the picked symbol where a heart is typed in them, else under them,
 * and the date. With no symbol picked a typed heart is a heart. Turned and sized as the customer set
 * it. Null when the words do not fit, empty when there is nothing to set.
 */
export function inscription(k: Kit, v: Values, typed: { words: string; date: string }, room: Section, o: InscriptionOptions): Section | null {
  const face = String(v.font);
  const { size, turn } = k.how(v);
  const all = typed.words.replace(HEART, ` ${HERE} `).split(/\s+/).filter(Boolean);
  const said = all.filter((w) => w !== HERE);
  const mark = k.mark(v, 10)?.centre() ?? (said.length < all.length ? k.heart(10) : null);
  // One heart and no words is the picture, not a line.
  const inline = said.length < all.length && all.length > 1;
  const parts = { under: inline ? null : mark, date: k.line(typed.date, face, 10) };
  const space = turn ? room.turn(turn) : room;
  let best: { cap: number; parts: Parts; alone: boolean[]; y: number } | null = null;
  for (const rows of broken(inline ? all : said)) {
    const full: Parts = { ...parts, lines: rows.map((r) => row(k, r, face, mark)).filter((s) => !s.empty()) };
    if (!full.lines.length && !full.under && full.date.empty()) return k.none();
    const alone = rows.map((r) => r.length === 1 && r[0] === HERE);
    // The hulls of the letters stand in for them while their size is looked for.
    const rough: Parts = { lines: full.lines.map((s) => hulls(k, s)), under: full.under && hulls(k, full.under), date: hulls(k, full.date) };
    const spot = (cap: number) => {
      const s = block(k, rough, alone, cap, o);
      const y = s.empty() ? null : place(s, space);
      return y === null ? null : { cap, parts: full, alone, y };
    };
    // More lines only when that makes the letters clearly larger.
    let lo: number = best ? best.cap * 1.12 : 5;
    let hi = o.max * Math.max(1, size);
    let got = spot(lo);
    if (!got || lo > hi) continue;
    got = spot(hi) ?? got;
    for (let i = 0; i < 7 && got.cap < hi && hi - lo > 0.1; i++) {
      const mid = (lo + hi) / 2;
      const here = spot(mid);
      if (here) [got, lo] = [here, mid];
      else hi = mid;
    }
    const asked = Math.max(5, Math.min(got.cap, Math.min(got.cap, o.max) * size));
    best = asked < got.cap ? { ...(spot(asked) ?? got), cap: asked } : got;
  }
  if (!best) return null;
  const set = block(k, best.parts, best.alone, best.cap, o, true).move(space.box().cx, best.y);
  return turn ? set.turn(-turn) : set;
}

const hulls = (k: Kit, s: Section) => (s.empty() ? s : k.union(...s.islands().map((i) => k.hull(i))).simplify(0.1));

/** One line on its baseline, centred: words, and the symbol where there is a heart. */
function row(k: Kit, words: string[], face: string, mark: Section | null): Section {
  let x = 0;
  const out: Section[] = [];
  const put = (s: Section) => {
    const b = s.box();
    out.push(s.move(x - b.x0));
    x += b.w + 4;
  };
  const texts = words.join(' ').split(HERE);
  texts.forEach((t, i) => {
    const line = k.line(t, face, 10);
    if (!line.empty()) put(line);
    if (mark && i < texts.length - 1) put(mark.move(0, 5));
  });
  const s = k.union(...out);
  return s.empty() ? s : s.move(-s.box().cx);
}

/** All of it under each other with capitals `cap` high, centred. `alone`: the lines that are only
 *  the symbol. `cut`: with strokes wide enough to be cut open. */
function block(k: Kit, { lines, under, date }: Parts, alone: boolean[], cap: number, o: InscriptionOptions, cut = false): Section {
  // Less so for small letters, which would fill up.
  const at = (s: Section, high: number) => (cut ? k.printable(s.scale(high / 10), Math.max(0.9, Math.min(1.2, high * 0.13))) : s.scale(high / 10));
  let y = 0;
  const out: Section[] = [];
  lines.forEach((s, i) => {
    const line = at(s, cap);
    // A symbol alone hangs under the tails of the letters above it, so what follows comes closer; a
    // large one pushes the lines apart.
    if (i) y = Math.min(y - cap * (alone[i - 1] ? 1.32 : 1.5), out[i - 1]!.box().y0 - cap * 0.18 - line.box().y1);
    out.push(line.move(0, y));
  });
  if (out.length) y = Math.min(y, out.at(-1)!.box().y0 + cap * 0.2);
  if (under) {
    // With no words it is the picture.
    const s = under.scale(((lines.length ? 0.85 : 2.4) * cap) / 10);
    const { h } = s.box();
    if (lines.length) y -= cap * 0.42;
    out.push(s.move(0, y - h / 2));
    y -= h;
  }
  if (!date.empty()) {
    const small = Math.max(5, Math.min(cap * 0.5, o.small));
    y -= (out.length ? Math.max(cap * 0.42, 3.5) : 0) + small;
    out.push(at(date, small).move(0, y));
  }
  const s = k.union(...out);
  return s.empty() ? s : s.centre();
}

/** How high in the room a centred block goes, or null: above the middle, where a heart is widest, and
 *  a low block more so. */
function place(s: Section, room: Section): number | null {
  const b = room.box();
  const from = s.box().h < b.h * 0.42 ? 0.2 : 0.1;
  for (let i = 0; i < 22; i++) {
    const y = b.cy + b.h * (from + (i % 2 ? 0.012 : -0.012) * i);
    if (room.holds(s.move(b.cx, y))) return y;
  }
  return null;
}

/** The words over one line, and over two and three, each time the evenest. */
function broken(words: string[]): string[][][] {
  const len = (r: string[]) => r.join(' ').length;
  const cost = (r: string[][]) => Math.max(...r.map(len)) * 100 - Math.min(...r.map(len));
  const out: string[][][] = [[words]];
  for (let n = 2; n <= Math.min(3, words.length); n++) {
    let best: string[][] | null = null;
    const walk = (from: number, rows: string[][]) => {
      if (rows.length < n - 1) {
        for (let i = from + 1; i < words.length; i++) walk(i, [...rows, words.slice(from, i)]);
        return;
      }
      const all = [...rows, words.slice(from)];
      // A heart stands between two words or alone, never at the end of a line.
      if (all.some((r) => r.length > 1 && (r[0] === HERE || r.at(-1) === HERE))) return;
      if (!best || cost(all) < cost(best)) best = all;
    };
    walk(0, []);
    if (best) out.push(best);
  }
  return out;
}
