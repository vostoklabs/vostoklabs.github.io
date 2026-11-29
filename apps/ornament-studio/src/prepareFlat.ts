// The flat ornament and the family tree, from the settings to the worker's request: the words
// laid out in the chosen face, the tree's names stacked by the shelf's "Family names tree", and
// every problem the customer must hear about before anything is built. No DOM: the screen, the
// node test and the plate scripts all run this path.
import type { Diagnostic } from '@vostok/ui-kit';
import { layoutFamilyTree, type FamilyTreeLayout, type TreeNote } from '@vostok/laser/family-tree';
import type { Shapes } from '@vostok/shapes';
import { FLAT_RANGE, flatColours, linesOf, namesOf, spacingOf, symbolsColourOf, treeColours, type FlatSymbol, type OrnamentSettings } from './state';
import { layLines, type Face } from './words';
import { minCapOf } from './prepare';
import type { FlatRequest, FlatResult, FlatSymbolIn, FlatTextIn, FlatWords, HolderPlace, TreeRequest } from './geometry/flatTypes';
import { isLogoId, logoNotes, printableLogo, LOGO_PRINT } from './logo-item';

type Seeds = FlatRequest['seeds'];

export interface PreparedFlat {
  words: FlatWords | null;
  diagnostics: Diagnostic[];
  notes: string[];
}

export interface PreparedTree {
  layout: FamilyTreeLayout;
  diagnostics: Diagnostic[];
  notes: string[];
}

const glyphsMissing = (): Diagnostic => ({
  level: 'error',
  code: 'glyphs',
  message: 'This font cannot write some of these letters',
  fix: 'Choose a font without a mark, or change the words.',
});

/**
 * The words of a flat ornament at the size asked, on the lines the customer typed: the worker fits
 * them to the shape, and makes room when they are too long (`fitFlat`).
 */
export function prepareFlat(s: OrnamentSettings, face: Face, supports: (text: string) => boolean): PreparedFlat {
  const diagnostics: Diagnostic[] = [];
  const notes: string[] = [];
  const lines = linesOf(s);
  if (!lines.length) return { words: null, diagnostics, notes };
  if (!supports(lines.join(''))) return { words: null, diagnostics: [glyphsMissing()], notes };
  const minCap = minCapOf(face);
  let cap = s.flatTextSize;
  if (cap < minCap - 1e-9) {
    cap = minCap;
    notes.push('Letters made bigger so every stroke prints');
  }
  return {
    words: {
      lines: layLines(face, lines, cap, spacingOf(s, s.font)),
      cap,
      minCap,
      lineSpacing: s.lineSpacing / 100,
    },
    diagnostics,
    notes,
  };
}

/** The tallest the tree's letters get, mm: a short list stops growing here. */
const TREE_MAX_CAP = 12;

/** What the layout did to keep every letter printable, for the status line. */
function treeNote(n: TreeNote): string {
  if (n.kind === 'wrapped') return `Put on two lines to fit: ${n.names.join(', ')}`;
  return n.names.length ? `Made wider so ${n.names.join(', ')} prints` : 'Made wider so every letter prints';
}

/**
 * The names stacked into a tree, shortest at the top, the year in a trunk under it, every letter
 * at least the face's smallest printable size: the tree slims, then a long name wraps, then it
 * comes out wider than asked (and says so).
 */
export function prepareTree(s: OrnamentSettings, face: Face, supports: (text: string) => boolean): PreparedTree {
  const diagnostics: Diagnostic[] = [];
  const names = namesOf(s);
  const year = s.year.normalize('NFC').trim();
  if (!names.length) {
    diagnostics.push({ level: 'error', code: 'names', message: 'No names yet', fix: 'Type the names in Text, one a line.' });
  } else if (!supports(names.join('') + year)) {
    diagnostics.push(glyphsMissing());
  }
  const shaper = (text: string, size: number) => layLines(face, [text], size, spacingOf(s, s.font))[0]!.islands;
  const layout = layoutFamilyTree(names, shaper, { width: s.treeWidth, minCap: minCapOf(face), maxCap: TREE_MAX_CAP, year, star: true });
  return { layout, diagnostics, notes: layout.notes.map(treeNote) };
}

/**
 * The flat ornament's symbols with their drawings, for the worker. `shapesOf` loads one (the
 * library's `symbolShapes(id)`: centred, longest side 1; for your logo, its outline in the item's
 * look), so nothing here needs the library. A symbol whose drawing will not load is left out, and
 * said. A logo keeps what prints at its size (`printableLogo`), and says what it lost in `notes`.
 */
export async function flatSymbolsOf(list: readonly FlatSymbol[], shapesOf: (id: string, item: FlatSymbol) => Promise<Shapes>): Promise<{ symbols: FlatSymbolIn[]; diagnostics: Diagnostic[]; notes: string[] }> {
  const diagnostics: Diagnostic[] = [];
  const notes: string[] = [];
  const got = await Promise.all(list.map((s) => shapesOf(s.id, s).then((shapes) => shapes, () => null)));
  const symbols: FlatSymbolIn[] = [];
  let missing = 0;
  list.forEach((s, i) => {
    const shapes = got[i];
    if (!shapes || !shapes.length) {
      missing++;
      return;
    }
    if (!isLogoId(s.id)) {
      symbols.push({ id: s.id, shapes, size: s.size, rotate: s.rotate, x: s.x, y: s.y });
      return;
    }
    const kept = printableLogo(shapes, s.size);
    for (const n of logoNotes(kept)) if (!notes.includes(n)) notes.push(n);
    if (kept.islands.length) symbols.push({ id: s.id, shapes: kept.islands, size: s.size, rotate: s.rotate, x: s.x, y: s.y, gap: LOGO_PRINT.gap });
  });
  if (missing) diagnostics.push({ level: 'warning', code: 'flat-symbol-load', message: 'A symbol could not be loaded: it is left off', fix: 'Remove it and add it again.' });
  return { symbols, diagnostics, notes };
}

/** The holder's eye and place, as the settings have them: where it rests (a saved share of the
 *  way round), and where the customer dragged it from there. */
export const holderOf = (s: OrnamentSettings): HolderPlace => ({ eye: s.holeSize, along: s.holderAlong, ...(s.holderDx || s.holderDy ? { moved: [s.holderDx, s.holderDy] as [number, number] } : {}) });

export function flatRequestOf(s: OrnamentSettings, prep: PreparedFlat, seeds: Seeds, symbols: FlatSymbolIn[] = [], texts: FlatTextIn[] = []): FlatRequest {
  return {
    // The added texts (`flatTextsOf` in flat-texts.ts lays them out).
    ...(texts.length ? { texts } : {}),
    // The snowflake tag is built by its own path (ported/), never as an outline.
    shape: s.flatShape as FlatRequest['shape'],
    size: s.flatSize,
    // Too long, it may grow to the Size slider's top.
    maxSize: FLAT_RANGE.sizeMax,
    thickness: s.thickness,
    hanger: s.flatHanger,
    holder: holderOf(s),
    raise: s.raise,
    words: prep.words,
    wordsAt: prep.words ? s.flatWordsAt : null,
    symbols,
    backdrop: s.backdrop,
    ...(s.backdrop === 'plate' ? { plate: { margin: s.plateMargin, corners: s.plateCorners } } : {}),
    // The symbols in their own colour, the words' unless one is picked.
    colours: { ...flatColours(s), symbols: symbolsColourOf(s) },
    seeds,
  };
}

export function treeRequestOf(s: OrnamentSettings, prep: PreparedTree, seeds: Seeds): TreeRequest {
  return {
    layout: prep.layout,
    thickness: s.thickness,
    hanger: s.flatHanger,
    holder: holderOf(s),
    raise: s.raise,
    colours: treeColours(s),
    seeds,
  };
}

/** Room left round a piece on the plate, mm a side: the slicer's own margin and a little air. */
const PLATE_MARGIN = 5;

/** A piece bigger than the plate the customer picked is refused, with what to change. */
export function plateDiagnostics(r: Pick<FlatResult, 'width' | 'height'>, plate: [number, number], what: 'flat' | 'tree'): Diagnostic[] {
  const [pw, ph] = plate;
  // The file lays it on the plate as it is drawn, never turned, so it has to fit that way.
  if (r.width <= pw - 2 * PLATE_MARGIN && r.height <= ph - 2 * PLATE_MARGIN) return [];
  return [{
    level: 'error',
    code: 'plate',
    message: 'Too big for this printer’s plate',
    fix: what === 'tree' ? 'Make the tree narrower, or use fewer names.' : 'Make it smaller.',
  }];
}
