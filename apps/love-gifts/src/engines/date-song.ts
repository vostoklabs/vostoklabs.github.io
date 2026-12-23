// What the date and the song keychains need besides shapes: a month laid out in weeks, words cut
// out of a colour, and a link made short enough for a code that prints.
import { qrModules, qrShapes, type QrLevel } from '@vostok/qr';
import type { Kit } from '../kit/kit';
import type { Ring, Section } from '../kit/section';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface MonthPage {
  /** "February 2024". */
  title: string;
  days: number;
  /** Column of the 1st, 0 to 6. */
  first: number;
  /** Weeks the month touches, 4 to 6. */
  weeks: number;
}

/** A month as a wall calendar shows it. `week`: the day a week starts on, 0 Sunday, 1 Monday.
 *  Null when it is no month. */
export function monthPage(month: number, year: number, week = 0): MonthPage | null {
  if (!MONTHS[month - 1] || !(year >= 1000 && year <= 9999)) return null;
  const at = new Date(Date.UTC(2000, 0, 1));
  at.setUTCFullYear(year, month, 0); // the last day of the month
  const days = at.getUTCDate();
  at.setUTCFullYear(year, month - 1, 1);
  const first = (at.getUTCDay() - week + 7) % 7;
  return { title: `${MONTHS[month - 1]} ${year}`, days, first, weeks: Math.ceil((first + days) / 7) };
}

/** How wide the strokes of a shape are on average, mm: its area over half its edge. */
export function strokeOf(s: Section): number {
  let edge = 0;
  for (const r of s.rings()) for (let i = 0; i < r.length; i++) {
    const [a, b] = [r[i]!, r[(i + 1) % r.length]!];
    edge += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  return edge ? (2 * s.area()) / edge : 0;
}

/** Light letters brought up to a stroke of `weight` mm; heavy ones stay as drawn. */
export function atLeast(s: Section, weight: number, most = 0.35): Section {
  return s.grow(Math.max(0, Math.min(most, (weight - strokeOf(s)) / 2)));
}

/** Letters whose thin strokes are brought up to `floor` mm. As the kit's own, on an outline with
 *  fewer points, for words that are drawn many at a time. */
export function sturdy(s: Section, floor: number): Section {
  let t = s.simplify(0.015);
  for (let i = 0; i < 7; i++) {
    if (t.sub(t.grow(-floor / 2 + 0.01).simplify(0.02).grow(floor / 2 + 0.03)).area() <= 0.03 * t.area()) break;
    t = t.grow(0.06).simplify(0.015);
  }
  return t;
}

/** Words cut out of a coloured shape, so the colour under it shows. What is left between the
 *  letters is wide enough to print, or goes. */
export function cutOut(k: Kit, from: Section, words: Section): Section {
  return k.union(...from.sub(words).roundOut(0.27).islands().filter((s) => s.area() > 0.35));
}

/** A text over two rows, as even as its words allow. Null for one word. */
export function halves(text: string): [string, string] | null {
  const words = text.trim().split(/\s+/);
  const longer = (r: string[]) => Math.max(...r.map((x) => x.length));
  return words.slice(1).map((_, i): [string, string] => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]).sort((a, b) => longer(a) - longer(b))[0] ?? null;
}

// ---- the song's link ---------------------------------------------------------------------------

/** What share buttons add to say where a link was copied. Which song it opens is never in these. */
const TRACKING = /^(utm_\w+|fbclid|gclid|igsh|igshid)$/i;
const TRACKING_ON: [RegExp, RegExp][] = [
  [/(^|\.)(spotify\.com|spotify\.link)$/i, /^(si|pi|nd|dlsi|context|sp_cid|referral)$/i],
  [/(^|\.)(youtube\.com|youtu\.be)$/i, /^(si|feature|pp|ab_channel)$/i],
  [/(^|\.)(soundcloud\.com|tidal\.com|deezer\.com|qobuz\.com)$/i, /^si$/i],
];

/** A pasted link without its tracking parts. The rest stays letter for letter as pasted, so it
 *  opens what it opened. */
export function shortLink(pasted: string): string {
  const link = pasted.trim();
  const [, front = '', query = '', hash = ''] = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/.exec(link) ?? [];
  if (!query) return link;
  const host = /^https?:\/\/([^/:]+)/i.exec(front)?.[1] ?? '';
  const drop = [TRACKING, ...TRACKING_ON.filter(([h]) => h.test(host)).map(([, p]) => p)];
  const kept = query.split('&').filter((p) => p && !drop.some((d) => d.test(p.split('=')[0]!)));
  return front + (kept.length ? `?${kept.join('&')}` : '') + hash;
}

export const isLink = (s: string): boolean => /^https?:\/\/[^\s/.]+\.[^\s]+$/i.test(s);

export interface Code {
  content: string;
  /** Squares on a side, and the most repair that number of squares can carry. */
  n: number;
  level: QrLevel;
}

/** The coarsest code for a text; what is left over in it goes into repair. */
export function codeFor(content: string): Code {
  const n = qrModules(content, 'L');
  const level = (['Q', 'M'] as const).find((l) => qrModules(content, l) === n) ?? 'L';
  return { content, n, level };
}

/** The dark squares of a code, `cell` mm each, centred. */
export function codeSquares(k: Kit, c: Code, cell: number): Section {
  return k.shape(qrShapes(c.content, c.n * cell, c.level, { style: 'square' }).shapes.flat() as Ring[], 'EvenOdd');
}

const light = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** How far apart two colours are in brightness, 1 (the same) to 21, and whether the first is the
 *  lighter one. */
export function contrast(a: string, b: string): { ratio: number; firstIsLight: boolean } {
  const [x, y] = [light(a), light(b)];
  return { ratio: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05), firstIsLight: x >= y };
}
