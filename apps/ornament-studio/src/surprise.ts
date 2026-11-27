// Surprise me: another look for what is on screen, drawn from combinations that read well (the
// words in strong contrast with what they stand on). One press changes the look of the kind on
// screen and nothing the customer typed or set:
//
//   bauble            style, pattern (at its own good numbers), hanger type and top, colours
//   flat ornament     outline (in its own colours), or the snowflake tag's snowflake
//   family tree       style, what tops it, colours
//   Family ring       colours
//   crossword         round or square, colours
//
// Never the kind, the words, the names or the year (samples too), the symbols, a logo, the sizes,
// the face the customer picked or how it prints. The changes go through the same rules as the
// controls (a style brings its head and its face, a pattern its numbers, a design its holder:
// `followDesignState`), so a surprise is a look the customer could have clicked to.
//
// No DOM: main.ts checks each draw before showing it, and the node tests draw thousands.
import { RELIEF_DEFAULTS, type BodyStyle, type ReliefPattern } from '@vostok/turned';
import {
  CROSSWORD_SHAPE_TILES,
  FLAT_LOOKS,
  FLAT_SHAPE_TILES,
  GOLD,
  HANGER_TILES,
  PATTERN_TILES,
  STYLE_TILES,
  TAG_FLAKE_TILES,
  TREE_STYLE_TILES,
  TREE_TOPPER_TILES,
  defaultFontOf,
  defaultHead,
  hangerTypesOf,
  type OrnamentSettings,
} from './state';
import { followDesignState } from './openings';

type Rand = () => number;
const pick = <T>(rand: Rand, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(rand() * list.length))]!;

// The kit's filament colours, and the gold this app adds.
const WHITE = '#f7f7f5';
const BLACK = '#161616';
const SILVER = '#cfd0d2';
const RED = '#c8102e';
const GREEN = '#00ae42';
const BLUE = '#0a5cd5';
const PURPLE = '#8e44ad';
const PINK = '#e6398b';

/** A bauble's body, words and hanger: light on dark or dark on light, never two mid tones. */
const BAUBLE_COLOURS: readonly [string, string, string][] = [
  [RED, WHITE, GOLD],
  [GREEN, WHITE, GOLD],
  [WHITE, RED, GOLD],
  [WHITE, GREEN, GOLD],
  [BLUE, WHITE, SILVER],
  [BLACK, GOLD, GOLD],
  [RED, GOLD, GOLD],
  [SILVER, RED, SILVER],
  [PURPLE, WHITE, SILVER],
  [PINK, WHITE, SILVER],
  [WHITE, BLUE, SILVER],
  [GOLD, RED, GOLD],
];

/** The flat kinds' base, frame or rim, and the names or tiles on it. */
const FLAT_COLOURS: readonly [string, string][] = [
  [RED, WHITE],
  [GREEN, WHITE],
  [WHITE, RED],
  [WHITE, GREEN],
  [BLUE, WHITE],
  [BLACK, GOLD],
  [RED, GOLD],
  [GREEN, GOLD],
];

/** The family tree's tree, names, star and year. */
const TREE_COLOURS: readonly [string, string, string, string][] = [
  [GREEN, WHITE, GOLD, WHITE],
  [RED, WHITE, GOLD, WHITE],
  [WHITE, GREEN, GOLD, GREEN],
  [GREEN, GOLD, GOLD, GOLD],
  [BLUE, WHITE, SILVER, WHITE],
  [WHITE, RED, GOLD, RED],
];

/** The patterns a surprise draws from: every tile but the customer's own rib. */
const DRAWN_PATTERNS: ReliefPattern[] = PATTERN_TILES.map((t) => t.value).filter((p) => p !== 'custom');
const STYLES: BodyStyle[] = STYLE_TILES.map((t) => t.value);

/** What a press may change, as it is now: two looks with the same key are the same surprise. */
export function lookKey(s: OrnamentSettings): string {
  switch (s.kind) {
    case 'bauble':
      return [s.style, s.pattern, s.hangerType, s.hanger, s.bodyColor, s.wordsColor, s.hangerColor].join('|');
    case 'flat':
      return [s.flatShape, s.tagFlake, s.flatBaseColor, s.tagBaseColor].join('|');
    case 'tree':
      return [s.treeStyle, s.treeTopper, s.treeColor, s.namesColor].join('|');
    case 'ring':
      return [s.ringBaseColor, s.ringFrameColor].join('|');
    case 'crossword':
      return [s.crosswordShape, s.crosswordBaseColor, s.crosswordFrameColor].join('|');
  }
}

/**
 * Another look for the kind on screen, as a new settings object (`s` is left as it was). Draws
 * again, a few times, while it comes out the same as the look on screen.
 */
export function surpriseState(s: OrnamentSettings, rand: Rand = Math.random): OrnamentSettings {
  const key = lookKey(s);
  let next = draw(s, rand);
  for (let i = 0; i < 8 && lookKey(next) === key; i++) next = draw(s, rand);
  // The words, the names and the year stay exactly as they are, samples too: a design's samples
  // follow it on a click (`followDesignState`), never on a surprise.
  return { ...next, line1: s.line1, names: s.names, year: s.year };
}

function draw(was: OrnamentSettings, rand: Rand): OrnamentSettings {
  const s: OrnamentSettings = { ...was };
  switch (s.kind) {
    case 'bauble': {
      const style = pick(rand, STYLES);
      // As `chooseStyle`: the face follows the style while it is the design's own; a drawn outline
      // gives way to the style's.
      const faceWas = defaultFontOf(s);
      s.style = style;
      if (was.font === faceWas) s.font = defaultFontOf(s);
      s.curve = null;
      // As `choosePattern`: a pattern at its own good numbers.
      const pattern = pick(rand, DRAWN_PATTERNS);
      s.pattern = pattern;
      s.depth = RELIEF_DEFAULTS[pattern].depth;
      s.count = RELIEF_DEFAULTS[pattern].count;
      s.twist = RELIEF_DEFAULTS[pattern].twist;
      s.hangerType = pick(rand, hangerTypesOf(style));
      // The screw-in's top: the style's own half the time (the Tree's star), any other else.
      s.hanger = rand() < 0.5 ? defaultHead(style) : pick(rand, HANGER_TILES.map((t) => t.value));
      [s.bodyColor, s.wordsColor, s.hangerColor] = pick(rand, BAUBLE_COLOURS);
      return s;
    }
    case 'flat': {
      // Another outline in its own colours, or, a third of the time on the snowflake tag, another
      // snowflake on it.
      if (s.flatShape === 'snowflake-tag' && rand() < 1 / 3) {
        s.tagFlake = pick(rand, TAG_FLAKE_TILES.map((t) => t.value).filter((v) => v !== s.tagFlake));
        [s.tagBaseColor, s.tagNameColor] = pick(rand, FLAT_COLOURS);
        return s;
      }
      const shape = pick(rand, FLAT_SHAPE_TILES.map((t) => t.value).filter((v) => v !== s.flatShape));
      s.flatShape = shape;
      s.flatWordsAt = null;
      const look = FLAT_LOOKS[shape];
      s.flatBaseColor = look.base;
      s.flatDetailsColor = look.details;
      s.flatWordsColor = look.words;
      if (shape === 'snowflake-tag') {
        s.tagFlake = pick(rand, TAG_FLAKE_TILES.map((t) => t.value));
        [s.tagBaseColor, s.tagNameColor] = pick(rand, FLAT_COLOURS);
      }
      followDesignState(s, was);
      return s;
    }
    case 'tree': {
      s.treeStyle = pick(rand, TREE_STYLE_TILES.map((t) => t.value));
      s.treeTopper = pick(rand, TREE_TOPPER_TILES.map((t) => t.value));
      [s.treeColor, s.namesColor, s.starColor, s.yearColor] = pick(rand, TREE_COLOURS);
      followDesignState(s, was);
      return s;
    }
    case 'ring': {
      [s.ringBaseColor, s.ringFrameColor] = pick(rand, FLAT_COLOURS);
      s.ringNameColor = s.ringFrameColor;
      return s;
    }
    case 'crossword': {
      s.crosswordShape = pick(rand, CROSSWORD_SHAPE_TILES.map((t) => t.value));
      [s.crosswordBaseColor, s.crosswordFrameColor] = pick(rand, FLAT_COLOURS);
      s.crosswordTilesColor = s.crosswordFrameColor;
      return s;
    }
  }
}
