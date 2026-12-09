// The family names crossword (Laser Studio's "Family names crossword"): the names interlock on
// shared letters, every filled cell a letter tile, the board in a round or square frame whose rim
// widens at the bottom into a band carrying the family name over the year.
//
// Laid out from Laser Studio's design, made to read across a room: a thin rim (5 % of the size),
// the band as deep as its text needs (at least 12 %), 36 interlocks of the same names tried and
// the one with the biggest tiles kept, the board filling the window (each tile two millimetres
// clear of the frame), and each letter as big as its tile holds with a millimetre of tile round it.
// Printed: the silhouette is the base (its dark backer), the frame and the tiles stand on it (its
// light sheet), and the letters, the family name and the year are cut out of them so the base's
// colour shows through. What moves for the nozzle: each tile stands on its own, parted from the
// next by two lines of the base's colour (where Laser Studio scores a border), the corner numerals
// are left off (a 1.5 mm digit does not print), and every letter is at least its face's printable
// size: the band deepens when it has to, and a board whose tiles cannot hold their letters is
// refused.
import { bboxOf, roundedRectRing, type Pt, type Shapes } from '@vostok/shapes';
import type { Face } from '../words';
import { capRatio, emFor, lineShapes, moveShapes } from './glyphs';
import { crosswordBoard, crosswordFrame, fitCrosswordBoard, layoutCrossword, type CrosswordFrameShape, type CrosswordPrefer } from '@vostok/laser/crossword';
import type { PortedLayout } from './types';

/** Neighbouring tiles' overlap in Laser Studio's grid, mm: its pitch is the tile less this. */
const WELD = 0.3;
/** The rim, as a share of the size and never under RIM_MIN mm: thinner than Laser Studio's 7 %, so
 *  the tiles have the room. */
const RIM = 0.05;
const RIM_MIN = 4;
/** How deep the band reaches into the window, as a share of the size (deeper when its text needs). */
const BAND_DEPTH = 0.12;
/** Air above and below the band's text, mm, and the share of the band's chord it may fill. */
const BAND_MARGIN = 1.5;
const BAND_FILL = 0.9;
/** Material kept clear round the tiles, inside the frame, mm. */
const MARGIN = 2;
/** The board fills its window: the tiles as big as fit (`fitCrosswordBoard`'s `fill`). */
const FILL = 1;
/** Interlocks tried a layout step, of each shape (compact, wide, tall); the biggest tiles win. */
const SEEDS = 12;
/** Tile kept round each letter cut into it, mm: more than two nozzle lines. */
const LETTER_WALL = 0.8;
/** Two nozzle lines of the base's colour between two tiles, mm. */
const TILE_GAP = 0.8;
/** At most this many names. */
export const CROSSWORD_MAX = 8;

export type CrosswordShape = CrosswordFrameShape;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Uppercase letters only, at most 14 a name and 8 names. */
export function crosswordNames(lines: string[]): { names: string[]; cut: string[]; dropped: number } {
  const out: string[] = [];
  const cut: string[] = [];
  for (const line of lines) {
    const full = Array.from(line.toLocaleUpperCase()).filter((ch) => /\p{L}/u.test(ch)).join('');
    if (!full) continue;
    if (full.length > 14) cut.push(full);
    out.push(full.slice(0, 14));
  }
  return { names: out.slice(0, CROSSWORD_MAX), cut, dropped: Math.max(0, out.length - CROSSWORD_MAX) };
}

// ---- the frame --------------------------------------------------------------------------------

// ---- the band ---------------------------------------------------------------------------------

interface BandLine {
  text: string;
  face: Face;
  /** Em, mm. */
  size: number;
}

/** Lines stacked and centred as one block on (0, y): each measured by its ink, the space above a
 *  line 0.45 of its own size (Laser Studio's `stackedText`). */
function stacked(lines: BandLine[], y: number): { shapes: Shapes; height: number; width: number } {
  const rows = lines.filter((l) => l.text.trim() && l.size > 0);
  const drawn = rows.map((r) => lineShapes(r.face, r.text, r.size));
  const heights = drawn.map((s) => (s.length ? bboxOf(s).maxY - bboxOf(s).minY : 0));
  const widths = drawn.map((s) => (s.length ? bboxOf(s).maxX - bboxOf(s).minX : 0));
  const gaps = rows.map((r, i) => (i === 0 ? 0 : 0.45 * r.size));
  const total = heights.reduce((a, h) => a + h, 0) + gaps.reduce((a, g) => a + g, 0);
  const out: Shapes = [];
  let top = total / 2;
  rows.forEach((_, i) => {
    top -= gaps[i]!;
    out.push(...moveShapes(drawn[i]!, 0, top - heights[i]! / 2 + y));
    top -= heights[i]!;
  });
  return { shapes: out, height: total, width: Math.max(0, ...widths) };
}

// ---- the board --------------------------------------------------------------------------------

const PREFERS: CrosswordPrefer[] = ['compact', 'wide', 'tall'];

export interface CrosswordInput {
  shape: CrosswordShape;
  /** mm across. */
  size: number;
  names: string[];
  familyName: string;
  year: string;
  /** Steps through other interlocks of the same names, 1 up. */
  layout: number;
  tileFace: Face;
  tileMinCap: number;
  bandFace: Face;
  bandMinCap: number;
  colours: { frame: string; tiles: string };
}

export interface CrosswordOut {
  layout: PortedLayout;
  /** The tile's side, the tile letters' capitals and the family name's, mm. */
  tile: number;
  letterCap: number;
  bandCap: number;
  /** Names that could not interlock and sit under the board, and repeats. */
  strays: { word: string; repeat: boolean }[];
  /** What would not print: the tiles too small for their letters, or the band text. */
  refused: ('tiles' | 'band')[];
}

/**
 * The crossword ornament. The band is Laser Studio's depth, or deeper when the family name and
 * the year at their printable sizes need it; the tiles are fitted to the window that leaves.
 */
export function layoutFamilyCrossword(input: CrosswordInput): CrosswordOut {
  const D = clamp(input.size, 40, 400);
  const rim = Math.max(RIM_MIN, RIM * D);
  const refused: CrosswordOut['refused'] = [];
  const family = input.familyName.normalize('NFC').trim();
  const year = input.year.normalize('NFC').trim();
  const wantBand = `${family}${year}`.length > 0;
  const innerShort = D - 2 * rim;

  // The band's text at its least printable sizes: the family name at its face's least, the year at
  // 0.45 of it as Laser Studio sets it, or at its own least when that is bigger.
  const nameEmMin = emFor(input.bandFace, input.bandMinCap);
  const yearEmMin = emFor(input.tileFace, input.tileMinCap);
  const bandLines = (em: number): BandLine[] => [
    { text: family, face: input.bandFace, size: em },
    { text: year, face: input.tileFace, size: family ? Math.max(0.45 * em, yearEmMin) : Math.max(em, yearEmMin) },
  ];
  const least = wantBand ? stacked(bandLines(nameEmMin), 0) : null;
  const depth = wantBand ? clamp(Math.max(BAND_DEPTH * D, (least ? least.height : 0) + 2 * BAND_MARGIN), 9, 0.45 * innerShort) : 0;
  const f = crosswordFrame(input.shape, D, rim, depth);

  // The band text, fitted to the band's chord and depth (two passes: on a round frame the chord
  // narrows with height), never under its least size.
  let band: { shapes: Shapes; cap: number } | null = null;
  if (wantBand && f.bandDepth > 2) {
    const maxHeight = f.bandDepth - 2 * BAND_MARGIN;
    let width = BAND_FILL * f.chordAt(f.bandY);
    let em = Math.max(nameEmMin, 8);
    let block = stacked(bandLines(em), f.bandY);
    for (let pass = 0; pass < 4; pass++) {
      const k = Math.min(width / Math.max(block.width, 1e-6), maxHeight / Math.max(block.height, 1e-6));
      if (Math.abs(k - 1) > 0.01) {
        em = Math.max(nameEmMin, em * k);
        block = stacked(bandLines(em), f.bandY);
      }
      const b = bboxOf(block.shapes);
      width = BAND_FILL * f.chordAt(b.maxY - (b.maxY - b.minY) * 0.25);
    }
    const b = bboxOf(block.shapes);
    const inside = block.width <= BAND_FILL * f.chordAt(b.maxY) * 1.02 && block.height <= maxHeight + 0.2;
    if (!inside) refused.push('band');
    else band = { shapes: block.shapes, cap: (family ? em : 0) * capRatio(input.bandFace) };
  }

  // SEEDS interlocks of each shape, and the one with the biggest tiles (names interlocked first,
  // then the tile, then the board's shape nearest the window's); the layout step moves on to the
  // next SEEDS.
  const names = input.names;
  const seed = Math.max(1, Math.round(input.layout) || 1);
  const seeds = Array.from({ length: SEEDS }, (_, i) => SEEDS * (seed - 1) + i + 1);
  const board = PREFERS.flatMap((prefer) =>
    seeds.map((s) => {
      const lay = layoutCrossword(names, { seed: s, prefer, tries: 120 });
      const cells = crosswordBoard(lay, names);
      return { ...cells, ...fitCrosswordBoard(f, cells.cells, cells.cols, cells.rows, MARGIN, WELD, { fill: FILL }) };
    }),
  ).reduce((a, b) => {
    if (b.strays.length !== a.strays.length) return b.strays.length < a.strays.length ? b : a;
    if (b.tile > a.tile * 1.01) return b;
    return b.tile > a.tile * 0.99 && b.skew < a.skew ? b : a;
  });

  const tiles: Shapes = [];
  const letters: Shapes = [];
  let letterCap = 0;
  if (board.cells.length) {
    const { cols, rows, tile, cy } = board;
    const pitch = tile - WELD;
    const side = pitch - TILE_GAP;
    // One size for every letter on the board: the tallest letter's ink fills the tile less
    // LETTER_WALL above and below it.
    const room = side - 2 * LETTER_WALL;
    const probe = emFor(input.tileFace, 10);
    const inkHeight = (shapes: Shapes) => (shapes.length ? bboxOf(shapes).maxY - bboxOf(shapes).minY : 0);
    const tallest = Math.max(0, ...[...new Set(board.cells.map((c) => c.char))].map((ch) => inkHeight(lineShapes(input.tileFace, ch, probe))));
    const em = tallest > 0 ? (probe * room) / tallest : probe;
    letterCap = em * capRatio(input.tileFace);
    if (letterCap < input.tileMinCap - 1e-9) {
      refused.push('tiles');
    } else {
      const corner = clamp(0.1 * tile, 0.8, 3);
      for (const c of board.cells) {
        const x = (c.col - (cols - 1) / 2) * pitch;
        const y = ((rows - 1) / 2 - c.row) * pitch + cy;
        tiles.push([roundedRectRing(side, side, Math.min(corner, side / 2)).map(([px, py]) => [px + x, py + y] as Pt)]);
        // The letter's ink centred on the tile, lifted toward its optical centre (0.05 of the tile)
        // as far as its wall allows. A wide one (W, M) is made smaller until LETTER_WALL of tile is
        // left either side of it, never under the face's printable size.
        let letter = lineShapes(input.tileFace, c.char, em, 0, [x, y]);
        const wide = letter.length ? bboxOf(letter).maxX - bboxOf(letter).minX : 0;
        if (wide > room) letter = lineShapes(input.tileFace, c.char, Math.max(emFor(input.tileFace, input.tileMinCap), (em * room) / wide), 0, [x, y]);
        letters.push(...moveShapes(letter, 0, Math.min(0.05 * tile, Math.max(0, (room - inkHeight(letter)) / 2))));
      }
    }
  }

  const frame: Shapes = [[f.outer, [...f.window].reverse()]];
  return {
    layout: {
      design: 'crossword',
      base: [{ shapes: [[f.outer]] }],
      fillBase: true,
      holes: [],
      bridge: 0,
      raised: [
        { role: 'details', name: 'Frame', colour: input.colours.frame, material: [{ shapes: frame }], cut: band ? [{ shapes: band.shapes }] : [] },
        { role: 'names', name: 'Tiles', colour: input.colours.tiles, material: [{ shapes: tiles }], cut: [{ shapes: letters }] },
      ],
      hole: null,
      cap: tiles.length ? letterCap : null,
    },
    tile: board.tile,
    letterCap: tiles.length ? letterCap : 0,
    bandCap: band ? band.cap : 0,
    strays: board.strays,
    refused,
  };
}
