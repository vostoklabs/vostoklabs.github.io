// What the screen asks the worker for a flat ornament or a family tree, and what comes back. Both
// kinds print the same way: a base slab `thickness` mm thick lying face up on the plate, and the
// raised parts (words, the shape's details, the tree's names, star and year) standing `raise` mm
// on top of it, so every colour above the base is a layer and a print pause can swap it.
import type { Diagnostic } from '@vostok/ui-kit';
import type { FamilyTreeLayout } from '@vostok/laser/family-tree';
import type { ChristmasShapeId } from '@vostok/laser/christmas-shapes';
import type { Pt, Shapes } from '@vostok/shapes';
import type { LaidLine } from '../words';
import type { MeshOut } from './build';
import type { Backdrop, PlateShape } from './backdrop';

/** The flat outlines offered: the shelf's blanks, and every Christmas outline (gift, wreath,
 *  penguin, forest…). The tiles' order is `FLAT_SHAPE_TILES`. */
export type FlatShapeId = 'round' | 'star' | 'scallop' | 'heart' | 'bauble' | 'tree' | 'snowflake' | ChristmasShapeId;

/** How it hangs: a loop welded on its edge, a tab standing the loop clear of the edge, a hole
 *  through the shape with its own border (`geometry/holder.ts`), or spun inside a ring printed
 *  round it (hidden: its test plate came off the bed). */
export type FlatHanger = 'loop' | 'tab' | 'hole' | 'spinner';

/** Where the holder goes and how big its eye is. Absent: a Ø 4 eye at the shape's own hanging
 *  point. */
export interface HolderPlace {
  /** The eye's diameter, mm. */
  eye: number;
  /** % of the way round the outline from the hanging point; + goes right across the top (a place
   *  saved before the holder was dragged). */
  along: number;
  /** Where the customer dragged the eye, mm from where it rests (`FlatDesign.holder.rest`).
   *  Absent or 0, 0: it rests. */
  moved?: Pt;
}

/** Under the words and symbols: the details run up to them, or give way to a smooth patch that
 *  follows them ('flat') or to plates (`backdrop.ts`). */
export type FlatBackdrop = Backdrop;

/** A symbol on a flat ornament, as the worker gets it: its drawing and where it goes. */
export interface FlatSymbolIn {
  /** The library id (`@vostok/symbols`), for the 2D view. */
  id: string;
  /** Its drawing, centred, longest side 1, y up (`symbolShapes(id)`). */
  shapes: Shapes;
  /** mm tall. */
  size: number;
  /** Degrees, anticlockwise as you look at it. */
  rotate: number;
  /** Its middle, mm from the outline's middle, +y up. */
  x: number;
  y: number;
  /** Your logo: its parts closer than this, mm, are joined first (`logo.ts`). */
  gap?: number;
}

/** A text the customer added, as the worker gets it: its one line laid out on the main thread, and
 *  where it goes. */
export interface FlatTextIn {
  /** Which of the settings' texts it is (an empty one is not sent), for its warnings and the 2D
   *  view: "Text 2" is index 1. */
  index: number;
  /** The line at capitals `cap` mm tall, centred on x = 0 with its baseline on y = 0. */
  line: LaidLine;
  cap: number;
  /** The least the face may print, mm (as the words' `minCap`). */
  minCap: number;
  /** Degrees, anticlockwise as you look at it. */
  rotate: number;
  /** Its letters' middle, mm from the outline's middle, +y up. */
  x: number;
  y: number;
}

/** The words where the customer put them: the fitted block's middle moved to (x, y) mm, scaled
 *  by `scale` and turned `rotate` degrees anticlockwise. */
export interface WordsAt {
  x: number;
  y: number;
  scale: number;
  rotate: number;
}

/** The words of a flat ornament, laid out on the main thread (where the faces live). */
export interface FlatWords {
  /** The lines as typed (a line break is a new line, nothing else is), capitals `cap` mm tall,
   *  each centred on x = 0 with its baseline on y = 0. */
  lines: LaidLine[];
  /** The capitals' height asked for, mm: the most they get. */
  cap: number;
  /** The least they may get, mm: 5, or more when the face's thinnest stroke needs it for 0.8 mm. */
  minCap: number;
  /** Baseline to baseline, as a share of the capitals' height. */
  lineSpacing: number;
}

/** What each part is. The base is the ornament itself, the ring a spinner's. */
export type FlatRole = 'base' | 'ring' | 'details' | 'words' | 'symbols' | 'names' | 'star' | 'year';

export interface FlatPart {
  role: FlatRole;
  /** The part's name in the slicer. */
  name: string;
  /** '#rrggbb'. */
  colour: string;
  /** In print position: the base from z = 0, the raised parts from z = thickness. */
  mesh: MeshOut;
}

interface FlatCommon {
  /** The base's thickness, mm (2–8). */
  thickness: number;
  hanger: FlatHanger;
  /** The holder's eye and where it goes (loop, tab, hole). Absent: Ø 4 at the hanging point. */
  holder?: HolderPlace;
  /** How far the raised parts stand above the base, mm. */
  raise: number;
  /** The provenance seeds, as the bauble's: an empty seed buries nothing. */
  seeds: { body: string; hanger: string };
  resolution?: 'coarse' | 'full';
}

export interface FlatRequest extends FlatCommon {
  shape: FlatShapeId;
  /** How tall the outline is, mm, without its loop or ring (30–120). */
  size: number;
  /** The most the engine may make it, mm, when the words need more room (`fitFlat`). Absent: it
   *  stays `size`. */
  maxSize?: number;
  words: FlatWords | null;
  /** Where the customer put the words (the 2D view), or absent / null: the engine fits them. */
  wordsAt?: WordsAt | null;
  /** The symbols, raised as the words are and in their colour. */
  symbols?: FlatSymbolIn[];
  /** The texts the customer added, raised as the words are and in their colour. */
  texts?: FlatTextIn[];
  /** Under the words and symbols. Absent: 'pattern'. */
  backdrop?: FlatBackdrop;
  /** The plate's margin and corners, for the backdrop 'plate'. Absent: the defaults. */
  plate?: PlateShape;
  /** The colour each role prints in, already resolved for the print mode. Roles of one colour
   *  are one part, and anything in the base's colour is the base's own. The symbols print in
   *  the words' colour. */
  /** `symbols`: the symbols' own colour, else the words'. */
  colours: { base: string; details: string; words: string; symbols?: string };
}

export interface TreeRequest extends FlatCommon {
  /** `layoutFamilyTree`'s answer, made on the main thread. */
  layout: FamilyTreeLayout;
  colours: { base: string; names: string; star: string; year: string };
}

export interface FlatResult {
  /** One part per colour (the spinner's ring always its own part), in print position. */
  parts: FlatPart[];
  /** Every problem: an 'error' blocks Download. */
  diagnostics: Diagnostic[];
  /** What the engine changed, for the status line. */
  notes: string[];
  /** The whole piece as it prints, loop or ring included, mm. */
  width: number;
  height: number;
  /** Footprints for the estimate's layer times, mm² and mm. */
  layers: { baseArea: number; basePerimeter: number; raisedArea: number; raisedPerimeter: number };
  /** The capitals' height the words got, mm (flat only; null without words). */
  cap: number | null;
  /** The sizes Text size can give these words here, mm: the least that prints up to the most they
   *  fit in their place at this size (flat only). Null when that is not known (no words, words on
   *  a plate of their own); `min === max` when there is nothing to choose. */
  wordsRange?: { min: number; max: number } | null;
  /** The outline's height as built, mm (flat only): the size asked, or more when the words needed
   *  it. */
  size?: number;
  /** The flat ornament from above, for the 2D view (flat only). */
  design?: FlatDesign;
  resolution: 'coarse' | 'full';
  ms: number;
}

/** An object's box in the 2D view: its middle, its size along its own axes, its turn (degrees
 *  anticlockwise), mm. */
export interface DesignBoxMm {
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
}

/**
 * The flat ornament as the 2D view draws it, mm, +y up, in the frame the settings use (the
 * outline's middle at 0, 0). Each object's shapes are in its own frame (centred on its box's
 * middle, not turned), so a drag can carry them before the rebuild lands.
 */
export interface FlatDesign {
  /** The printed outline, holder included. */
  footprint: Shapes;
  /** The details as printed: cleared round the words, the symbols and a hole. */
  details: Shapes;
  /** The words block, or null without words (or without room for them). */
  words: {
    shapes: Shapes;
    box: DesignBoxMm;
    /** The block the engine fitted, before any placing: `scale` is against its size. */
    fitted: DesignBoxMm;
    /** The fitted block's capitals, and the least the face may print, mm. */
    cap: number;
    minCap: number;
    /** Whether the customer has placed them. */
    placed: boolean;
  } | null;
  /** Each symbol, in `symbols` order. */
  symbols: { id: string; shapes: Shapes; box: DesignBoxMm }[];
  /** Each added text that has letters, in the settings' order (`index` says which), with its
   *  capitals and the least the face may print, mm. */
  texts?: { index: number; shapes: Shapes; box: DesignBoxMm; cap: number; minCap: number }[];
  /** The holder's eye, or null on a spinner. */
  eye: { at: Pt; r: number } | null;
  /** The holder as the 2D view moves it: the outline it is applied to (each island's outer ring
   *  first), its kind, its eye's diameter, where the eye rests and where it is. Absent on a
   *  spinner. */
  holder?: { outline: Shapes; kind: 'loop' | 'tab' | 'hole'; eye: number; rest: Pt; at: Pt };
  /** A design's own raised parts as printed (the tree's names, a ported design's frame), each in
   *  its colour: drawn, never moved. */
  raised?: { shapes: Shapes; colour: string }[];
  /** Where a new symbol may go when that is not the whole outline (inside the Family ring's
   *  frame, clear of its name), for `flatSpot`. */
  room?: Shapes;
}

/** A tile's picture: the base and, if the shape has them, its details, in print position. */
export interface FlatTileMesh {
  base: MeshOut;
  details: MeshOut | null;
  ring: MeshOut | null;
}
