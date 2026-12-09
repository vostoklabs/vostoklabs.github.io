import type { BoxStyleId, DecorFinish } from './geometry/types';
import { makeLidItem, type LidItem, type SavedArtLayer } from './lid-items';
import type { Shapes } from '@vostok/shapes';

/**
 * The look a box type opens with: its colours, its lid pattern, what is on the lid and how the
 * inside is divided. Each one is a finished box somebody would print as it stands, and between
 * them they show what the lid can carry: a laid-in pattern, a carved one that shows a second
 * colour through the first, an icon, a mark, a word, and several of these together.
 */
export interface ShowcaseLook {
  colorMode: 'one' | 'parts' | 'layers';
  layerColor: string;
  bodyColor: string;
  lidColor: string;
  latchColor: string;
  patternColor: string;
  patternEnabled: boolean;
  patternId: string;
  patternFinish: DecorFinish;
  patternScale: number;
  patternAngle: number;
  patternLine: number;
  patternOffsetX: number;
  patternOffsetY: number;
  lidItems: LidItem[];
  cols: number;
  rows: number;
}

const BLACK = '#161616';
const WHITE = '#f7f7f5';
const RED = '#c8102e';
const YELLOW = '#f5c518';
const BLUE = '#0a5cd5';
const CYAN = '#0086d6';
const GREEN = '#00ae42';

/** The house mark as five slanted bars, in the units it is drawn in (y down). */
const MARK_BARS: [number, number][][] = [
  [[385.471, 8.276], [556.514, 8.276], [361.64, 515.941], [195.65, 515.941], [278.645, 286.568]],
  [[255.292, 225.733], [172.297, 455.106], [148.945, 394.271], [231.94, 164.898]],
  [[208.588, 104.064], [125.593, 333.437], [102.241, 272.602], [185.236, 43.229]],
  [[152.519, 8.276], [78.889, 211.768], [55.537, 150.933], [107.155, 8.276]],
  [[61.79, 8.276], [32.184, 90.099], [8.832, 29.264], [16.426, 8.276]],
];

/** The mark as one artwork layer: centred, y up, its longer side one unit long. */
function markLayer(colour: string): SavedArtLayer {
  const xs = MARK_BARS.flat().map((p) => p[0]);
  const ys = MARK_BARS.flat().map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const k = 1 / Math.max(maxX - minX, maxY - minY);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const shapes: Shapes = MARK_BARS.map((bar) => [bar.map(([x, y]): [number, number] => [(x - cx) * k, (cy - y) * k])]);
  return { colour, detected: colour, shapes };
}

const PLAIN: Omit<ShowcaseLook, 'lidItems'> = {
  colorMode: 'parts',
  layerColor: WHITE,
  bodyColor: BLACK,
  lidColor: RED,
  latchColor: WHITE,
  patternColor: WHITE,
  patternEnabled: false,
  patternId: 'honeycomb',
  patternFinish: 'inlay',
  patternScale: 1,
  patternAngle: 0,
  patternLine: 0,
  patternOffsetX: 0,
  patternOffsetY: 0,
  cols: 1,
  rows: 1,
};

/** A fresh look each call: its lid elements are the caller's to edit. */
export function showcaseLook(style: BoxStyleId): ShowcaseLook {
  switch (style) {
    case 'pip-rugged':
      return { ...PLAIN, patternEnabled: true, patternId: 'triangles', patternScale: 0.6, lidItems: [] };
    case 'pip-rugged-volume':
      return { ...PLAIN, lidColor: YELLOW, latchColor: YELLOW, patternColor: BLACK, patternEnabled: true, patternId: 'honeycomb', lidItems: [] };
    case 'pip-clean':
      return {
        ...PLAIN,
        colorMode: 'layers',
        bodyColor: WHITE,
        lidColor: WHITE,
        latchColor: WHITE,
        layerColor: BLUE,
        patternEnabled: true,
        patternId: 'herringbone',
        patternFinish: 'carved',
        lidItems: [],
      };
    case 'slide-body-squared':
      return {
        ...PLAIN,
        colorMode: 'layers',
        bodyColor: BLACK,
        lidColor: BLACK,
        latchColor: BLACK,
        layerColor: YELLOW,
        patternEnabled: true,
        patternId: 'cubes',
        patternFinish: 'carved',
        lidItems: [],
      };
    case 'slide-body-round':
      return {
        ...PLAIN,
        bodyColor: YELLOW,
        lidColor: BLACK,
        cols: 4,
        rows: 2,
        lidItems: [makeLidItem('text', { text: 'medication', font: 'abril-fatface', textSize: 11, color: WHITE })],
      };
    case 'slide-lid-rail':
      return {
        ...PLAIN,
        colorMode: 'one',
        bodyColor: RED,
        lidColor: RED,
        latchColor: RED,
        lidItems: [makeLidItem('symbol', { symbolId: 'material:rocket', symbolLabel: 'Rocket', scale: 0.55, color: WHITE })],
      };
    case 'slide-lid-edc':
      return {
        ...PLAIN,
        lidItems: [makeLidItem('svg', { fileName: 'Vostok mark', layers: [markLayer(WHITE)], scale: 0.6 })],
      };
    case 'simple-lid':
      return {
        ...PLAIN,
        bodyColor: WHITE,
        lidColor: CYAN,
        patternEnabled: true,
        patternId: 'triangles',
        patternColor: WHITE,
        lidItems: [
          makeLidItem('symbol', { symbolId: 'material:bolt', symbolLabel: 'Bolt', scale: 0.34, offsetY: 7, color: WHITE, outline: true, outlineWidth: 1.2, outlineColor: BLACK }),
          makeLidItem('text', { text: 'CABLES', font: 'russo-one', textSize: 8, offsetY: -9, color: WHITE, plaque: 'color', plaqueColor: BLACK }),
        ],
      };
    case 'drop-lid':
      return { ...PLAIN, bodyColor: BLUE, lidColor: WHITE, patternColor: BLUE, patternEnabled: true, patternId: 'seigaiha', lidItems: [] };
    case 'open-top':
    default:
      return { ...PLAIN, colorMode: 'one', bodyColor: GREEN, lidColor: GREEN, latchColor: GREEN, cols: 2, rows: 2, lidItems: [] };
  }
}
