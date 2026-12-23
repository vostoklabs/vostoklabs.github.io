// Typed text, read the same way everywhere.
import type { Gift, Values, Word } from './gift';

/** The lines with something on them, each without the spaces round it. */
export const lines = (text: Values[string] | undefined): string[] =>
  String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

/** How many letters a person would count. */
export const lengthOf = (text: string): number => [...text.trim()].length;

/** The letter a name begins with, as a capital: not a symbol put before it. Of a symbol alone, the symbol. */
export const firstLetter = (name: string): string => {
  const all = [...name.trim()];
  return (all.find((c) => /[\p{L}\p{N}]/u.test(c)) ?? all[0] ?? '').toUpperCase();
};

/** Whether a field's words are printed as letters: not a date's numbers, not a link. */
export const isPrinted = (w: Word): boolean => !w.kind || w.kind === 'line' || w.kind === 'lines' || w.kind === 'list';
export const asked = (w: Word, v: Values): boolean => !w.when || w.when(v);
export const printedWords = (g: Gift, v: Values): string[] => g.words.filter((w) => isPrinted(w) && asked(w, v)).map((w) => String(v[w.key] ?? ''));

/** Typed or pasted text as the letters it stands for: accents joined to their letter, wide forms
 *  made plain, every space a space, and nothing invisible left (joiners, marks copied along with
 *  text from a phone, an emoji's skin tone). */
export const plainText = (text: string): string =>
  text
    .normalize('NFC')
    .replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[^\S\n]/g, ' ')
    .replace(/(?!\n)[\p{Cf}\p{Cc}\p{Emoji_Modifier}\u20e3\ufe00-\ufe0f]/gu, '');

/** Whether the gift is made for this much text. */
export function fits(w: Word, text: string): boolean {
  if (w.kind === 'day' || w.kind === 'month' || w.kind === 'year') return true;
  if (w.kind !== 'list') return lengthOf(text) <= w.max;
  const rows = lines(text);
  return rows.length <= (w.rows ?? Infinity) && rows.every((r) => lengthOf(r) <= w.max);
}

/** Many of one gift, or one that is a pack: it is shown and counted as it lies on the plate. */
export const isSet = (g: Gift, sets: number): boolean => sets > 1 || g.words.some((w) => w.kind === 'list');

/** The field that can become a list of names, one more of the gift for each. */
export const manyWord = (g: Gift): Word | undefined => g.words.find((w) => w.more);
