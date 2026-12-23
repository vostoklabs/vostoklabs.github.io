// A gift as a file: the project Save writes, read back with every value checked, and the names of
// what is downloaded.
import { symbolById } from '@vostok/symbols';
import type { ProjectShape } from '@vostok/ui-kit';
import type { Gift, Values } from './gift';
import { TEXT_SYMBOLS, readSymbols, swapSymbols, symbolTexts, writeSymbols } from './text-symbols';
import { lines, manyWord } from './words';
import { kindsOf, openingValues, spotsOf } from './kit/build';
import { RING_HOLE } from './kit/ring';

export const PROJECT: ProjectShape = { app: 'love-gifts', keys: ['gift', 'values'] };

export interface Project {
  gift: string;
  values: Values;
}

/** The numbers a date's fields take. */
export const RANGE: Record<string, [number, number]> = { day: [1, 31], month: [1, 12], year: [1900, 2100] };

/** The sliders every gift with that setting has. */
export const TEXT_SIZE: [number, number] = [50, 150];
export const TURN: [number, number] = [-90, 90];
export const SYMBOL_SIZE: [number, number] = [50, 200];
export const TURN_ROUND: [number, number] = [-180, 180];
export const SLIDE: [number, number] = [-20, 20];

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Values from outside (a file, an undo step) as this gift can show them: a value it does not
 *  have is left out, one it cannot show becomes the one it opens with. */
export function coerceValues(g: Gift, raw: unknown): Values {
  const from = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = openingValues(g);
  const text = (key: string, ok: (s: string) => boolean) => {
    const v = from[key];
    if (typeof v === 'string' && ok(v)) out[key] = v;
  };
  const number = (key: string, lo: number, hi: number, has: boolean | undefined = true) => {
    const n = Number(from[key]);
    if (has && from[key] !== undefined && Number.isFinite(n)) out[key] = clamp(n, lo, hi);
  };
  // Words are never cut here: text too long for the gift is said on the status line.
  for (const w of g.words) {
    const range = RANGE[w.kind ?? ''];
    text(w.key, (s) => (range ? /^\d+$/.test(s) && +s >= range[0] && +s <= range[1] : s.length <= 4000));
  }
  // The list a gift was made for, and whether it is in use.
  if (g.words.some((w) => w.more)) {
    text('names', (s) => s.length <= 4000);
    if (from.many === true) out.many = true;
  }
  // The symbols among the words: one the library does not have is taken out of them.
  const symbols = new Map([...readSymbols(from)].filter(([, s]) => symbolById(s.id)));
  for (const key of [...g.words.map((w) => w.key), 'names']) if (key in out) out[key] = swapSymbols(String(out[key]), (c) => (symbols.has(c) ? c : ''));
  const used = writeSymbols(symbols, symbolTexts(g, out));
  if (used) out[TEXT_SYMBOLS] = used;
  for (const s of g.slots) text(s.key, (c) => HEX.test(c));
  for (const s of g.settings) {
    if (s.kind === 'size') {
      number(s.key, s.min, s.max);
    } else if (s.kind === 'font' || s.kind === 'symbol') {
      text(s.kind, (id) => /^[\w:.-]{1,80}$/.test(id));
      if (s.kind === 'font') { number('textSize', ...TEXT_SIZE, s.size); number('textTurn', ...TURN, s.turn); }
      else { number('symbolSize', ...SYMBOL_SIZE, s.size); number('symbolTurn', ...TURN_ROUND, s.turn); }
    } else if (s.kind === 'ring') {
      text('ring', (id) => (kindsOf(s) as string[]).includes(id));
      text('spot', (id) => (spotsOf(s) as string[]).includes(id));
      number('slide', ...SLIDE);
      number('hole', ...(s.hole ?? RING_HOLE));
    } else if (s.kind === 'pick' || s.kind === 'pattern') text(s.key, (id) => s.options.some((o) => o.id === id));
    else if (s.kind === 'switch') { if (typeof from[s.key] === 'boolean') out[s.key] = from[s.key] as boolean; }
    else if (s.kind === 'slide') number(s.key, s.min, s.max);
    else if (s.kind === 'fit') text('fit', (id) => ['loose', 'normal', 'tight'].includes(id));
    else text(s.kind, (id) => s.options.some((o) => o.id === id));
  }
  return out;
}

/** Letters that are not a plain letter and a mark. */
const PLAIN: Record<string, string> = { ł: 'l', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i' };
const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[łøđðþßæœı]/g, (c) => PLAIN[c]!)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** `puzzle-heart-leo-mia`, `class-valentines-25-names`: the gift and its first words. */
export function fileBase(g: Gift, v: Values): string {
  const name = slug(g.name);
  const many = manyWord(g);
  const list = many && v.many ? 'names' : g.words.find((w) => w.kind === 'list' && w.role === 'names')?.key;
  const names = list ? lines(v[list]) : [];
  if (names.length > 1) return `${name}-${names.length}-names`;
  const words = (names.length ? names : g.words.filter((w) => w.kind !== 'link' && w.kind !== 'list').map((w) => lines(v[w.key])[0] ?? ''))
    .map((word) => slug(word).slice(0, 20).replace(/-+$/, ''))
    .filter(Boolean)
    .slice(0, 2);
  return [name, ...words].join('-');
}
