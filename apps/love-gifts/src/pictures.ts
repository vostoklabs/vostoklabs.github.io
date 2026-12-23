// The page's small pictures: the gifts' own (made beforehand by tools/cards.mjs), the symbols and
// the colour pairs (drawn here).
import { svgEl } from '@vostok/ui-kit';
import CARDS from './cards.json';
import type { Pair } from './kit/palette';
import PATHS from './symbol-paths.json';

/** The picture of a gift, or of one of its choices ("name-heart.shape.round"). */
export const cardPicture = (name: string): string | undefined => (name in CARDS ? `${import.meta.env.BASE_URL}cards/${name}.webp` : undefined);

const image = (inside: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.75 -0.62 1.5 1.24">${inside}</svg>`)}`;
/** Mid grey: it shows on the light panel and on the dark one. */
const QUIET = '#8a8f98';

/** One of our own symbols, or "none", as a tile's drawing in the text colour. */
export const houseDrawing = (id: string): SVGElement =>
  svgEl(
    `<svg viewBox="-0.55 -0.55 1.1 1.1" aria-hidden="true" focusable="false">${
      id === 'none'
        ? '<g fill="none" stroke="currentColor" stroke-width="0.08" stroke-linecap="round"><circle r="0.4"/><path d="M-0.28 0.28L0.28 -0.28"/></g>'
        : id === 'and'
          ? '<text y="0.34" font-size="1" font-weight="700" text-anchor="middle" fill="currentColor">&amp;</text>'
          : `<path d="${(PATHS as Record<string, string>)[id]}" fill="currentColor"/>`
    }</svg>`,
  );

/** A heart with a tab for the key ring, with a hole, with neither. */
export const ringPicture = (kind: 'tab' | 'hole' | 'none'): string =>
  image(
    `<path d="M0 0.5C-0.32 0.28 -0.5 0.1 -0.5 -0.1C-0.5 -0.27 -0.38 -0.36 -0.26 -0.36C-0.13 -0.36 -0.04 -0.29 0 -0.2C0.04 -0.29 0.13 -0.36 0.26 -0.36C0.38 -0.36 0.5 -0.27 0.5 -0.1C0.5 0.1 0.32 0.28 0 0.5Z" fill="#d0243c"/>` +
      (kind === 'tab' ? '<circle cy="-0.32" r="0.145" fill="none" stroke="#d0243c" stroke-width="0.1"/>' : kind === 'hole' ? '<circle cy="-0.02" r="0.1" fill="#fff"/>' : ''),
  );

/** A heart in the first colour with a bar in the second, and an edge in the third. */
export const pairPicture = (p: Pick<Pair, 'a' | 'b'> & { c?: string }): string =>
  image(
    `<path d="${PATHS.heart}" fill="${p.a}" stroke="${QUIET}" stroke-width="0.025" stroke-linejoin="round"/>` +
      (p.c ? `<path d="${PATHS.heart}" transform="scale(0.9)" fill="none" stroke="${p.c}" stroke-width="0.09" stroke-linejoin="round"/>` : '') +
      `<rect x="-0.27" y="-0.16" width="0.54" height="0.17" rx="0.085" fill="${p.b}" stroke="${QUIET}" stroke-opacity="${p.a === p.b ? 0.9 : 0.35}" stroke-width="0.02"/>`,
  );
