// Classic crossword layout: words cross on shared letters, alternate orientation, and never
// run alongside one another. Pure and deterministic for a seed — no DOM, no fonts, no manifold —
// so the family-names ornament and the letter-tile board share one layout engine and every rule
// in here can be asserted headless (tests/crossword.test.mjs).
//
// The rules, in the order the solver applies them to a candidate placement:
//   1. every covered cell is empty, or holds the SAME letter (that is a crossing);
//   2. the cell immediately before the first letter and immediately after the last are empty,
//      so a word can never be read as the extension of another;
//   3. every cell beside a NEW letter — the two perpendicular neighbours — is empty, so two
//      parallel words never touch. Crossing cells are exempt: that is what a crossing is.
// Together these are what makes the grid readable: the maximal runs of two or more letters,
// read across and down, are exactly the words that were placed.
//
// Below the solver: the crossword as a flat ornament, its frame, its board and the tile size
// that fits the board in the frame's window. Shapes in millimetres, Y up.
import { bboxOf, bandChordWidth, circleBandRing, circleCapRing, circleRing, roundedRectRing, stripBandRing, type Pt, type Ring, type Shapes } from '@vostok/shapes';

type Orientation = 'across' | 'down';
export type CrosswordPrefer = 'compact' | 'wide' | 'tall';

export interface CrosswordCell {
  row: number;
  col: number;
  char: string;
}

export interface CrosswordLayout {
  /** Every filled cell, row 0 at the top, sorted by row then column. */
  cells: CrosswordCell[];
  rows: number;
  cols: number;
  /** The normalised words that found a home, in input order. */
  placed: string[];
  /** The normalised words that never fit, in input order. */
  unplaced: string[];
  /** Cells shared by two words. */
  crossings: number;
  /** Where each placed word starts and which way it runs, normalised like `cells`. */
  placements: { word: string; row: number; col: number; dir: 'across' | 'down' }[];
}

export interface CrosswordOptions {
  /** Seeded shuffles of the word order to attempt. The best result wins. */
  tries?: number;
  prefer?: CrosswordPrefer;
  seed?: number;
}

interface Placement {
  chars: string[];
  row: number;
  col: number;
  dir: Orientation;
}

interface Board {
  grid: Map<string, string>;
  placements: Placement[];
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
  crossings: number;
}

interface Candidate {
  row: number;
  col: number;
  dir: Orientation;
  crossings: number;
  rows: number;
  cols: number;
}

const LETTER = /\p{L}/u;
const key = (row: number, col: number): string => `${row},${col}`;
const step = (dir: Orientation): [number, number] => (dir === 'down' ? [1, 0] : [0, 1]);
const across = (dir: Orientation): Orientation => (dir === 'down' ? 'across' : 'down');

/** Uppercase, letters only (spaces, hyphens and punctuation go), no blanks, no duplicates. */
function normalise(words: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of words) {
    const word = Array.from(String(raw ?? '').toUpperCase())
      .filter((ch) => LETTER.test(ch))
      .join('');
    if (!word || seen.has(word)) continue;
    seen.add(word);
    out.push(word);
  }
  return out;
}

/** mulberry32 — small, fast and identical on every platform, which is the whole point. */
function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], rnd: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = out[i]!;
    out[i] = out[j]!;
    out[j] = t;
  }
  return out;
}

/** Lexicographic compare of two score vectors; negative means `a` is better. */
function cmp(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Crossings first, then the shape the caller asked for, then a fixed tiebreak so that two
 *  equally good placements always resolve the same way. */
function rank(c: Candidate, prefer: CrosswordPrefer): number[] {
  const area = c.rows * c.cols;
  const shape =
    prefer === 'wide' ? [c.rows, area] : prefer === 'tall' ? [c.cols, area] : [area, Math.abs(c.rows - c.cols)];
  return [-c.crossings, ...shape, c.row, c.col, c.dir === 'across' ? 0 : 1];
}

/** How many crossings this placement would make, or null if it breaks a rule. */
function legal(board: Board, chars: string[], row: number, col: number, dir: Orientation): number | null {
  const [dr, dc] = step(dir);
  // Rule 2: the word must not extend, or be extended by, another.
  if (board.grid.has(key(row - dr, col - dc))) return null;
  if (board.grid.has(key(row + dr * chars.length, col + dc * chars.length))) return null;
  let crossings = 0;
  for (let i = 0; i < chars.length; i++) {
    const r = row + dr * i;
    const c = col + dc * i;
    const at = board.grid.get(key(r, c));
    if (at !== undefined) {
      // Rule 1: a shared cell must be the same letter.
      if (at !== chars[i]) return null;
      crossings++;
      continue;
    }
    // Rule 3: a new letter may not sit beside anything. (dc, dr) swapped is the perpendicular.
    if (board.grid.has(key(r - dc, c - dr)) || board.grid.has(key(r + dc, c + dr))) return null;
  }
  return crossings;
}

function commit(board: Board, chars: string[], row: number, col: number, dir: Orientation, crossings: number): void {
  const [dr, dc] = step(dir);
  for (let i = 0; i < chars.length; i++) board.grid.set(key(row + dr * i, col + dc * i), chars[i]!);
  board.placements.push({ chars, row, col, dir });
  board.crossings += crossings;
  board.minRow = Math.min(board.minRow, row);
  board.maxRow = Math.max(board.maxRow, row + dr * (chars.length - 1));
  board.minCol = Math.min(board.minCol, col);
  board.maxCol = Math.max(board.maxCol, col + dc * (chars.length - 1));
}

/** The best legal placement of `chars` crossing something already on the board. */
function bestPlacement(board: Board, chars: string[], prefer: CrosswordPrefer): Candidate | null {
  let best: Candidate | null = null;
  let bestRank: number[] = [];
  for (const p of board.placements) {
    const dir = across(p.dir);
    const [pdr, pdc] = step(p.dir);
    const [dr, dc] = step(dir);
    for (let j = 0; j < p.chars.length; j++) {
      const cellRow = p.row + pdr * j;
      const cellCol = p.col + pdc * j;
      for (let i = 0; i < chars.length; i++) {
        if (chars[i] !== p.chars[j]) continue;
        const row = cellRow - dr * i;
        const col = cellCol - dc * i;
        const crossings = legal(board, chars, row, col, dir);
        if (crossings === null || crossings === 0) continue;
        const candidate: Candidate = {
          row,
          col,
          dir,
          crossings,
          rows: Math.max(board.maxRow, row + dr * (chars.length - 1)) - Math.min(board.minRow, row) + 1,
          cols: Math.max(board.maxCol, col + dc * (chars.length - 1)) - Math.min(board.minCol, col) + 1,
        };
        const r = rank(candidate, prefer);
        if (!best || cmp(r, bestRank) < 0) {
          best = candidate;
          bestRank = r;
        }
      }
    }
  }
  return best;
}

/** One attempt: seed the grid with `order[0]` across, then cross the rest in. */
function attempt(order: string[], prefer: CrosswordPrefer): { board: Board; placed: Set<string> } {
  const first = order[0]!;
  const board: Board = {
    grid: new Map(),
    placements: [],
    minRow: 0,
    maxRow: 0,
    minCol: 0,
    maxCol: 0,
    crossings: 0,
  };
  commit(board, Array.from(first), 0, 0, 'across', 0);
  const placed = new Set<string>([first]);
  // Two passes: a word that found no crossing early can fit once the grid has grown.
  let pending = order.slice(1);
  for (let pass = 0; pass < 2 && pending.length; pass++) {
    const failed: string[] = [];
    for (const word of pending) {
      const chars = Array.from(word);
      const spot = bestPlacement(board, chars, prefer);
      if (!spot) {
        failed.push(word);
        continue;
      }
      commit(board, chars, spot.row, spot.col, spot.dir, spot.crossings);
      placed.add(word);
    }
    if (failed.length === pending.length) break;
    pending = failed;
  }
  return { board, placed };
}

/**
 * Lay `words` out as a crossword. Deterministic: the same words, seed and options always give
 * the same grid.
 *
 * `tries` attempts are made. Try 0 takes the words longest-first; later tries keep the longest
 * word leading — it is the one placed horizontally, and a long spine is what the rest hang off —
 * and shuffle the others with the seed. The best result wins: most words placed, then most
 * crossings, then the smallest grid, then whichever is closest to the shape `prefer` asks for.
 */
export function layoutCrossword(words: string[], opts: CrosswordOptions = {}): CrosswordLayout {
  const list = normalise(words);
  if (!list.length) return { cells: [], rows: 0, cols: 0, placed: [], unplaced: [], crossings: 0, placements: [] };

  const tries = Math.max(1, Math.floor(opts.tries ?? 24));
  const prefer = opts.prefer ?? 'compact';
  const seed = opts.seed ?? 1;

  // The longest word leads every attempt; ties keep input order, so this is stable.
  const byLength = list.map((w, i) => ({ w, i })).sort((a, b) => Array.from(b.w).length - Array.from(a.w).length || a.i - b.i).map((e) => e.w);
  const lead = byLength[0]!;
  const rest = byLength.slice(1);

  let best: { board: Board; placed: Set<string> } | null = null;
  let bestScore: number[] = [];
  for (let t = 0; t < tries; t++) {
    const order = t === 0 ? byLength : [lead, ...shuffled(rest, rng(seed * 0x9e3779b1 + t * 0x85ebca6b))];
    const run = attempt(order, prefer);
    const rows = run.board.maxRow - run.board.minRow + 1;
    const cols = run.board.maxCol - run.board.minCol + 1;
    // Names placed and crossings always come first — a grid that crosses more is a better
    // crossword than a grid that is the right silhouette. After that the asked-for shape
    // outranks AREA, which is what makes Wide and Tall do something: with area first, the
    // smallest grid won every time and a name set with one clearly-best interlock (the
    // shipped five) gave the identical board for all three settings. Compact is unchanged —
    // smallest, then squarest.
    const score = prefer === 'wide'
      ? [-run.placed.size, -run.board.crossings, rows, rows * cols]
      : prefer === 'tall'
        ? [-run.placed.size, -run.board.crossings, cols, rows * cols]
        : [-run.placed.size, -run.board.crossings, rows * cols, Math.abs(rows - cols)];
    if (!best || cmp(score, bestScore) < 0) {
      best = run;
      bestScore = score;
    }
  }

  const { board, placed } = best!;
  const cells: CrosswordCell[] = [...board.grid.entries()]
    .map(([k, char]) => {
      const [r, c] = k.split(',');
      return { row: Number(r) - board.minRow, col: Number(c) - board.minCol, char };
    })
    .sort((a, b) => a.row - b.row || a.col - b.col);

  return {
    cells,
    rows: board.maxRow - board.minRow + 1,
    cols: board.maxCol - board.minCol + 1,
    placed: list.filter((w) => placed.has(w)),
    unplaced: list.filter((w) => !placed.has(w)),
    crossings: board.crossings,
    placements: board.placements.map((p) => ({ word: p.chars.join(''), row: p.row - board.minRow, col: p.col - board.minCol, dir: p.dir === 'across' ? 'across' : 'down' })),
  };
}

/**
 * Grid cells → millimetres for the geometry: row 0 at the TOP (Y up, so y falls as row rises),
 * `pitch` mm between cell centres, the whole grid centred on the origin.
 */
export function crosswordCells(layout: CrosswordLayout, pitch: number): { x: number; y: number; char: string }[] {
  const x0 = -((layout.cols - 1) * pitch) / 2;
  const y0 = ((layout.rows - 1) * pitch) / 2;
  return layout.cells.map((c) => ({ x: x0 + c.col * pitch, y: y0 - c.row * pitch, char: c.char }));
}

// ------------------------------------------------------------ the crossword in a frame --
//
// The names crossword as a flat ornament: the board of letter tiles in the window of a round or
// square frame, with a band along the frame's foot for the family name.

/** The square frame's corner radius, as a share of its side. */
const SQUARE_CORNER = 0.05;
/** The board fills this share of the window (the geometric mean of its two sides)… */
const FILL = 0.7;
/** …and neither side alone more than this of its own. */
const FILL_MAX = 0.85;

export type CrosswordFrameShape = 'round' | 'square';

export interface CrosswordFrame {
  /** The silhouette. */
  outer: Ring;
  /** The hole in the frame: the silhouette inset by the rim, less the band. */
  window: Ring;
  /** The band's own region — where the family name and the year go. */
  band: Shapes;
  /** How wide the band is at height `y`, mm. */
  chordAt: (y: number) => number;
  /** The band's vertical middle and its depth, mm. */
  bandY: number;
  bandDepth: number;
  /** How far a point lies inside the window, mm — negative outside. In closed form, because the
   *  board fit asks it tens of thousands of times a build (see `fitCrosswordBoard`). */
  clearance: (x: number, y: number) => number;
}

const clampTo = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * The frame, `D` mm across with a `rim` mm rim and a band `bandDepth` mm deep along its foot, in
 * closed form. Both silhouettes are their own true offset — a circle's inset is a concentric
 * circle and a rounded square's is a rounded square with `corner − rim` — so this needs no
 * boolean pass, which is what lets the window carry the band's bite out of it.
 */
export function crosswordFrame(shape: CrosswordFrameShape, D: number, rim: number, bandDepth: number): CrosswordFrame {
  if (shape === 'square') {
    const C = SQUARE_CORNER * D;
    const w = D - 2 * rim;
    const h = D - 2 * rim;
    const ci = Math.max(0, C - rim);
    const bd = clampTo(bandDepth, 0, 0.5 * h);
    // The window is a rounded rectangle `w × (h − bd)` centred `bd / 2` up: minus its signed
    // distance field is how deep a point sits inside it.
    const hw = w / 2;
    const hh = (h - bd) / 2;
    const cr = Math.min(ci, hh);
    return {
      outer: roundedRectRing(D, D, C),
      window: roundedRectRing(w, h - bd, Math.min(ci, (h - bd) / 2)).map(([x, y]) => [x, y + bd / 2] as Pt),
      band: bd > 0 ? [[stripBandRing(w, h, 'bottom', bd)]] : [],
      chordAt: () => w,
      bandY: -h / 2 + bd / 2,
      bandDepth: bd,
      clearance: (x, y) => {
        const qx = Math.abs(x) - (hw - cr);
        const qy = Math.abs(y - bd / 2) - (hh - cr);
        return cr - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0);
      },
    };
  }
  const R = D / 2;
  const Rw = R - rim;
  const bd = clampTo(bandDepth, 0, 0.5 * Rw);
  const top = -Rw + bd;
  return {
    outer: circleRing(0, 0, R, 192),
    window: bd > 0 ? circleCapRing(Rw, top) : circleRing(0, 0, Rw, 192),
    band: bd > 0 ? [[circleBandRing(Rw, top, 64)]] : [],
    chordAt: (y) => bandChordWidth(Rw, y),
    bandY: -Rw + bd / 2,
    bandDepth: bd,
    // The window is the disc less everything under the band's chord: whichever edge is nearer.
    clearance: (x, y) => Math.min(Rw - Math.hypot(x, y), bd > 0 ? y - top : Infinity),
  };
}

export interface CrosswordBoardCell { row: number; col: number; char: string }

/**
 * The crossword's own cells, plus a row under it for every name that could not be welded in.
 *
 * A name that shares no letter with the others has no legal crossing, and a name typed twice is
 * normalised away by the solver before it reaches the grid. Both get a blank row of gap and then
 * their own row of tiles under the board — the piece then comes off the bed in two parts, which
 * is honest, rather than the name disappearing with nothing said.
 *
 * Returned in grid units with row 0 and col 0 at the block's own top-left, so the caller can
 * scale the whole thing by a pitch without re-deriving anything.
 */
export function crosswordBoard(layout: CrosswordLayout, names: string[]): {
  cells: CrosswordBoardCell[]; cols: number; rows: number; strays: { word: string; repeat: boolean }[];
} {
  const seen = new Set<string>();
  const repeats: string[] = [];
  for (const w of names) { if (seen.has(w)) repeats.push(w); else seen.add(w); }
  const strays = [
    ...layout.unplaced.map((word) => ({ word, repeat: false })),
    ...repeats.map((word) => ({ word, repeat: true })),
  ];
  const cells: CrosswordBoardCell[] = layout.cells.map((c) => ({ row: c.row, col: c.col, char: c.char }));
  strays.forEach((s, i) => {
    const col0 = Math.round((layout.cols - s.word.length) / 2);
    const row = layout.rows + 1 + i * 2; // a blank row of gap, then this name's row
    for (let j = 0; j < s.word.length; j++) cells.push({ row, col: col0 + j, char: s.word[j]! });
  });
  if (!cells.length) return { cells, cols: 0, rows: 0, strays };
  const minCol = Math.min(...cells.map((c) => c.col));
  const minRow = Math.min(...cells.map((c) => c.row));
  const norm = cells.map((c) => ({ row: c.row - minRow, col: c.col - minCol, char: c.char }));
  return {
    cells: norm,
    cols: Math.max(...norm.map((c) => c.col)) + 1,
    rows: Math.max(...norm.map((c) => c.row)) + 1,
    strays,
  };
}

/**
 * How big the tiles are, and where the board sits, tiles overlapping their neighbours by
 * `weld` mm.
 *
 * Two rules, and the smaller wins:
 *
 * 1. the board fills `FILL` of the window — the geometric mean of the two sides, and neither
 *    side past `FILL_MAX` of its own. A ceiling, because a two-name board would otherwise be
 *    blown up until it touched the frame;
 * 2. every TILE sits inside the real window with `margin` of material clear.
 *
 * `fill` raises rule 1's share (the mean and each side alike, never under their defaults' side
 * share), for a board that should fill its window; left out, the two shares above.
 *
 * Rule 2 is per tile and not per bounding box on purpose: a crossword's box corners are empty —
 * that is what a crossword looks like — and holding the box inside a round window costs a third
 * of the tile size for material that was never there.
 */
export function fitCrosswordBoard(
  f: CrosswordFrame, cells: CrosswordBoardCell[], cols: number, rows: number, margin: number, weld: number,
  opts: { fill?: number } = {},
): { tile: number; cy: number; skew: number } {
  const fill = opts.fill ?? FILL;
  const fillMax = Math.max(FILL_MAX, fill);
  if (!cols || !rows || !cells.length) return { tile: 0, cy: 0, skew: Infinity };
  const wb = bboxOf([[f.window]]);
  const winW = wb.maxX - wb.minX;
  const winH = wb.maxY - wb.minY;
  const sideW = (t: number) => (cols - 1) * (t - weld) + t;
  const sideH = (t: number) => (rows - 1) * (t - weld) + t;
  // "Fills FILL of the window", measured as the geometric mean of the two sides so the rule is
  // the same whichever way round the board came out. Monotone in `t`, so bisection.
  const target = fill * Math.sqrt(winW * winH);
  let ceiling = Math.max(winW, winH);
  {
    let lo = 0;
    let hi = ceiling;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (Math.sqrt(sideW(mid) * sideH(mid)) <= target) lo = mid;
      else hi = mid;
    }
    // …and neither side alone past FILL_MAX of its own, which only bites the boards the mean
    // cannot see, such as a 6 × 9 interlock in a square window.
    const side = (win: number, n: number) => (fillMax * win + (n - 1) * weld) / n;
    ceiling = Math.min(lo, side(winW, cols), side(winH, rows));
  }

  // A tile fits when its four CORNERS keep `margin` inside the window. Four points are exact,
  // not a sample: both windows are convex (a disc cut by a chord, a rounded rectangle), and the
  // distance to a convex region's edge is concave inside it, so over a square it is smallest at
  // a corner. Closed-form corners keep the whole fit to a few milliseconds.
  const fits = (t: number, cy: number): boolean => {
    const pitch = t - weld;
    const h = t / 2;
    for (const c of cells) {
      const x = (c.col - (cols - 1) / 2) * pitch;
      const y = ((rows - 1) / 2 - c.row) * pitch + cy;
      if (f.clearance(x - h, y - h) < margin || f.clearance(x + h, y - h) < margin
        || f.clearance(x - h, y + h) < margin || f.clearance(x + h, y + h) < margin) return false;
    }
    return true;
  };

  // The optical centre sits a little above the geometric one, so among the
  // heights that hold the same tile the one nearest that point wins.
  const cyOptical = (wb.minY + wb.maxY) / 2 + 0.03 * winH;
  let tile = 0;
  let cy = cyOptical;
  const SCANS = 21;
  for (let s = 0; s < SCANS; s++) {
    const at = wb.minY + 0.15 * winH + (s / (SCANS - 1)) * 0.7 * winH;
    // The largest tile that fits at this height, halved in from the ceiling.
    let lo = 0;
    let hi = ceiling;
    if (fits(hi, at)) lo = hi;
    else for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid, at)) lo = mid;
      else hi = mid;
    }
    if (lo > tile + 1e-6 || (Math.abs(lo - tile) <= 1e-6 && Math.abs(at - cyOptical) < Math.abs(cy - cyOptical))) {
      tile = lo;
      cy = at;
    }
  }
  // How far this board's shape is from the window's own, in log aspect — the tie-break when two
  // interlocks hold the same tile size.
  const skew = tile > 0 ? Math.abs(Math.log((sideW(tile) / sideH(tile)) / (winW / winH))) : Infinity;
  return { tile, cy, skew };
}
