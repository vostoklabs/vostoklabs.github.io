// The symbols put in among the words. Each is one private-use character of the text, so it is typed,
// counted, copied and carried like a letter; what it stands for is kept beside the words, in one
// value of the gift.
import { hasSymbol, isSymbolChar } from '@vostok/ui-kit/symbol-rules';
import type { Gift, Values } from './gift';
import { isPrinted } from './words';

/** The value that holds them: `f0000 fluent:cat-face 100 0, ...`, the character's code, the library's
 *  id, the size and the turn. */
export const TEXT_SYMBOLS = 'textSymbols';

export interface TextSymbol {
  /** Its id in the symbol library. */
  id: string;
  /** Share of a letter's height, %. */
  size: number;
  /** Degrees, clockwise. */
  turn: number;
}
/** By character. */
export type TextSymbols = Map<string, TextSymbol>;

/** The largest reaches no further past its line than the tail of a y does; the smallest is still
 *  about as high as small letters are. */
export const SIZE_IN_TEXT: [number, number] = [70, 150];
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** What the value holds; anything else in it is passed over. */
export function readSymbols(v: Record<string, unknown>): TextSymbols {
  const out: TextSymbols = new Map();
  const text = v[TEXT_SYMBOLS];
  if (typeof text !== 'string') return out;
  for (const [, code, id, size, turn] of text.matchAll(/\b([0-9a-f]{5,6}) ([\w:.-]{1,80}) (\d{1,3}) (-?\d{1,3})\b/g)) {
    const at = parseInt(code!, 16);
    const c = at <= 0x10ffff ? String.fromCodePoint(at) : '';
    if (isSymbolChar(c)) out.set(c, { id: id!, size: clamp(+size!, ...SIZE_IN_TEXT), turn: clamp(+turn!, -180, 180) });
  }
  return out;
}
/** The value for these texts: the symbols that are in them, and no others. */
export const writeSymbols = (symbols: TextSymbols, texts: string[]): string =>
  [...new Set(texts.join(''))]
    .filter((c) => isSymbolChar(c) && symbols.has(c))
    .map((c) => {
      const { id, size, turn } = symbols.get(c)!;
      return `${c.codePointAt(0)!.toString(16)} ${id} ${Math.round(size)} ${Math.round(turn)}`;
    })
    .join(', ');

/** The fields a symbol can stand in: the words that are printed, and the list of names. */
export const symbolFields = (g: Gift): string[] => [...g.words.filter(isPrinted).map((w) => w.key), ...(g.words.some((w) => w.more) ? ['names'] : [])];
export const symbolTexts = (g: Gift, v: Values): string[] => symbolFields(g).map((key) => String(v[key] ?? ''));

/** A text with each of its symbols as `to` has it, or without it. */
export const swapSymbols = (text: string, to: (c: string) => string): string => (hasSymbol(text) ? [...text].map((c) => (isSymbolChar(c) ? to(c) : c)).join('') : text);
/** The words alone, where they are shown as plain text. */
export const withoutSymbols = (text: string): string => swapSymbols(text, () => '').replace(/ {2,}/g, ' ').trim();
