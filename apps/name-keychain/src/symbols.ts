import { fontAwesomeTwin, symbolById } from '@vostok/symbols';

/** Which symbols a project's characters stand for. Written into every project from now on. */
export const SYMBOL_SET = 'material';

/** A character of an icon font: no letter of any alphabet lives in this range. */
const ICON_CHAR = /[\uE000-\uF8FF]/g;

/** The letters alone: what a face has to write, since the symbols come from the symbol font. */
export const lettersOf = (text: string): string => text.replace(ICON_CHAR, '');

/**
 * Settings from a project file, a link or the host, with its symbols readable by today's font.
 *
 * Projects saved without a `symbolSet` hold Font Awesome characters, whatever day they were
 * saved: the button inserted nothing else. In Material Symbols the same characters draw an
 * unrelated picture or nothing, so each becomes the Material symbol of the same name. A few have
 * none (the cat, the dragon); those are taken out, and `lost` counts them so the app can say so.
 */
export function upgradeSymbols<T extends Record<string, unknown>>(loaded: T): { params: T; lost: number } {
  if (loaded.symbolSet === SYMBOL_SET) return { params: loaded, lost: 0 };
  let lost = 0;
  const upgrade = (text: string) =>
    text.replace(ICON_CHAR, (char) => {
      const id = fontAwesomeTwin(char);
      const twin = id && symbolById(id)?.char;
      if (!twin) lost++;
      return twin || '';
    });
  const params: Record<string, unknown> = { ...loaded, symbolSet: SYMBOL_SET };
  for (const key of ['name', 'secondLine']) {
    if (typeof loaded[key] === 'string') params[key] = upgrade(loaded[key]);
  }
  return { params: params as T, lost };
}
