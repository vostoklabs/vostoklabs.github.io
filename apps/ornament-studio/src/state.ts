// Every setting the generator has, in one plain object. The build reads a copy of it; undo keeps
// copies of it; Reset goes back to DEFAULT_SETTINGS. One state path: every one of them ends in
// `showSettings()` in main.ts, which pushes this into the controls and takes back what they can show.
import { FONTS } from '@vostok/fonts/registry';
import { BODY, RELIEF_DEFAULTS, RELIEF_GALLERY, RELIEF_PROFILES, WRAP, cleanCurve, type BodyCurve, type BodyStyle, type ReliefPattern } from '@vostok/turned';
import type { FlatHanger, FlatShapeId } from './geometry/flatTypes';
import { PLATE, cleanPlate, type Backdrop } from './geometry/backdrop';
import type { HangerHead as ScrewHead } from './geometry/hanger';
import type { HangerTop } from './geometry/tops';
import { printsOnNeck } from '@vostok/turned';
import type { TreeTopper } from './ported/namesTree';
import type { CrosswordShape } from './ported/familyCrossword';
import type { PortedDesign } from './ported/types';
import { FLAKES, type FlakeId } from '@vostok/laser/snowflake';
import { isLogoId, logoLook } from './logo-item';

/** What is being made: the first rail stop ("What are you making?"). Each kind keeps its own
 *  settings below, so switching and switching back finds them as they were; the words, the font
 *  and the lettering are shared. */
export type OrnamentKind = 'bauble' | 'flat' | 'tree' | 'ring' | 'crossword';
export const KIND_TILES: { value: OrnamentKind; label: string }[] = [
  { value: 'bauble', label: 'Bauble' },
  { value: 'flat', label: 'Flat ornament' },
  { value: 'tree', label: 'Family tree' },
  // Laser Studio's two family ornaments (ported/): one name in the middle and the family round
  // the rim; the family's names crossed like a crossword.
  { value: 'ring', label: 'Family ring' },
  { value: 'crossword', label: 'Crossword' },
];
/** The kinds offered on the first screen. The Crossword is kept (its engine, a saved design opens
 *  and shows its own tile) but not offered for now. */
export const KIND_OFFERED = KIND_TILES.filter((t) => t.value !== 'crossword');

/** The styles offered, in tile order. The Lantern (ribs) waits for the geometry that makes it what
 *  its name says. The Sleigh bell is the Jingle bell: two halves screwed together, a ball inside
 *  (`geometry/jingle.ts`); the Open bell is the Bell with its mouth open. */
export const STYLE_TILES: { value: BodyStyle; label: string }[] = [
  { value: 'classic', label: 'Classic' },
  { value: 'drop', label: 'Drop' },
  { value: 'egg', label: 'Egg' },
  { value: 'onion', label: 'Onion' },
  { value: 'spindle', label: 'Spindle' },
  { value: 'bell', label: 'Bell' },
  { value: 'open-bell', label: 'Open bell' },
  { value: 'sleigh-bell', label: 'Jingle bell' },
  { value: 'snowman', label: 'Snowman' },
  { value: 'tree', label: 'Tree' },
  { value: 'icicle', label: 'Icicle' },
];

/** The patterns offered, in tile order: the ones that look clearly different, out of the relief
 *  core's gallery (its names; the engine keeps the rest). Smooth first, Custom last. The open
 *  cage ('cage', the Lattice) is hidden (Ian, fixes 1); the engine keeps it for later. */
const PATTERNS_OFFERED: ReliefPattern[] = ['smooth', 'ridges', 'twist', 'beads', 'flutes', 'lobes', 'chevron', 'knit', 'diamonds', 'honeycomb', 'custom'];
export const PATTERN_TILES: { value: ReliefPattern; label: string }[] = PATTERNS_OFFERED.map((value) => RELIEF_GALLERY.find((t) => t.value === value)!);

/** The line under the pattern tiles: what the one picked looks like. */
export const PATTERN_HINTS: Partial<Record<ReliefPattern, string>> = {
  smooth: 'Plain and smooth, so the words stand out on their own.',
  ridges: 'Flat-topped ridges with a gentle turn.',
  twist: 'Deep twisted ribs, crisp and bold.',
  beads: 'Strings of round beads from top to bottom.',
  flutes: 'Soft rounded grooves, like a classic glass bauble.',
  lobes: 'Wide, gently swelling lobes, like a melon.',
  chevron: 'Ribs that zig one way and zag back.',
  knit: 'Stitches like a cosy knitted jumper.',
  quilted: 'Padded diamonds, like a quilted coat.',
  cage: 'An open cage of crossing blades you can see through.',
  diamonds: 'Deep, sharp pyramids that catch the light.',
  honeycomb: 'Six-sided pockets, like a honeycomb.',
  custom: 'Your own rib: drag the dots to shape it.',
};

/** A pattern whose sliders mean something else than Depth, Count and Twist: the cage's depth is
 *  its blades' width, its count the blades each way. */
export const PATTERN_LABELS: Partial<Record<ReliefPattern, { depth?: string; count?: string; twist?: string }>> = {
  cage: { depth: 'Blade thickness', count: 'Blades each way' },
};

/** The custom pattern's rib: at most this many points, at least 3. */
export const RIB_POINTS = { min: 3, max: 9 } as const;

/** What the bauble hangs by, the Hanger stop's first tiles: a hanger that screws into the neck
 *  (`geometry/hanger.ts`); or the bauble ends in a finial printed in one piece with it
 *  (`geometry/tops.ts`), with a loop on it, or the Hole, a string hole through its knob. Only the
 *  screw-in has a second plate. */
export type HangerType = 'screw' | HangerTop | 'hole';
export const HANGER_TYPE_TILES: { value: HangerType; label: string }[] = [
  { value: 'screw', label: 'Screw-in' },
  { value: 'loop', label: 'Built-in loop' },
  { value: 'hole', label: 'Hole' },
];

/** The screw-in hanger's head, shown under Screw-in. */
export type HangerHead = ScrewHead;
export const HANGER_TILES: { value: HangerHead; label: string }[] = [
  { value: 'ring', label: 'Ring' },
  { value: 'star', label: 'Star' },
  { value: 'ball', label: 'Ball' },
  { value: 'cushion', label: 'Cushion' },
  { value: 'scalloped', label: 'Scalloped' },
  { value: 'bar', label: 'Bar' },
];

/** The head a style comes with: the Tree wears a star on top, the rest a ring. */
export const defaultHead = (style: BodyStyle): HangerHead => (style === 'tree' ? 'star' : 'ring');

/** The hanger types a style takes: a style that prints standing on its neck takes the screw-in
 *  only (nothing can stand on its neck's top). */
export const hangerTypesOf = (style: BodyStyle): HangerType[] => (printsOnNeck(style) ? ['screw'] : HANGER_TYPE_TILES.map((t) => t.value));

/** The thread's Fit: mm a side between the hanger's stub and the bauble's bore. Calculated, not
 *  printed yet: test plate A sets the real numbers. */
export type FitChoice = 'tighter' | 'standard' | 'looser';
export const FIT_MM: Record<FitChoice, number> = { tighter: 0.25, standard: 0.35, looser: 0.45 };

/** How the bauble prints: with an AMS (the words in their own colour, a change on every lettered
 *  layer), in one colour (the words the body's), or glue-in (the words, texts, symbols and logo as
 *  pieces of their own on a plate of their own, glued into slots in the body: `geometry/glue.ts`).
 *  The last two need no AMS. */
export type PrintMode = 'ams' | 'one' | 'glue';

/** The bauble's body in one colour, or in two: stripes that spiral from the foot to the shoulder
 *  (`geometry/stripes.ts`). Stripes change colour on every layer; the estimate says what that costs. */
export type BodyLook = 'plain' | 'stripes';
export const BODY_LOOK_TILES: { value: BodyLook; label: string }[] = [
  { value: 'plain', label: 'Plain' },
  { value: 'stripes', label: 'Stripes' },
];

/** A flat piece's colours are layers above its base, so a print pause can swap them. */
export type FlatPrint = 'ams' | 'swap';

/** A flat ornament's tile: one of the outlines, or Laser Studio's snowflake tag (ported/), which is
 *  a design of its own rather than an outline words are fitted to. */
export type FlatTileId = FlatShapeId | 'snowflake-tag';

/** The flat outlines, in tile order, three a row: the plain shapes for long words first, then
 *  baubles, stars and snow, trees and scenes, presents and things, and the figures. */
export const FLAT_SHAPE_TILES: { value: FlatTileId; label: string }[] = [
  { value: 'round', label: 'Round' },
  { value: 'scallop', label: 'Scalloped' },
  { value: 'heart', label: 'Heart' },
  { value: 'gift-tag', label: 'Gift tag' },
  { value: 'snowflake-tag', label: 'Snowflake tag' },
  { value: 'bauble', label: 'Bauble' },
  { value: 'teardrop', label: 'Teardrop' },
  { value: 'star', label: 'Star' },
  { value: 'north-star', label: 'North star' },
  { value: 'snowflake', label: 'Snowflake' },
  { value: 'snow-crystal', label: 'Snow crystal' },
  { value: 'tree', label: 'Tree' },
  { value: 'wreath', label: 'Wreath' },
  { value: 'forest', label: 'Forest' },
  { value: 'mountains', label: 'Mountains' },
  { value: 'village', label: 'Village' },
  { value: 'house', label: 'House' },
  { value: 'gift', label: 'Gift' },
  { value: 'bell', label: 'Bell' },
  { value: 'candy-cane', label: 'Candy cane' },
  { value: 'stocking', label: 'Stocking' },
  { value: 'mitten', label: 'Mitten' },
  { value: 'candle', label: 'Candle' },
  { value: 'snowman', label: 'Snowman' },
  { value: 'gingerbread', label: 'Gingerbread' },
  { value: 'penguin', label: 'Penguin' },
  { value: 'angel', label: 'Angel' },
];

/** The flat holders offered, as pictures (`geometry/holder.ts`): a loop welded on the edge, a
 *  loop standing on a tab, a hole through the shape. The spinner (a ring printed round the piece)
 *  is left out: its test plate came off the bed. Its geometry stays on the shelf, unused, for a
 *  redesign. */
export const FLAT_HANGER_TILES: { value: FlatHanger; label: string }[] = [
  { value: 'loop', label: 'Loop' },
  { value: 'tab', label: 'Tab' },
  { value: 'hole', label: 'Hole' },
];

/** The holder's numbers: the eye's size, how far round the edge a saved one rests from the
 *  shape's own hanging point (% of the way round, + to the right), and the most a drag moves it
 *  from there, mm. Holder.ts holds the same ranges. */
export const HOLDER_RANGE = {
  eyeMin: 3,
  eyeMax: 8,
  eyeDefault: 4,
  alongMin: -50,
  alongMax: 50,
  moveMax: 200,
} as const;

/** The kit's filament colours the defaults use. */
const RED = '#c8102e';
const WHITE = '#f7f7f5';
const BLACK = '#161616';
const GREEN = '#00ae42';

/** Gold is not in the kit's swatches; the hanger's default is. */
export const GOLD = '#c9a227';

/** Each outline's own colours: a candy cane is white with red stripes, a snowman white with a
 *  black face. A shape's colours follow it while the customer has not changed them. */
export const FLAT_LOOKS: Record<FlatTileId, { base: string; details: string; words: string }> = {
  // The tag has colours of its own (tagBaseColor, tagNameColor); these only let the outlines'
  // colours follow on through it.
  'snowflake-tag': { base: WHITE, details: RED, words: RED },
  round: { base: RED, details: WHITE, words: WHITE },
  star: { base: GOLD, details: WHITE, words: RED },
  scallop: { base: RED, details: WHITE, words: WHITE },
  heart: { base: RED, details: WHITE, words: WHITE },
  bauble: { base: RED, details: WHITE, words: WHITE },
  tree: { base: GREEN, details: WHITE, words: WHITE },
  snowflake: { base: WHITE, details: RED, words: RED },
  gift: { base: RED, details: GOLD, words: WHITE },
  bell: { base: GOLD, details: RED, words: RED },
  'candy-cane': { base: WHITE, details: RED, words: RED },
  snowman: { base: WHITE, details: BLACK, words: RED },
  // White words: the cuff gives way round them (Outline), and red ones vanish into the red under it.
  stocking: { base: RED, details: WHITE, words: WHITE },
  'gift-tag': { base: WHITE, details: GREEN, words: RED },
  teardrop: { base: GREEN, details: GOLD, words: WHITE },
  'north-star': { base: GOLD, details: WHITE, words: RED },
  'snow-crystal': { base: WHITE, details: RED, words: RED },
  wreath: { base: GREEN, details: RED, words: WHITE },
  forest: { base: GREEN, details: WHITE, words: WHITE },
  mountains: { base: BLACK, details: WHITE, words: WHITE },
  village: { base: RED, details: WHITE, words: WHITE },
  house: { base: RED, details: WHITE, words: WHITE },
  mitten: { base: RED, details: WHITE, words: WHITE },
  candle: { base: RED, details: GOLD, words: WHITE },
  gingerbread: { base: GOLD, details: WHITE, words: WHITE },
  penguin: { base: BLACK, details: WHITE, words: RED },
  angel: { base: WHITE, details: GOLD, words: RED },
};

/** The family on the first screen of the tree: eight names of mixed lengths, so it reads as a
 *  tree before anything is typed. */
export const DEFAULT_NAMES = ['Mia', 'Leo', 'Emma', 'Noah', 'Sophie', 'Oliver', 'Grandma', 'Grandpa'].join('\n');

/** Under the words and symbols: on a bauble the pattern runs on under them, or is smoothed into a
 *  patch they stand on; on a flat ornament the details run up to them, or give way to a smooth
 *  patch round them. The patch follows their outline ('flat', the Outline's saved id from before
 *  the plate, so templates, undo steps and links made then load as they were), or is a plate
 *  (`geometry/backdrop.ts`). One choice for both kinds. */
export type { Backdrop };
export const BACKDROP_TILES: { value: Backdrop; label: string }[] = [
  { value: 'pattern', label: 'Pattern' },
  { value: 'flat', label: 'Outline' },
  { value: 'plate', label: 'Plate' },
];

/** A symbol on a bauble, wrapped onto the surface as the words are. */
export interface BaubleSymbol {
  /** A `@vostok/symbols` id ("tabler:christmas-tree", "vostok:holly"…). */
  id: string;
  /** mm tall. */
  size: number;
  /** Degrees, counter-clockwise as you look at it. */
  rotate: number;
  /** Degrees round the body; 0 faces you, as the words' Around. */
  around: number;
  /** mm up the surface from where the words' Up / down 0 puts them. */
  upDown: number;
  /** Copies spaced evenly round the body, this one included: 1 is just this one. */
  repeat: number;
  /** Your logo only (id `logo:<key>`, `logo-item.ts`): printed inside out, and how closely a
   *  picture is followed, %. */
  invert?: boolean;
  detail?: number;
}

/** A symbol on a flat ornament, raised as the words are. */
export interface FlatSymbol {
  id: string;
  /** mm tall. */
  size: number;
  rotate: number;
  /** mm from the middle of the outline's box, +y up, as the ornament hangs. */
  x: number;
  y: number;
  /** Your logo only, as on a bauble. */
  invert?: boolean;
  detail?: number;
}

/** Where the customer put a flat ornament's words in the 2D view: the block's middle (mm from the
 *  outline's middle, +y up), its size against what the engine fitted, and its turn in degrees.
 *  Null: the engine places and sizes them. */
export interface FlatPlacement {
  x: number;
  y: number;
  scale: number;
  rotate: number;
}

/** A text the customer added on a flat ornament (Add text, under the words): a line of its own in
 *  the words' font and colour, placed, sized and turned in the 2D view or by its Lettering rows. */
export interface FlatText {
  /** As typed; an empty one prints nothing. */
  text: string;
  /** The capitals' height, mm. */
  size: number;
  /** Degrees, anticlockwise as you look at it. */
  rotate: number;
  /** Its letters' middle, mm from the middle of the outline's box, +y up. */
  x: number;
  y: number;
}

/** A text the customer added on a bauble (+ Add text, under the words): a line of its own in the
 *  words' font and colour, wrapped round the body as a symbol is, with its own place, size and turn. */
export interface BaubleText {
  /** As typed; an empty one prints nothing. */
  text: string;
  /** The capitals' height, mm. */
  size: number;
  /** Degrees, anticlockwise as you look at it. */
  rotate: number;
  /** Degrees round the body; 0 faces you, as the words' Around. */
  around: number;
  /** mm up the surface from where the words' Up / down 0 puts them. */
  upDown: number;
}

/** The flat kinds' ranges. */
export const FLAT_RANGE = {
  sizeMin: 30,
  sizeMax: 120,
  sizeDefault: 70,
  thicknessMin: 2,
  thicknessMax: 8,
  thicknessDefault: 3,
  /** A flat face has room for bigger letters than a bauble's band. */
  textMax: 30,
  textDefault: 12,
} as const;
/** Added texts: at most three (the clicker's lines), each up to 24 letters, its capitals from the
 *  least a bauble prints to the flat Text size's top; a new one asks for 8 mm. */
export const FLAT_TEXT = { max: 3, chars: 24, sizeMin: WRAP.capMin, sizeMax: FLAT_RANGE.textMax, sizeDefault: 8 } as const;
/** A bauble's added texts: as many and as long as the flat ornament's, their capitals up to the
 *  words' own Text size top. */
export const BAUBLE_TEXT = { ...FLAT_TEXT, sizeMax: 20 } as const;
/** The tree's width range: under 60 no list of names fits at 5 mm letters. */
export const TREE = { widthMin: 60, widthMax: 160, widthDefault: 90 } as const;

// ---- The designs ported from Laser Studio (ported/): the names tree, the name ring, the
// crossword and the snowflake tag. Their numbers are Laser Studio's, except where a nozzle needs
// more (the crossword's size: its board fills the window, and 110 mm is the least at which its four
// sample names' letters print under the family name's band).

/** The family tree's look: the ladder of rungs, or the names themselves stacked into the tree. */
export type TreeStyle = 'ladder' | 'names';
export const TREE_STYLE_TILES: { value: TreeStyle; label: string }[] = [
  { value: 'ladder', label: 'Ladder' },
  { value: 'names', label: 'Names' },
];
/** What tops the names tree. */
export const TREE_TOPPER_TILES: { value: TreeTopper; label: string }[] = [
  { value: 'star', label: 'Star' },
  { value: 'snowflake', label: 'Snowflake' },
  { value: 'angel', label: 'Angel' },
];
export const CROSSWORD_SHAPE_TILES: { value: CrosswordShape; label: string }[] = [
  { value: 'round', label: 'Round' },
  { value: 'square', label: 'Square' },
];
/** The snowflake tag's six snowflakes, in tile order. */
export const TAG_FLAKE_TILES: { value: FlakeId; label: string }[] = FLAKES.map((f) => ({ value: f.id, label: f.label }));
/** Sizes, mm. */
export const RING_RANGE = { sizeMin: 60, sizeMax: 140, sizeDefault: 90 } as const;
export const CROSSWORD_RANGE = { sizeMin: 60, sizeMax: 140, sizeDefault: 110, layoutMin: 1, layoutMax: 99 } as const;
export const TAG_RANGE = { widthMin: 40, widthMax: 60, widthDefault: 50, heightMin: 60, heightMax: 100, heightDefault: 80 } as const;
/** This year, from the device's clock: every default with a year in it takes it from here, so the
 *  app is right next December too. */
export const THIS_YEAR = String(new Date().getFullYear());

/** The words each design opens with (Laser Studio's samples, the Family ring's Ian's): `line1` is
 *  the ring's centre name, the crossword's family name and the tag's name; `names` one a line. */
export const PORTED_SAMPLES: Record<PortedDesign, { line1?: string; names?: string; year?: string }> = {
  'names-tree': { names: ['Ava', 'Noah', 'Harper', 'Alexander', 'Elsie'].join('\n'), year: THIS_YEAR },
  'name-ring': { line1: 'Smiths', names: ['Alex', 'Bob', 'Chad', 'David', 'Eliot'].join('\n') },
  crossword: { line1: 'The Millers', names: ['Sarah', 'Jordan', 'David', 'Chris'].join('\n'), year: THIS_YEAR },
  'snowflake-tag': { line1: 'Noelle' },
};

export interface OrnamentSettings {
  kind: OrnamentKind;
  // Shape
  style: BodyStyle;
  /** mm: across for a round style, foot to neck top for a tall one. */
  size: number;
  /** The customer's own outline ("Edit the curve"), or null for the style's. */
  curve: BodyCurve | null;
  // Pattern
  pattern: ReliefPattern;
  depth: number;
  count: number;
  /** Degrees over the height (the patterns that twist). */
  twist: number;
  /** The custom pattern's rib, drawn by the customer: [across 0..1, depth 0..1] points, and
   *  whether the drawing is a smooth curve (the profile editor's own value). */
  rib: { points: [number, number][]; round: boolean };
  /** The Round switch beside it; `rib.round` follows it (`showSettings`). */
  ribRound: boolean;
  // Words (typed on the right)
  /** The words as typed, on the customer's own lines: a line break is a new line. */
  line1: string;
  font: string;
  // Lettering
  /** Capital letters' height, mm. */
  textSize: number;
  /** mm the letters stand off the surface. */
  raise: number;
  /** % of the letter size, over the face's own (`spacingOf`): 0 sets it as it is meant to be. */
  letterSpacing: number;
  /** Baseline to baseline, % of the letter size. */
  lineSpacing: number;
  /** Degrees round the body; 0 faces you. */
  around: number;
  /** mm up the surface from the middle of the printable band. */
  upDown: number;
  /** Under the words and symbols, on a bauble and on a flat ornament alike. */
  backdrop: Backdrop;
  /** The plate's: mm past the words, and its corners, % of half its shorter side (0 square). */
  plateMargin: number;
  plateCorners: number;
  // Symbols
  /** The bauble's symbols, in the order they were added. */
  symbols: BaubleSymbol[];
  /** The flat ornament's symbols. */
  flatSymbols: FlatSymbol[];
  /** The Family ring's symbols, placed on it as the flat ornament's are. */
  ringSymbols: FlatSymbol[];
  /** The flat ornament's words where the customer put them, or null where the engine fits them. */
  flatWordsAt: FlatPlacement | null;
  /** The texts added on the flat ornament, in the order they were added (typed on the right). */
  flatTexts: FlatText[];
  /** The texts added on the bauble, in the order they were added (typed on the right). */
  baubleTexts: BaubleText[];
  // Hanger
  /** Screw-in, a top printed with the bauble, or the Hole. */
  hangerType: HangerType;
  /** The screw-in hanger's head and its Fit (Screw-in only). */
  hanger: HangerHead;
  fit: FitChoice;
  // Colors
  bodyColor: string;
  /** One colour, or stripes in `stripeColor` over `bodyColor`. */
  bodyLook: BodyLook;
  stripeColor: string;
  wordsColor: string;
  hangerColor: string;
  printMode: PrintMode;
  /** The symbols' colour (your logo's too), on every kind that takes symbols; empty: the words'
   *  colour, following it (`symbolsColourOf`). */
  symbolsColor: string;

  // ---- Flat ornament
  flatShape: FlatTileId;
  /** mm tall, without the loop. */
  flatSize: number;
  /** The flat ornament's capitals, mm: the most they get; long words are made smaller to fit. */
  flatTextSize: number;
  /** The base's thickness, mm: the flat ornament's and the tree's. */
  thickness: number;
  /** The flat ornament's and the tree's hanger. */
  flatHanger: FlatHanger;
  /** The holder's eye (a loop's, a tab's or the hole), mm across. */
  holeSize: number;
  /** Where the holder rests: % of the way round the edge from the shape's own hanging point, + to
   *  the right. No control sets it any more (the holder is dragged in the 2D view); a project
   *  saved with it still rests its holder there. */
  holderAlong: number;
  /** Where the customer dragged the holder's eye, mm from where it rests, +y up. 0, 0: it rests. */
  holderDx: number;
  holderDy: number;
  flatBaseColor: string;
  flatDetailsColor: string;
  flatWordsColor: string;
  /** The flat ornament's and the tree's: AMS, or one filament and a pause to swap it. */
  flatPrint: FlatPrint;

  // ---- Family tree (typed on the right)
  /** One name a line. */
  names: string;
  /** In the trunk; empty: no trunk. */
  year: string;
  /** mm across. */
  treeWidth: number;
  treeColor: string;
  namesColor: string;
  starColor: string;
  yearColor: string;

  // ---- Ported from Laser Studio (their words are line1, names and year)
  /** The family tree's look. */
  treeStyle: TreeStyle;
  /** The names tree's topper, and its face (bold condensed capitals). */
  treeTopper: TreeTopper;
  treeFont: string;
  /** The name ring: mm across, the centre name's face, and the backer's, frame's and name's
   *  colours. */
  ringSize: number;
  ringFont: string;
  ringBaseColor: string;
  ringFrameColor: string;
  ringNameColor: string;
  /** The crossword: round or square, mm across, which interlock of the names (1 up), the tiles'
   *  face (the year's too) and the family name's, and the backer's, frame's and tiles' colours. */
  crosswordShape: CrosswordShape;
  crosswordSize: number;
  crosswordLayout: number;
  crosswordFont: string;
  crosswordBandFont: string;
  crosswordBaseColor: string;
  crosswordFrameColor: string;
  crosswordTilesColor: string;
  /** The snowflake tag: its snowflake, its width and its height to the bottom edge (the flake
   *  hangs below), the name's face, and the tag's and the name's colours. */
  tagFlake: FlakeId;
  tagWidth: number;
  tagHeight: number;
  tagFont: string;
  tagBaseColor: string;
  tagNameColor: string;
}

/** The face on the first screen (Ian, fixes 1): Pacifico, a round script with Latin Extended. */
export const DEFAULT_FONT = 'pacifico';

/** The face each kind opens in while the customer has not picked one (it follows the kind as a flat
 *  outline's colours follow the outline): the bauble's script; a bold rounded face with Latin
 *  Extended on the flat pieces, whose thinnest stroke is 0.86 mm at 6 mm capitals. The ring, the
 *  crossword and the names tree have faces of their own. */
export const KIND_FONTS: Record<OrnamentKind, string> = {
  bauble: DEFAULT_FONT,
  flat: 'paytone-one',
  tree: 'paytone-one',
  ring: 'paytone-one',
  crossword: 'paytone-one',
};

/** The face this design opens in while the customer has not picked one: its kind's
 *  (`KIND_FONTS`), except the jingle bell, whose words have only its top half: Pacifico's hairlines
 *  print from 14.3 mm capitals, more than that half takes under 90 mm, so it opens in the bold
 *  face. A face that follows switches only while it is the one the design opened in. */
export function defaultFontOf(s: Pick<OrnamentSettings, 'kind' | 'style'>): string {
  return s.kind === 'bauble' && s.style === 'sleigh-bell' ? KIND_FONTS.flat : KIND_FONTS[s.kind];
}

/**
 * The letters' spacing as laid out, % of the letter size: Letter spacing 0 % is the face as it is
 * meant to be set. A script's letters join where the face draws them, and anything more opens the
 * joins into gaps (Pacifico's do at 4 %), so a script gets nothing added;
 * every other face keeps the 4 % more it has always been set with.
 */
export function spacingOf(s: Pick<OrnamentSettings, 'letterSpacing'>, font: string): number {
  return s.letterSpacing + (FONTS.find((f) => f.id === font)?.category === 'Script' ? 0 : 4);
}

/** The bauble's three sizes, picked above its Size slider: mm across a round style, foot to top
 *  for a tall one (`BODY_STYLE_SIZE`), as the slider counts. Any other size is the slider's. */
export const BAUBLE_SIZES = [
  { value: 'small', label: 'Small', size: 50 },
  { value: 'normal', label: 'Normal', size: 65 },
  { value: 'big', label: 'Big', size: 75 },
] as const;
export type BaubleSizePick = (typeof BAUBLE_SIZES)[number]['value'];

export const DEFAULT_SETTINGS: OrnamentSettings = {
  kind: 'bauble',
  style: 'classic',
  // A bauble opens Small.
  size: BAUBLE_SIZES[0].size,
  curve: null,
  // The first screen (Ian, fixes 1): a round bauble, Twist, "John" in Pacifico on a smooth patch.
  pattern: 'twist',
  depth: RELIEF_DEFAULTS.twist.depth,
  count: RELIEF_DEFAULTS.twist.count,
  twist: RELIEF_DEFAULTS.twist.twist,
  rib: { points: RELIEF_PROFILES.custom.points.map(([u, d]) => [u, d] as [number, number]), round: RELIEF_PROFILES.custom.round ?? false },
  ribRound: RELIEF_PROFILES.custom.round ?? false,
  line1: 'John',
  font: DEFAULT_FONT,
  // The most the capitals get: the engine fits the words to the front (prepare.ts).
  textSize: 20,
  raise: 0.8,
  // The face's own spacing (`spacingOf`).
  letterSpacing: 0,
  lineSpacing: 150,
  around: 0,
  upDown: 0,
  backdrop: 'flat',
  plateMargin: PLATE.marginDefault,
  plateCorners: PLATE.cornersDefault,
  symbols: [],
  flatSymbols: [],
  ringSymbols: [],
  flatWordsAt: null,
  flatTexts: [],
  baubleTexts: [],
  hangerType: 'screw',
  hanger: 'ring',
  fit: 'standard',
  bodyColor: '#c8102e',
  bodyLook: 'plain',
  stripeColor: WHITE,
  wordsColor: '#f7f7f5',
  hangerColor: GOLD,
  printMode: 'ams',
  symbolsColor: '',

  // The flat ornament opens on the Snow crystal (Ian, fixes 1), its words its own ("Alex",
  // flat-samples.ts) and its colours its own.
  flatShape: 'snow-crystal',
  flatSize: FLAT_RANGE.sizeDefault,
  flatTextSize: FLAT_RANGE.textDefault,
  thickness: FLAT_RANGE.thicknessDefault,
  flatHanger: 'loop',
  holeSize: HOLDER_RANGE.eyeDefault,
  holderAlong: 0,
  holderDx: 0,
  holderDy: 0,
  flatBaseColor: FLAT_LOOKS['snow-crystal'].base,
  flatDetailsColor: FLAT_LOOKS['snow-crystal'].details,
  flatWordsColor: FLAT_LOOKS['snow-crystal'].words,
  flatPrint: 'ams',

  names: DEFAULT_NAMES,
  year: THIS_YEAR,
  treeWidth: TREE.widthDefault,
  treeColor: GREEN,
  namesColor: WHITE,
  starColor: GOLD,
  yearColor: WHITE,

  // The names stacked into the tree is the stock family tree (Ian, fixes 1).
  treeStyle: 'names',
  treeTopper: 'star',
  treeFont: 'anton',
  ringSize: RING_RANGE.sizeDefault,
  ringFont: 'pacifico',
  ringBaseColor: RED,
  ringFrameColor: WHITE,
  ringNameColor: WHITE,
  crosswordShape: 'round',
  crosswordSize: CROSSWORD_RANGE.sizeDefault,
  crosswordLayout: 1,
  // Laser Studio's Arvo and Great Vibes draw strokes and gaps too fine for a nozzle at a tile's
  // size: a heavy rounded face and a heavy script print there.
  crosswordFont: 'paytone-one',
  crosswordBandFont: 'yellowtail',
  crosswordBaseColor: GREEN,
  crosswordFrameColor: WHITE,
  crosswordTilesColor: WHITE,
  tagFlake: 'classic',
  tagWidth: TAG_RANGE.widthDefault,
  tagHeight: TAG_RANGE.heightDefault,
  // Laser Studio's Sacramento is a hairline script: printed, it needs 19 mm capitals.
  tagFont: 'yellowtail',
  tagBaseColor: WHITE,
  tagNameColor: RED,
};

/** The outlines that carry second-colour details (a ribbon, stripes, a face). The blanks' marks
 *  are laser hairlines, so they carry none here. */
export const FLAT_DETAILED: ReadonlySet<FlatTileId> = new Set<FlatTileId>([
  'gift-tag', 'teardrop', 'north-star', 'snow-crystal', 'wreath', 'forest', 'mountains', 'village', 'house',
  'gift', 'bell', 'candy-cane', 'stocking', 'mitten', 'candle', 'snowman', 'gingerbread', 'penguin', 'angel',
]);

/**
 * The colour each part of a flat ornament prints in. With a manual swap there is one filament
 * above the base, so the details take the words' colour (the details' own when there are no
 * words); the base is always its own.
 */
export function flatColours(s: OrnamentSettings): { base: string; details: string; words: string } {
  if (s.flatPrint === 'ams') return { base: s.flatBaseColor, details: s.flatDetailsColor, words: s.flatWordsColor };
  const second = linesOf(s).length > 0 || textsTyped(s) ? s.flatWordsColor : s.flatDetailsColor;
  return { base: s.flatBaseColor, details: second, words: second };
}

/** The tree's colours: with a manual swap, the star and the year take the names' colour. */
export function treeColours(s: OrnamentSettings): { base: string; names: string; star: string; year: string } {
  if (s.flatPrint === 'ams') return { base: s.treeColor, names: s.namesColor, star: s.starColor, year: s.yearColor };
  return { base: s.treeColor, names: s.namesColor, star: s.namesColor, year: s.namesColor };
}

/** The names to print, top to bottom as typed: blank lines left out, NFC. */
export function namesOf(s: OrnamentSettings): string[] {
  return s.names
    .split(/\r?\n/)
    .map((l) => l.normalize('NFC').trim())
    .filter((l) => l.length > 0);
}

/** The words to print, top line first, on the lines the customer typed (a line break is a new line,
 *  "Hello world" stays one): empty lines left out, NFC so "ü" typed two ways is one letter. */
export function linesOf(s: OrnamentSettings): string[] {
  return s.line1
    .split(/\r?\n/)
    .map((l) => l.normalize('NFC').trim())
    .filter((l) => l.length > 0);
}

/** The words on one line, for a design that writes one name (the Family ring's middle, the
 *  crossword's family name, the snowflake tag's name): the typed lines joined by a space. */
export function oneLineOf(s: OrnamentSettings): string {
  return linesOf(s).join(' ');
}

/** Whether any added text has letters to print (a flat ornament's; the other kinds keep none). */
export function textsTyped(s: OrnamentSettings): boolean {
  return s.flatTexts.some((t) => t.text.trim().length > 0);
}

/** Whether the words print as their own part: not in One colour mode, and not when they are the
 *  body's colour (the same colour never costs a change). */
export function wordsApart(s: OrnamentSettings): boolean {
  return s.printMode === 'ams' && s.wordsColor.toLowerCase() !== s.bodyColor.toLowerCase();
}

/** What is under the words as it is built: glue-in pieces always stand on smooth ground (their
 *  slots need the patch), so "Pattern" is the Outline there. */
export function backdropOf(s: Pick<OrnamentSettings, 'backdrop' | 'printMode'>): Backdrop {
  return s.printMode === 'glue' && s.backdrop === 'pattern' ? 'flat' : s.backdrop;
}

/** Whether a top printed with the bauble (the Built-in loop) is its own part in the hanger's
 *  colour, one change at the finial's seam: as the words, not in One colour mode and not when it is
 *  the body's colour. */
export function topApart(s: OrnamentSettings): boolean {
  return s.printMode === 'ams' && s.hangerColor.toLowerCase() !== s.bodyColor.toLowerCase();
}

const HEX = /^#[0-9a-f]{6}$/i;
const COLOR_KEYS = [
  'bodyColor', 'stripeColor', 'wordsColor', 'hangerColor',
  'flatBaseColor', 'flatDetailsColor', 'flatWordsColor',
  'treeColor', 'namesColor', 'starColor', 'yearColor',
  'ringBaseColor', 'ringFrameColor', 'ringNameColor',
  'crosswordBaseColor', 'crosswordFrameColor', 'crosswordTilesColor',
  'tagBaseColor', 'tagNameColor',
] as const;

/** A drawn rib as saved, or null when it is not one: 3 to 9 points of two numbers, across rising
 *  from 0 to 1, depths 0..1, the two ends at one depth. */
function coerceRib(v: unknown): [number, number][] | null {
  if (!Array.isArray(v) || v.length < RIB_POINTS.min || v.length > RIB_POINTS.max) return null;
  const pts: [number, number][] = [];
  for (const p of v) {
    if (!Array.isArray(p) || p.length !== 2 || !p.every((x) => typeof x === 'number' && isFinite(x))) return null;
    pts.push([Math.min(1, Math.max(0, p[0] as number)), Math.min(1, Math.max(0, p[1] as number))]);
  }
  for (let i = 1; i < pts.length; i++) if (!(pts[i]![0] > pts[i - 1]![0])) return null;
  pts[0]![0] = 0;
  pts[pts.length - 1]![0] = 1;
  pts[pts.length - 1]![1] = pts[0]![1];
  return pts;
}

/** Saved added texts, at most `FLAT_TEXT.max`: each kept only with its words as a string (cut to
 *  `FLAT_TEXT.chars` letters; empty is fine, it is a field not yet typed in) and its size, turn and
 *  place as finite numbers, the size and turn held to their rows' ranges and the place to the
 *  biggest ornament's reach. */
function coerceTexts(v: unknown): FlatText[] {
  if (!Array.isArray(v)) return [];
  const clampTo = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
  const reach = FLAT_RANGE.sizeMax;
  const out: FlatText[] = [];
  for (const item of v) {
    if (out.length >= FLAT_TEXT.max) break;
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const n = [o.size, o.rotate, o.x, o.y];
    if (typeof o.text !== 'string' || !n.every((x) => typeof x === 'number' && isFinite(x))) continue;
    const [size, rotate, x, y] = n as number[];
    out.push({
      text: Array.from(o.text).slice(0, FLAT_TEXT.chars).join(''),
      size: clampTo(size!, FLAT_TEXT.sizeMin, FLAT_TEXT.sizeMax),
      rotate: clampTo(rotate!, -180, 180),
      x: clampTo(x!, -reach, reach),
      y: clampTo(y!, -reach, reach),
    });
  }
  return out;
}

/** Saved bauble texts, as `coerceTexts` holds the flat ones: at most `BAUBLE_TEXT.max`, each with
 *  its words cut to `BAUBLE_TEXT.chars` letters and its numbers held to their rows' ranges. */
function coerceBaubleTexts(v: unknown): BaubleText[] {
  if (!Array.isArray(v)) return [];
  const clampTo = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
  const out: BaubleText[] = [];
  for (const item of v) {
    if (out.length >= BAUBLE_TEXT.max) break;
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const n = [o.size, o.rotate, o.around, o.upDown];
    if (typeof o.text !== 'string' || !n.every((x) => typeof x === 'number' && isFinite(x))) continue;
    const [size, rotate, around, upDown] = n as number[];
    out.push({
      text: Array.from(o.text).slice(0, BAUBLE_TEXT.chars).join(''),
      size: clampTo(size!, BAUBLE_TEXT.sizeMin, BAUBLE_TEXT.sizeMax),
      rotate: clampTo(rotate!, -180, 180),
      around: clampTo(around!, -180, 180),
      upDown: clampTo(upDown!, -30, 30),
    });
  }
  return out;
}

/** A saved list of plain records, each kept only when every named string and number is there and
 *  sane; at most 24. `extra` adds what a record of one sort keeps besides (a logo's own look). */
function coerceList(v: unknown, strings: string[], numbers: string[], extra?: (o: Record<string, unknown>) => object): Record<string, string | number>[] {
  if (!Array.isArray(v)) return [];
  const out: Record<string, string | number>[] = [];
  for (const item of v.slice(0, 24)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (!strings.every((k) => typeof o[k] === 'string' && (o[k] as string).length > 0 && (o[k] as string).length < 120)) continue;
    if (!numbers.every((k) => typeof o[k] === 'number' && isFinite(o[k] as number))) continue;
    const rec: Record<string, string | number> = {};
    for (const k of [...strings, ...numbers]) rec[k] = o[k] as string | number;
    out.push(extra ? { ...rec, ...extra(o) } : rec);
  }
  return out;
}

/** A logo item keeps its Invert and Detail, held to their rows (`logo-item.ts`); its picture is
 *  not in the settings, so a key nothing brought in stays, and builds without it. */
const logoFields = (o: Record<string, unknown>): object => (typeof o.id === 'string' && isLogoId(o.id) ? logoLook(o) : {});

/** Merge saved settings (an undo step today, a project file later) over the defaults, dropping
 *  anything unrecognised or of the wrong type. Ranges are the controls' to clamp
 *  (`syncControls`); the choices with no range are checked here. */
export function coerceSettings(raw: unknown): OrnamentSettings {
  const out = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return out;
  const set = out as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(k in out)) continue;
    const current = set[k];
    if (typeof current === 'number' && typeof v === 'number' && isFinite(v)) set[k] = v;
    else if (typeof current === 'boolean' && typeof v === 'boolean') set[k] = v;
    else if (typeof current === 'string' && typeof v === 'string') set[k] = v;
  }
  if (!STYLE_TILES.some((x) => x.value === out.style)) out.style = DEFAULT_SETTINGS.style;
  if (!PATTERN_TILES.some((x) => x.value === out.pattern)) out.pattern = DEFAULT_SETTINGS.pattern;
  out.curve = cleanCurve((raw as Record<string, unknown>).curve);
  const rib = coerceRib(((raw as Record<string, unknown>).rib as { points?: unknown } | undefined)?.points);
  out.rib = { points: rib ?? DEFAULT_SETTINGS.rib.points.map(([u, d]) => [u, d] as [number, number]), round: out.ribRound };
  if (!BACKDROP_TILES.some((x) => x.value === out.backdrop)) out.backdrop = DEFAULT_SETTINGS.backdrop;
  // The plate's numbers are read even while its sliders are hidden: held to their ranges here.
  ({ margin: out.plateMargin, corners: out.plateCorners } = cleanPlate({ margin: out.plateMargin, corners: out.plateCorners }));
  const r = raw as Record<string, unknown>;
  out.symbols = coerceList(r.symbols, ['id'], ['size', 'rotate', 'around', 'upDown', 'repeat'], logoFields) as unknown as BaubleSymbol[];
  for (const s of out.symbols) s.repeat = Math.max(1, Math.min(12, Math.round(s.repeat)));
  out.flatSymbols = coerceList(r.flatSymbols, ['id'], ['size', 'rotate', 'x', 'y'], logoFields) as unknown as FlatSymbol[];
  out.ringSymbols = coerceList(r.ringSymbols, ['id'], ['size', 'rotate', 'x', 'y'], logoFields) as unknown as FlatSymbol[];
  // The holder's place has no slider to hold it to a range: held here. The drag is held to what
  // prints by the engine (`holderCentre`); this only keeps a hand-edited file sane.
  out.holderAlong = Math.max(HOLDER_RANGE.alongMin, Math.min(HOLDER_RANGE.alongMax, out.holderAlong));
  out.holderDx = Math.max(-HOLDER_RANGE.moveMax, Math.min(HOLDER_RANGE.moveMax, out.holderDx));
  out.holderDy = Math.max(-HOLDER_RANGE.moveMax, Math.min(HOLDER_RANGE.moveMax, out.holderDy));
  out.flatWordsAt = coerceList([r.flatWordsAt], [], ['x', 'y', 'scale', 'rotate'])[0] as unknown as FlatPlacement | undefined ?? null;
  out.flatTexts = coerceTexts(r.flatTexts);
  out.baubleTexts = coerceBaubleTexts(r.baubleTexts);
  // Before the words were typed on lines of their own, "Add a line" kept a second line apart: it
  // loads as the second line of the words, which is how it printed.
  if (r.twoLines === true && typeof r.line2 === 'string' && r.line2.trim()) out.line1 = out.line1.trim() ? `${out.line1}\n${r.line2}` : r.line2;
  // Before the types, the Hole was a head: an old `hanger: 'hole'` loads as the Hole type.
  if ((raw as Record<string, unknown>).hanger === 'hole' && !('hangerType' in (raw as object))) out.hangerType = 'hole';
  // Round 4's Ribbon slot and Hook eye are gone: they load as the Built-in loop, the top nearest them.
  if ((out.hangerType as string) === 'slot' || (out.hangerType as string) === 'eye') out.hangerType = 'loop';
  if (!hangerTypesOf(out.style).includes(out.hangerType)) out.hangerType = DEFAULT_SETTINGS.hangerType;
  if (!HANGER_TILES.some((x) => x.value === out.hanger)) out.hanger = defaultHead(out.style);
  if (!(out.fit in FIT_MM)) out.fit = DEFAULT_SETTINGS.fit;
  if (out.printMode !== 'ams' && out.printMode !== 'one' && out.printMode !== 'glue') out.printMode = DEFAULT_SETTINGS.printMode;
  if (!BODY_LOOK_TILES.some((x) => x.value === out.bodyLook)) out.bodyLook = DEFAULT_SETTINGS.bodyLook;
  if (!KIND_TILES.some((x) => x.value === out.kind)) out.kind = DEFAULT_SETTINGS.kind;
  if (!FLAT_SHAPE_TILES.some((x) => x.value === out.flatShape)) out.flatShape = DEFAULT_SETTINGS.flatShape;
  if (!FLAT_HANGER_TILES.some((x) => x.value === out.flatHanger)) out.flatHanger = DEFAULT_SETTINGS.flatHanger;
  if (out.flatPrint !== 'ams' && out.flatPrint !== 'swap') out.flatPrint = DEFAULT_SETTINGS.flatPrint;
  for (const k of COLOR_KEYS) if (!HEX.test(out[k])) out[k] = DEFAULT_SETTINGS[k];
  if (out.symbolsColor && !HEX.test(out.symbolsColor)) out.symbolsColor = '';
  if (!FONTS.some((f) => f.id === out.font)) out.font = DEFAULT_SETTINGS.font;
  coercePorted(out);
  return out;
}

/** The ported designs' choices with no range, checked; their faces in the library. */
function coercePorted(out: OrnamentSettings) {
  if (!TREE_STYLE_TILES.some((x) => x.value === out.treeStyle)) out.treeStyle = DEFAULT_SETTINGS.treeStyle;
  if (!TREE_TOPPER_TILES.some((x) => x.value === out.treeTopper)) out.treeTopper = DEFAULT_SETTINGS.treeTopper;
  if (!CROSSWORD_SHAPE_TILES.some((x) => x.value === out.crosswordShape)) out.crosswordShape = DEFAULT_SETTINGS.crosswordShape;
  if (!TAG_FLAKE_TILES.some((x) => x.value === out.tagFlake)) out.tagFlake = DEFAULT_SETTINGS.tagFlake;
  out.crosswordLayout = Math.max(CROSSWORD_RANGE.layoutMin, Math.min(CROSSWORD_RANGE.layoutMax, Math.round(out.crosswordLayout)));
  for (const k of ['treeFont', 'ringFont', 'crosswordFont', 'crosswordBandFont', 'tagFont'] as const) {
    if (!FONTS.some((f) => f.id === out[k])) out[k] = DEFAULT_SETTINGS[k];
  }
}

/** Which list holds the symbols placed flat and moved in the 2D view, for the kind on screen: the
 *  flat ornament's or the Family ring's; null for a kind that has none placed so (the bauble's go
 *  round it, the others take none). The snowflake tag lays itself out: none. */
export function flatSymbolsKey(s: Pick<OrnamentSettings, 'kind' | 'flatShape'>): 'flatSymbols' | 'ringSymbols' | null {
  if (s.kind === 'ring') return 'ringSymbols';
  return s.kind === 'flat' && s.flatShape !== 'snowflake-tag' ? 'flatSymbols' : null;
}

/**
 * The colour the symbols (your logo too) print in on the kind on screen: their own once picked,
 * else the words' (the Family ring's name's). Where the print allows only the words' filament
 * above the base (a manual swap, a glue-in plate) they take it; in One colour, the body's.
 */
export function symbolsColourOf(s: OrnamentSettings): string {
  if (s.kind === 'flat') return s.flatPrint === 'ams' ? s.symbolsColor || s.flatWordsColor : flatColours(s).words;
  if (s.kind === 'ring') return s.flatPrint === 'ams' ? s.symbolsColor || s.ringNameColor : ringColours(s).name;
  if (s.printMode === 'one') return s.bodyColor;
  return s.printMode === 'ams' ? s.symbolsColor || s.wordsColor : s.wordsColor;
}

/** Whether a Symbols colour can be picked here: the symbols can print in a filament of their own. */
export function symbolsColourShown(s: OrnamentSettings): boolean {
  return s.kind === 'flat' ? s.flatPrint === 'ams' : s.kind === 'ring' ? s.flatPrint === 'ams' : s.kind === 'bauble' && s.printMode === 'ams';
}

/** The name ring's colours: with a manual swap, the name takes the frame's. */
export function ringColours(s: OrnamentSettings): { base: string; frame: string; name: string } {
  return { base: s.ringBaseColor, frame: s.ringFrameColor, name: s.flatPrint === 'ams' ? s.ringNameColor : s.ringFrameColor };
}

/** The crossword's colours: with a manual swap, the tiles take the frame's. */
export function crosswordColours(s: OrnamentSettings): { base: string; frame: string; tiles: string } {
  return { base: s.crosswordBaseColor, frame: s.crosswordFrameColor, tiles: s.flatPrint === 'ams' ? s.crosswordTilesColor : s.crosswordFrameColor };
}

/** The snowflake tag's colours. */
export function tagColours(s: OrnamentSettings): { base: string; name: string } {
  return { base: s.tagBaseColor, name: s.tagNameColor };
}
