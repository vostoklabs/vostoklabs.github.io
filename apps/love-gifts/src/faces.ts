// The faces offered as cards, and the one words are drawn in when the chosen face lacks their
// letters.
import { FALLBACK_FONT_ID, alphabetOf, fallbackFaces, fontSupportsText, getFontUrl, lettersOnly } from '@vostok/fonts';
import { FONTS } from '@vostok/fonts/registry';
import type { Gift, Values } from './gift';
import { lines, printedWords } from './words';

/** The first ones one sees: each prints well as raised letters. Handwriting beside block letters, so
 *  every row of two offers a real choice. */
export const FONT_CARDS = [
  'pacifico', 'fredoka', 'lobster', 'lilita-one', 'dancing-script', 'baloo-2', 'courgette', 'bebas-neue',
  'satisfy', 'archivo-black', 'great-vibes', 'chewy', 'cookie', 'titan-one', 'kaushan-script', 'quicksand',
  'parisienne', 'cherry-bomb-one', 'yellowtail', 'poppins', 'lobster-two', 'playfair-display', 'grand-hotel', 'montserrat',
  'caveat', 'luckiest-guy', 'allura', 'comfortaa', 'sriracha', 'abril-fatface', 'norican', 'concert-one',
  'permanent-marker', 'shrikhand', 'patrick-hand', 'righteous', 'sansita-swashed', 'oswald', 'gochi-hand', 'alfa-slab-one',
];

/** Words without the pictures in them: those are drawn as symbols, by no face. */
export const lettersIn = (text: string): string => lettersOnly(text).replace(/\p{Extended_Pictographic}|[\u2605\u2661\u2665\u221e\ufe0e\ufe0f\u200d]/gu, '');

/** A letter of an alphabet none of our faces writes: Arabic, Hebrew, Thai, Hindi and more. */
const FOREIGN = /(?![\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\p{Script=Common}\p{Script=Inherited}])[\p{L}\p{N}\p{M}]/u;

/** The chosen face when it writes the words, else the first that does. `used` is empty when no
 *  face can. */
export function faceFor(asked: string, words: string): { used: string; alphabet: string | null } {
  const text = lettersIn(words);
  if (FOREIGN.test(text)) return { used: '', alphabet: null };
  if (!text.trim() || fontSupportsText(asked, text)) return { used: asked, alphabet: null };
  const [used = ''] = fallbackFaces(text, { faces: FONTS.map((f) => f.id), writes: fontSupportsText, first: FONT_CARDS });
  // A name in Han characters alone is as good as always Chinese; with kana it is Japanese.
  const han = /\p{Script=Han}/u.test(text) && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
  return { used, alphabet: han ? 'Chinese' : alphabetOf(text) };
}

const labelOf = (id: string) => FONTS.find((f) => f.id === id)?.label ?? id;
/** From the page's own address, so a worker started from a blob can fetch it too. */
const addressOf = (id: string) => new URL(getFontUrl(id) ?? '', document.baseURI).href;

export interface FacesUsed {
  /** Each face the gift writes in, by the id it asks for, and the file that is drawn instead where
   *  that face cannot write the words. */
  fonts: Record<string, string>;
  /** Said on the status line when another face stands in for the one picked. */
  note?: string;
  /** No face writes these words. */
  none?: boolean;
}

export function facesFor(g: Gift, bags: Values[]): FacesUsed {
  const words = bags.flatMap((v) => printedWords(g, v)).flatMap((t) => lines(t)).join('\n');
  const fonts: Record<string, string> = { [FALLBACK_FONT_ID]: addressOf(FALLBACK_FONT_ID) };
  const out: FacesUsed = { fonts };
  for (const id of new Set([...(g.faces ?? []), ...(bags[0]?.font ? [String(bags[0].font)] : [])])) {
    const { used, alphabet } = faceFor(id, words);
    if (!used) out.none = true;
    fonts[id] = addressOf(used || id);
    if (used && used !== id && id === bags[0]?.font) out.note = `${labelOf(id)} has no ${alphabet ? `${alphabet} letters` : 'letter for some of this'}, so we used ${labelOf(used)}.`;
  }
  return out;
}
