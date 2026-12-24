/**
 * The Valentine's Day pack.
 *
 * Fifteen flat-colour drawings for the cap, and six ready-made clickers. The drawings follow the
 * Christmas pack: small palette PNGs with a hard edge on transparency and only the drawing's own
 * colours. The clickers are saved projects as data (`PackClicker`).
 *
 * Every `id` is stored in saved projects, so it is never renamed. Every `name` is unique across
 * every grid, because the picker knows the loaded sample by its name.
 */
import { heartRing } from '../geometry/shapePaths';
import type { Pack } from './types';

const RED = [206, 32, 48];
const PINK = [245, 140, 172];
const WHITE = [255, 255, 255];

/** The heart among the letters. The app keeps a symbol in a text as one character of its own, and
 *  its rings centred, one unit wide: here the same heart the shape picker has. */
const HEART = '\u{F0000}';
const xs = heartRing().map(([x]) => x);
const ys = heartRing().map(([, y]) => y);
const [left, width] = [Math.min(...xs), Math.max(...xs) - Math.min(...xs)];
const middle = (Math.min(...ys) + Math.max(...ys)) / 2;
const SYMBOLS = {
  [HEART]: { kind: 'rings', label: 'Heart', rings: [heartRing().map(([x, y]) => [(x - left) / width - 0.5, (y - middle) / width])] },
};

export const VALENTINE: Pack = {
  id: 'valentine',
  name: "Valentine's Day",
  blurb: "Valentine's artwork and ready-made clickers: hearts, a love letter, a teddy bear and the rest.",
  dir: 'valentine',
  // Christmas Eve, when the presents are made and the Christmas pack folds, to Valentine's Day
  // itself. Wraps the new year. It never overlaps another pack's season, so at most one leads.
  season: { from: '12-24', to: '02-14' },

  // No base shapes: the shape picker has a heart already.
  shapes: [],

  clickers: [
    {
      id: 'soft-heart', name: 'Puffy heart', picture: 'soft-heart.webp',
      project: {
        settings: {
          importMode: 'model',
          modelCut: { cutter: 'stand', sizeMm: 38, stand: { shape: 'outline', marginMm: 0, low: true }, colors: { top: PINK, model: PINK, body: RED } },
        },
        model: { sample: 'soft-heart' },
      },
    },
    {
      id: 'low-poly-heart', name: 'Gem heart', picture: 'low-poly-heart.webp',
      project: {
        settings: {
          importMode: 'model',
          modelCut: { cutter: 'stand', sizeMm: 38, stand: { shape: 'outline', marginMm: 0, low: true }, colors: { top: RED, model: RED, body: PINK } },
        },
        model: { sample: 'low-poly-heart' },
      },
    },
    {
      id: 'be-mine', name: 'Be mine', picture: 'be-mine.webp',
      project: {
        settings: {
          importMode: 'text', currentText: 'BE\nMINE', currentFontId: 'fredoka', baseShape: 'heart', capWidthMm: 24, textBold: 0.3,
          blockTexture: 'hearts', bodyColorRgb: RED, baseColorOverride: PINK, paletteOverrides: [RED],
        },
      },
    },
    {
      id: 'i-love-you', name: 'I love you', picture: 'i-love-you.webp',
      project: {
        settings: {
          importMode: 'blocks', blockLines: [`I${HEART}U`], blockSymbols: SYMBOLS, currentFontId: 'fredoka',
          blockTexture: 'hearts', legendBold: 0.4, bodyColorRgb: PINK, baseColorOverride: RED, paletteOverrides: [WHITE],
          partOverrides: { 'cap-1': WHITE, 'top-color-1-0': RED },
        },
      },
    },
    {
      id: 'name-heart', name: 'Name and heart', picture: 'name-heart.webp',
      project: {
        settings: {
          importMode: 'blocks', blockLines: [`MIA${HEART}`], blockSymbols: SYMBOLS, currentFontId: 'fredoka',
          blockTexture: 'hearts', legendBold: 0.4, bodyColorRgb: RED, baseColorOverride: WHITE, paletteOverrides: [RED],
          partOverrides: { 'cap-3': PINK, 'top-color-3-0': WHITE },
        },
      },
    },
    {
      id: 'xoxo', name: 'Hugs and kisses', picture: 'xoxo.webp',
      project: {
        settings: {
          importMode: 'blocks', blockLayout: 'grid', blockGridRows: 2, blockGridCols: 2, blockLines: ['XO', 'OX'], currentFontId: 'fredoka',
          blockTexture: 'polka', legendBold: 0.4, bodyColorRgb: PINK, baseColorOverride: WHITE, paletteOverrides: [RED],
          partOverrides: { 'cap-0': RED, 'top-color-0-0': WHITE, 'cap-3': RED, 'top-color-3-0': WHITE },
        },
      },
    },
  ],

  designs: [
    { id: 'heart',       name: 'Red heart',        file: 'heart.png' },
    { id: 'heart-bow',   name: 'Heart with a bow', file: 'heart-bow.png' },
    { id: 'love-letter', name: 'Love letter',      file: 'love-letter.png' },
    { id: 'chocolates',  name: 'Heart box',        file: 'chocolates.png' },
    { id: 'teddy',       name: 'Teddy bear',       file: 'teddy.png' },
    { id: 'two-hearts',  name: 'Two hearts',       file: 'two-hearts.png' },
    { id: 'rose',        name: 'Rose',             file: 'rose.png' },
    { id: 'cupcake',     name: 'Cupcake',          file: 'cupcake.png' },
    { id: 'lips',        name: 'Lips',             file: 'lips.png' },
    { id: 'lollipop',    name: 'Heart lollipop',   file: 'lollipop.png' },
    { id: 'heart-lock',  name: 'Heart lock',       file: 'heart-lock.png' },
    { id: 'cupid',       name: 'Bow and arrow',    file: 'cupid.png' },
    { id: 'present',     name: 'Gift box',         file: 'present.png' },
    { id: 'bunny',       name: 'Bunny',            file: 'bunny.png' },
    { id: 'cherries',    name: 'Cherries',         file: 'cherries.png' },
  ],
};
