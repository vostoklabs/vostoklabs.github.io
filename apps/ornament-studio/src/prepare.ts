// From the settings to the worker's request: the body's outline, the words and the symbols laid
// out and fitted onto it, and every problem the customer must hear about before the worker builds
// anything. No DOM and no font library: the screen, the node test and the plate scripts all run
// this path.
import { profileDepthAt, type Diagnostic } from '@vostok/ui-kit';
import { bodyOutline, WRAP, wrapHome, wrapLayout, type BodyOutline, type RibProfile, type Ring, type WrapLayout } from '@vostok/turned';
import { BAUBLE_TEXT, FIT_MM, backdropOf, linesOf, spacingOf, symbolsColourOf, topApart, wordsApart, type BaubleSymbol, type BaubleText, type OrnamentSettings } from './state';
import { layLines, laySymbol, scaleIslands, strokeOf, type Face, type LaidLine } from './words';
import type { BuildRequest } from './geometry/build';
import type { FlatDesign } from './geometry/flatTypes';
import { isJingle, wordsOutline } from './geometry/bells';
import { STRIPES, stripeCount } from './geometry/stripes';
import { isLogoId, logoLook, logoNotes, outlineKeyOf, printableLogo, LOGO_PRINT } from './logo-item';
import { glueSays, glueTooBig } from './geometry/glue';

/** A symbol laid out on the body: the first copy's place and islands, and every copy's turn. */
export interface PreparedSymbol {
  /** Your logo: parts closer than this, mm, are joined by the worker (`LOGO_PRINT.gap`). */
  gap?: number;
  /** Which of `settings.symbols` it is. */
  index: number;
  id: string;
  /** One line of one glyph, where the first copy goes. */
  layout: WrapLayout;
  /** In the line's frame, at the size it is built (`layout.cap` is its height). */
  islands: Ring[][];
  /** Degrees about the axis, one a copy: 0, then 360 / repeat apart. */
  turns: number[];
  /** mm tall as built, before its turn. */
  size: number;
  /** Its own turn as laid out, degrees anticlockwise (a plate under it turns with it). */
  rotate: number;
}

/** A text added on the body, laid out as a line of its own where it goes. */
export interface PreparedText {
  /** Which of `settings.baubleTexts` it is. */
  index: number;
  layout: WrapLayout;
  /** In the line's frame, turned, at the capitals it is built at (`layout.cap`). */
  islands: Ring[][];
  /** Its own turn, degrees anticlockwise (a plate under it turns with it). */
  rotate: number;
}

export interface Prepared {
  outline: BodyOutline;
  layout: WrapLayout | null;
  islands: Ring[][][];
  /** The symbols that have a place on the body, in the order they were added. */
  symbols: PreparedSymbol[];
  /** The added texts that have a place on the body, in the order they were added. */
  texts: PreparedText[];
  diagnostics: Diagnostic[];
  /** What the engine changed, for the status line. */
  notes: string[];
}

/** A symbol's outline as the shelf hands it over (`symbolShapes`): islands, centred, longest side 1. */
export type SymbolOutlines = ReadonlyMap<string, Ring[][]>;

/** The thinnest stroke a 0.4 mm nozzle lays reliably: two lines. */
export const STROKE_MIN = 0.8;

/** A symbol's size range, mm tall: the Size slider's, and what a loaded value is held to. */
export const SYMBOL_SIZE = { min: 6, max: 40, default: 16 } as const;
/** Copies round the body, this one included. */
export const SYMBOL_REPEAT = { min: 1, max: 12 } as const;

/** The smallest capitals a face may print at: 5 mm, or more when its thinnest stroke needs it
 *  to be 0.8 mm. Every kind holds its letters to this. */
export function minCapOf(face: Face): number {
  return Math.max(WRAP.capMin, STROKE_MIN / strokeOf(face));
}

/** "Around 0°" faces you: the preview's camera looks from 45° round from the printer's front
 *  (the wrap core's 0°), counter-clockwise seen from above. The slicer's seam stays at the back. */
const FACING = 45;
/** "Up / down 0" is where the words look centred on the body from the preview's camera, which
 *  looks down on the ornament from about 30° above it (28° to the stage's target, a little more
 *  to the body below it). From there a ball's equator reads well below its middle. */
const VIEW_ELEVATION = 30;

/**
 * The words fill the front as the camera sees it. A line may reach this share of the way round
 * before the letters are made smaller (about 108°, four fifths of the width the camera sees); at
 * the smallest that prints, a longer line runs on round the sides.
 */
const FRONT_SHARE = 0.3;
/** And no capitals taller than this share of the body's width, so a short word on a small ball
 *  stays a word on a ball: "Joy" on a 70 mm Classic comes out 12 mm tall. */
const CAP_OF_WIDTH = 0.17;

/** The tallest the capitals may be on this body: `CAP_OF_WIDTH` of its width, mm. */
export function capCeiling(outline: BodyOutline): number {
  return Math.max(WRAP.capMin, Math.round(CAP_OF_WIDTH * 2 * outline.maxR * 2) / 2);
}

/** Least gap between a symbol and the words, or between two copies of one, mm. */
const SYMBOL_GAP = 1;

const clampTo = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** An angle in (-180, 180]. */
const deg180 = (d: number) => {
  const t = (((d + 180) % 360) + 360) % 360 - 180;
  return t === -180 ? 180 : t;
};

/** A symbol's numbers held to what the controls can show (a loaded value may be anything). */
export function cleanSymbol(sym: BaubleSymbol): BaubleSymbol {
  return {
    id: sym.id,
    size: clampTo(sym.size, SYMBOL_SIZE.min, SYMBOL_SIZE.max),
    rotate: clampTo(sym.rotate, -180, 180),
    around: clampTo(sym.around, -180, 180),
    upDown: clampTo(sym.upDown, -30, 30),
    repeat: Math.round(clampTo(sym.repeat, SYMBOL_REPEAT.min, SYMBOL_REPEAT.max)),
    // Your logo keeps its own two (`logo-item.ts`).
    ...(isLogoId(sym.id) ? logoLook(sym) : {}),
  };
}

/**
 * Lay the words and the symbols out and fit them onto the body. `supports(text)` says whether the
 * chosen face can write the text (the screen asks the font library; a test asks the face);
 * `outlines` holds each placed symbol's outline by id (the screen loads them first; a symbol whose
 * outline is not there yet is left out).
 */
export function prepare(s: OrnamentSettings, face: Face, supports: (text: string) => boolean, outlines?: SymbolOutlines): Prepared {
  // On the jingle bell the words keep off the joint between its halves (`bells.ts`): nearer it
  // when their key is shallow (a smooth bell, or a smooth patch under them).
  const shallow = s.pattern === 'smooth' || s.pattern === 'cage' || backdropOf(s) !== 'pattern';
  const outline = wordsOutline(bodyOutline({ style: s.style, size: s.size, curve: curveOf(s) }), shallow);
  const diagnostics: Diagnostic[] = [];
  const notes: string[] = [];
  const d = outline.diagnostics;
  if (d.refused) diagnostics.push({ level: 'error', code: 'body', message: d.refused, fix: 'Pick another style, or change the size.' });
  for (const w of d.warnings) diagnostics.push({ level: 'warning', code: 'body-warning', message: w });
  notes.push(...(d.notes ?? []));
  const homeS = wrapHome(outline, VIEW_ELEVATION);
  const words = prepareWords(s, face, supports, outline, homeS, diagnostics, notes);
  const symbols = prepareSymbols(s, outlines, outline, homeS, words.layout, diagnostics, notes);
  const texts = prepareTexts(s, face, supports, outline, homeS, words.layout, symbols, diagnostics, notes);
  // Glue-in: a letter or a symbol too big to lie flat, even split, is said here, before the build
  // (which refuses exactly that too), so Surprise me and the status line know it at once.
  if (s.printMode === 'glue') {
    const big = (layout: WrapLayout | null, islands: Ring[][][]) => !!layout && glueTooBig(outline, layout, islands);
    if (big(words.layout, words.islands) || texts.some((t) => big(t.layout, [t.islands]))) diagnostics.push(glueSays('big', 'letters'));
    if (symbols.some((x) => big(x.layout, [x.islands]))) diagnostics.push(glueSays('big', 'symbol'));
  }
  return { outline, layout: words.layout, islands: words.islands, symbols, texts, diagnostics, notes };
}

function prepareWords(s: OrnamentSettings, face: Face, supports: (text: string) => boolean, outline: BodyOutline, homeS: number, diagnostics: Diagnostic[], notes: string[]): { layout: WrapLayout | null; islands: Ring[][][] } {
  const none = { layout: null, islands: [] };
  const lines = linesOf(s);
  if (!lines.length) return none;
  if (!supports(lines.join(''))) {
    diagnostics.push({ level: 'error', code: 'glyphs', message: 'This font cannot write some of these letters', fix: 'Choose a font without a mark, or change the words.' });
    return none;
  }
  // The words go on the lines the customer typed, never broken by the engine (Ian, fixes 1).
  if (lines.length > WRAP.lineMax) {
    diagnostics.push({ level: 'error', code: 'lines', message: `A bauble takes at most ${WRAP.lineMax} lines of words`, fix: 'Join two of the lines, or put one in Add text.' });
    return none;
  }
  // The thinnest stroke must be 0.8 mm: the letters are made big enough for it first. Text size
  // is the most they get; the body's width holds them to a share of it. They grow to fill the
  // front on the lines as typed.
  const minCap = minCapOf(face);
  let cap = Math.min(s.textSize, capCeiling(outline));
  if (cap < minCap - 1e-9) {
    if (s.textSize < minCap - 1e-9) notes.push('Letters made bigger so every stroke prints');
    cap = minCap;
  }
  const layAt = (ask: number) => {
    const laid = layLines(face, lines, ask, spacingOf(s, s.font));
    const layout = wrapLayout(outline, {
      lines: laid.map((l) => l.metrics),
      cap: ask,
      lineSpacing: s.lineSpacing / 100,
      around: s.around + FACING,
      upDown: s.upDown,
      homeS,
      front: { share: FRONT_SHARE, floor: minCap },
    });
    return { layout, islands: laid.map((l) => scaleIslands(l.islands, layout.cap / ask)) };
  };
  let out = layAt(cap);
  if (out.layout.refused) {
    diagnostics.push({ level: 'error', code: 'words', message: out.layout.refused, fix: 'Shorten the words, or make the ornament bigger.' });
    return none;
  }
  if (out.layout.cap < minCap - 1e-6) {
    diagnostics.push({ level: 'error', code: 'stroke', message: 'Letters too thin to print at this size', fix: 'Shorten the words, make the ornament bigger, or pick a bolder font.' });
    return none;
  }
  // Glued in, every letter lies flat under its face, or is split into parts that do: only when no
  // split will do are they made smaller, never under what the face prints (where one still will
  // not, `prepare` says so).
  if (s.printMode === 'glue') {
    const first = out.layout.cap;
    out = glueFit(out, minCap, outline, layAt);
    if (out.layout.cap < first - 1e-6) notes.push('Letters made smaller so each one glues in flat');
  }
  notes.push(...out.layout.notes);
  return out;
}

/**
 * A laid-out line or block kept at its size when every letter glues in (lies flat under its face,
 * or is split into parts that do: `glueTooBig`); else made smaller, down to `minCap`, to the
 * biggest size at which they do (the range halved five times). At `minCap` when even that will not
 * (`prepare` then says so).
 */
function glueFit<T extends { layout: WrapLayout; islands: Ring[][][] }>(laid: T, minCap: number, outline: BodyOutline, layAt: (cap: number) => T): T {
  const fits = (t: T) => !t.layout.refused && t.layout.lines.length > 0 && !glueTooBig(outline, t.layout, t.islands);
  if (laid.layout.cap <= minCap + 1e-6 || fits(laid)) return laid;
  const least = layAt(minCap);
  if (least.layout.refused || !least.layout.lines.length) return laid;
  if (!fits(least)) return least;
  let best = least;
  let lo = minCap;
  let hi = laid.layout.cap;
  for (let i = 0; i < 5; i++) {
    const mid = (lo + hi) / 2;
    const t = layAt(mid);
    if (fits(t)) {
      best = t;
      lo = mid;
    } else hi = mid;
  }
  return best;
}

/**
 * The bauble's Text size row as it can be set for these settings, mm: from the smallest capitals
 * the face prints to the biggest these words can be on this body (its width's share, the front,
 * and, glued in, flat enough for every letter), on the row's half-millimetre steps. `min === max`
 * when there is nothing to choose: the face's least is already the most the body takes.
 */
export function textSizeRange(s: OrnamentSettings, face: Face, supports: (text: string) => boolean): { min: number; max: number } {
  const shallow = s.pattern === 'smooth' || s.pattern === 'cage' || backdropOf(s) !== 'pattern';
  const outline = wordsOutline(bodyOutline({ style: s.style, size: s.size, curve: curveOf(s) }), shallow);
  const min = Math.ceil(minCapOf(face) * 2 - 1e-9) / 2;
  const ceiling = capCeiling(outline);
  const most = prepareWords({ ...s, textSize: ceiling }, face, supports, outline, wrapHome(outline, VIEW_ELEVATION), [], []).layout?.cap ?? ceiling;
  return { min, max: Math.max(min, Math.floor(most * 2 + 1e-9) / 2) };
}

/** Where a laid-out line's ink lies on the body: its angles (radians, centre and half width) and
 *  its s range. */
interface Footprint {
  theta: number;
  half: number;
  s0: number;
  s1: number;
}

/** Whether two footprints come closer than `gap` mm: round the body at the nearer one's radius,
 *  and up it. */
function clash(a: Footprint, b: Footprint, gap: number, rho: number): boolean {
  if (a.s1 + gap <= b.s0 || b.s1 + gap <= a.s0) return false;
  const apart = Math.abs(Math.atan2(Math.sin(a.theta - b.theta), Math.cos(a.theta - b.theta)));
  return apart < a.half + b.half + gap / rho;
}

function prepareSymbols(s: OrnamentSettings, outlines: SymbolOutlines | undefined, outline: BodyOutline, homeS: number, words: WrapLayout | null, diagnostics: Diagnostic[], notes: string[]): PreparedSymbol[] {
  const out: PreparedSymbol[] = [];
  const said = new Set<string>();
  const say = (code: string, message: string, fix: string) => {
    if (said.has(code)) return;
    said.add(code);
    diagnostics.push({ level: 'error', code, message, fix });
  };
  const note = (n: string) => {
    if (!notes.includes(n)) notes.push(n);
  };
  const wordPrints: Footprint[] = (words?.lines ?? []).map((l) => ({ theta: l.theta, half: l.halfAngle, s0: l.s0, s1: l.s1 }));
  const glue = s.printMode === 'glue';
  s.symbols.forEach((raw, index) => {
    // A logo's outline is held by its look (`outlineKeyOf`); one not traced is left out.
    const traced = outlines?.get(outlineKeyOf(raw));
    if (!traced) return;
    const sym = cleanSymbol(raw);
    const logo = isLogoId(sym.id);
    // A logo keeps what prints at its size: specks left off, at most 300 parts (`printableLogo`).
    const kept = logo ? printableLogo(traced, sym.size) : null;
    if (kept) for (const n of logoNotes(kept)) note(n);
    const unit = kept ? kept.islands : traced;
    const laid = laySymbol(unit, sym.size, sym.rotate);
    if (!laid.islands.length) return;
    const layout = wrapLayout(outline, { lines: [laid.metrics], cap: sym.size, around: sym.around + FACING, upDown: sym.upDown, homeS });
    if (layout.refused || !layout.lines.length) {
      say('symbol-room', 'No room for this symbol on this shape', 'Make it smaller, or pick another style.');
      return;
    }
    if (layout.shrunk) note('Symbol made smaller to fit');
    if (layout.moved) note('Symbol moved onto the printable band');
    const k = layout.cap / sym.size;
    const line = layout.lines[0]!;
    const turns = Array.from({ length: sym.repeat }, (_, i) => (360 * i) / sym.repeat);
    // Its ink, not its box: a symbol turned on its side is as tall as it is wide.
    const print: Footprint = { theta: line.theta, half: line.halfAngle, s0: line.baselineS + laid.ink[0] * k, s1: line.baselineS + laid.ink[1] * k };
    const rho = line.rho;
    if (sym.repeat > 1 && 2 * print.half + SYMBOL_GAP / rho > (2 * Math.PI) / sym.repeat) {
      say('symbol-repeat', 'The repeated symbols run into each other', 'Fewer copies round, or make the symbol smaller.');
    }
    // A symbol over the words prints as one raised shape with them, a look of its own, so it is
    // left as placed. Glued in, the two would be pieces lying in one another's slots: refused.
    if (glue)
      for (const t of turns) {
        const copy = { ...print, theta: print.theta + (t * Math.PI) / 180 };
        if (wordPrints.some((w) => clash(copy, w, SYMBOL_GAP, Math.min(rho, words!.lines[0]!.rho)))) {
          say('symbol-words', 'A symbol is on the words', 'Glued-in pieces cannot overlap: move it with Around or Up / down, or make it smaller.');
          break;
        }
      }
    out.push({ index, id: sym.id, layout, islands: scaleIslands(laid.islands, k), turns, size: layout.cap, rotate: sym.rotate, ...(logo ? { gap: LOGO_PRINT.gap } : {}) });
  });
  return out;
}

/** An added text's numbers held to what its rows can show (a loaded value may be anything). */
export function cleanText(t: BaubleText): BaubleText {
  return {
    text: t.text,
    size: clampTo(t.size, BAUBLE_TEXT.sizeMin, BAUBLE_TEXT.sizeMax),
    rotate: clampTo(t.rotate, -180, 180),
    around: clampTo(t.around, -180, 180),
    upDown: clampTo(t.upDown, -30, 30),
  };
}

/**
 * One line of text as the wrap core takes it: laid out in the face at capitals `cap` mm tall, then
 * turned `rotate` degrees anticlockwise about the middle of its capitals, which stays where the
 * line is placed, its ink centred across; measured per 1 mm of capitals. Turned, it is as tall as
 * its ink then is.
 */
export function turnedLine(face: Face, text: string, cap: number, spacing: number, rotate: number): LaidLine {
  const line = layLines(face, [text], cap, spacing)[0]!;
  if (!rotate || !line.islands.length) return line;
  const a = (rotate * Math.PI) / 180;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const mid = cap / 2;
  const turned = line.islands.map((isl) => isl.map((ring) => ring.map(([x, y]) => [x * c - (y - mid) * sn, mid + x * sn + (y - mid) * c] as [number, number])));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const isl of turned)
    for (const [x, y] of isl[0] ?? []) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  const dx = -(x0 + x1) / 2;
  return {
    islands: turned.map((isl) => isl.map((ring) => ring.map(([x, y]) => [x + dx, y] as [number, number]))),
    metrics: { width: (x1 - x0) / cap, ascent: Math.max(0, y1) / cap, descent: Math.max(0, -y0) / cap },
  };
}

/** A laid-out line's footprint on the body. */
const footprintOf = (l: WrapLayout['lines'][number], turn = 0): Footprint => ({ theta: l.theta + (turn * Math.PI) / 180, half: l.halfAngle, s0: l.s0, s1: l.s1 });

/**
 * The texts added on the bauble, each a line of its own wrapped where the customer put it, at its
 * own size (never under what the face prints) and turn. Each problem is said by the text's number:
 * one the face cannot write, one with no room, and one on the words or another text (refused:
 * letters over letters print as one blot). A symbol over a text is a look, as over the words;
 * glued in it is refused, since the pieces would lie in one another's slots.
 */
function prepareTexts(s: OrnamentSettings, face: Face, supports: (text: string) => boolean, outline: BodyOutline, homeS: number, words: WrapLayout | null, symbols: PreparedSymbol[], diagnostics: Diagnostic[], notes: string[]): PreparedText[] {
  const out: PreparedText[] = [];
  if (!s.baubleTexts.length) return out;
  const minCap = minCapOf(face);
  const note = (n: string) => {
    if (!notes.includes(n)) notes.push(n);
  };
  const taken: { print: Footprint; rho: number }[] = [
    ...(words?.lines ?? []).map((l) => ({ print: footprintOf(l), rho: l.rho })),
    ...(s.printMode === 'glue' ? symbols.flatMap((p) => p.turns.map((t) => ({ print: footprintOf(p.layout.lines[0]!, t), rho: p.layout.lines[0]!.rho }))) : []),
  ];
  s.baubleTexts.forEach((raw, index) => {
    const t = cleanText(raw);
    const text = t.text.normalize('NFC').trim();
    if (!text) return;
    const n = index + 1;
    if (!supports(text)) {
      diagnostics.push({ level: 'error', code: `text-glyphs-${index}`, message: `This font cannot write some letters of Text ${n}`, fix: 'Choose a font without a mark, or change the text.' });
      return;
    }
    if (t.size < minCap - 1e-9) note('Letters made bigger so every stroke prints');
    const layAt = (cap: number) => {
      const line = turnedLine(face, text, cap, spacingOf(s, s.font), t.rotate);
      const layout = wrapLayout(outline, { lines: [line.metrics], cap, around: t.around + FACING, upDown: t.upDown, homeS });
      return { layout, islands: [scaleIslands(line.islands, layout.cap / cap)] };
    };
    let laid = layAt(Math.max(t.size, minCap));
    // Glued in, smaller until each letter lies flat (as the words are).
    if (s.printMode === 'glue' && !laid.layout.refused && laid.layout.lines.length) {
      const first = laid.layout.cap;
      laid = glueFit(laid, minCap, outline, layAt);
      if (laid.layout.cap < first - 1e-6) note('Letters made smaller so each one glues in flat');
    }
    const layout = laid.layout;
    if (layout.refused || !layout.lines.length) {
      diagnostics.push({ level: 'error', code: `text-room-${index}`, message: `No room for Text ${n} on this shape`, fix: 'Make it smaller or shorter, or pick another style.' });
      return;
    }
    if (layout.cap < minCap - 1e-6) {
      diagnostics.push({ level: 'error', code: `text-long-${index}`, message: `Text ${n} is too long for this size`, fix: 'Shorten it, or make the ornament bigger.' });
      return;
    }
    if (layout.shrunk) note('Text made smaller to fit');
    if (layout.moved) note('Text moved onto the printable band');
    const l = layout.lines[0]!;
    const print = footprintOf(l);
    if (taken.some((o) => clash(print, o.print, SYMBOL_GAP, Math.min(l.rho, o.rho)))) {
      diagnostics.push({ level: 'error', code: `text-words-${index}`, message: `Text ${n} is on the words, a symbol or another text`, fix: 'Drag it clear on the ornament, or change its Around or Up / down.' });
    }
    taken.push({ print, rho: l.rho });
    out.push({ index, layout, islands: laid.islands[0]!, rotate: t.rotate });
  });
  return out;
}

/**
 * Where a new symbol goes on a bauble: under the words if it fits there, else over them, beside
 * them, or under or over everything placed, clear of every symbol and text (`freeSpot`); on a
 * bauble with nothing on it, in the middle of the front. Its size comes down (to the Size slider's
 * least) before it goes to the side of the words, where it goes when nothing is clear.
 */
export function symbolSpot(prep: Prepared, unit: Ring[][], size = SYMBOL_SIZE.default): { around: number; upDown: number; size: number } {
  const sizes: number[] = [];
  for (let sz = size; sz >= SYMBOL_SIZE.min; sz -= 2) sizes.push(sz);
  const at = freeSpot(prep, sizes, (sz) => {
    const laid = laySymbol(unit, sz, 0);
    return { w: laid.metrics.width * sz, h: laid.ink[1] - laid.ink[0] };
  });
  if (at) return at;
  const words = prep.layout;
  if (!words?.lines.length) return { around: 0, upDown: 0, size };
  // Beside the words, to the right as you look at them.
  const line = words.lines[0]!;
  const w = laySymbol(unit, size, 0).metrics.width * size;
  const half = Math.max(...words.lines.map((l) => l.halfAngle));
  const around = Math.round(((half + (SYMBOL_GAP + 1 + w / 2) / line.rho) * 180) / Math.PI);
  return { around: deg180(around), upDown: 0, size };
}

/** The body's radius `s` mm along its outline from the foot edge. */
function radiusAt(o: BodyOutline, s: number): number {
  let at = 0;
  for (let i = 1; i < o.outer.length; i++) {
    const a = o.outer[i - 1]!;
    const b = o.outer[i]!;
    const d = Math.hypot(b.r - a.r, b.z - a.z);
    if (at + d >= s && d > 0) return a.r + ((b.r - a.r) * (s - at)) / d;
    at += d;
  }
  return o.outer[o.outer.length - 1]?.r ?? o.maxR;
}

/**
 * Where a new text goes on a bauble, and its capitals: `size` or smaller, down to `minCap` (each
 * place clear, `freeSpot`). `measure(cap)` is its ink's width and height at capitals `cap`, mm.
 * Nowhere clear: under the words at `minCap` (the build says it is on something, and the customer
 * drags it off).
 */
export function baubleTextSpot(prep: Prepared, size: number, minCap: number, measure: (cap: number) => { w: number; h: number }): { around: number; upDown: number; size: number } {
  const sizes: number[] = [];
  for (let sz = size; sz >= minCap - 1e-9; sz -= 0.5) sizes.push(Math.round(sz * 10) / 10);
  const at = freeSpot(prep, sizes, measure);
  if (at) return at;
  const words = prep.layout?.lines.length ? prep.layout.lines : null;
  if (!words) return { around: 0, upDown: 0, size: minCap };
  const homeS = wrapHome(prep.outline, VIEW_ELEVATION);
  const ws0 = Math.min(...words.map((l) => l.s0));
  const around = deg180(Math.round((words[0]!.theta * 180) / Math.PI + 90 - FACING));
  return { around, upDown: Math.round((ws0 - SYMBOL_GAP - 1 - measure(minCap).h / 2 - homeS) * 2) / 2 + 0, size: minCap };
}

/**
 * The first clear place on a bauble for something `measure(size)` mm wide and tall, trying each of
 * `sizes` in turn: under the words, over them, beside them (to the right, then the left), or under
 * or over everything placed; with no words, the middle of the front first. Each place on the
 * printable band and clear of the words, every copy of every symbol and every text, so what goes
 * there warns of nothing the moment it is added. Null when nowhere is clear.
 */
function freeSpot(prep: Prepared, sizes: number[], measure: (size: number) => { w: number; h: number }): { around: number; upDown: number; size: number } | null {
  const o = prep.outline;
  const homeS = wrapHome(o, VIEW_ELEVATION);
  const band = wrapLayout(o, { lines: [{ width: 1, ascent: 1, descent: 0 }], cap: WRAP.capMin, homeS }).band;
  const thetaOf = (around: number) => {
    const a = ((around + FACING - 90) * Math.PI) / 180;
    return Math.atan2(Math.sin(a), Math.cos(a));
  };
  const aroundOf = (theta: number) => deg180(Math.round((theta * 180) / Math.PI + 90 - FACING));
  const taken: { print: Footprint; rho: number }[] = [
    ...(prep.layout?.lines ?? []).map((l) => ({ print: footprintOf(l), rho: l.rho })),
    ...prep.symbols.flatMap((p) => p.turns.map((t) => ({ print: footprintOf(p.layout.lines[0]!, t), rho: p.layout.lines[0]!.rho }))),
    ...prep.texts.map((p) => ({ print: footprintOf(p.layout.lines[0]!), rho: p.layout.lines[0]!.rho })),
  ];
  const words = prep.layout?.lines.length ? prep.layout.lines : null;
  const gap = SYMBOL_GAP + 1;
  const wordsAround = words ? aroundOf(words[0]!.theta) : 0;
  const ws0 = words ? Math.min(...words.map((l) => l.s0)) : homeS;
  const ws1 = words ? Math.max(...words.map((l) => l.s1)) : homeS;
  const wordsHalf = words ? Math.max(...words.map((l) => l.halfAngle)) : 0;
  const all0 = Math.min(ws0, ...taken.map((t) => t.print.s0));
  const all1 = Math.max(ws1, ...taken.map((t) => t.print.s1));
  const fits = (around: number, centre: number, w: number, h: number) => {
    const s0 = centre - h / 2;
    const s1 = centre + h / 2;
    if (s0 < band[0] - 1e-6 || s1 > band[1] + 1e-6) return false;
    const rho = radiusAt(o, centre);
    const print: Footprint = { theta: thetaOf(around), half: w / 2 / rho, s0, s1 };
    return !taken.some((t) => clash(print, t.print, SYMBOL_GAP, Math.min(rho, t.rho)));
  };
  for (const sz of sizes) {
    const { w, h } = measure(sz);
    const rho = radiusAt(o, (ws0 + ws1) / 2);
    const side = Math.round(((wordsHalf + (gap + w / 2) / rho) * 180) / Math.PI);
    const spots: [number, number][] = words
      ? [
          [wordsAround, ws0 - gap - h / 2],
          [wordsAround, ws1 + gap + h / 2],
          [deg180(wordsAround + side), (ws0 + ws1) / 2],
          [deg180(wordsAround - side), (ws0 + ws1) / 2],
          [wordsAround, all0 - gap - h / 2],
          [wordsAround, all1 + gap + h / 2],
        ]
      : [[0, homeS], [0, all0 - gap - h / 2], [0, all1 + gap + h / 2]];
    // On the Up / down rows' half-millimetre steps, checked where it will be.
    for (const [around, c] of spots) {
      const upDown = Math.round((c - homeS) * 2) / 2 + 0;
      if (fits(around, homeS + upDown, w, h)) return { around, upDown, size: sz };
    }
  }
  return null;
}

/** Whether (x, y) is on the printed outline: inside an odd number of its rings. */
function onOutline(shapes: FlatDesign['footprint'], x: number, y: number): boolean {
  let inside = false;
  for (const isl of shapes)
    for (const ring of isl)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]!;
        const b = ring[j]!;
        if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
  return inside;
}

/**
 * Where a new symbol goes on a flat ornament, mm from the outline's middle (+y up), and how big:
 * the first square, `size` mm or smaller (down to the Size slider's least), under the words, over
 * them, beside them, or in the middle, that lies on the outline 1.5 mm in from every edge and
 * clear of the words, every symbol and every added text; failing those (a wreath's middle is its
 * hole), the biggest that fits anywhere on the outline, the nearest the middle. So it never lands
 * on something or off the edge, and warns of nothing the moment it is added. Where nothing fits at
 * all, the middle.
 */
export function flatSpot(design: FlatDesign | null, size: number): { x: number; y: number; size: number } {
  if (!design) return { x: 0, y: 0, size };
  const w = design.words?.box;
  // Each box as it stands, turned or not: half its reach across and up.
  const reach = (b: { rotation?: number; w: number; h: number }) => {
    const a = ((b.rotation ?? 0) * Math.PI) / 180;
    return { hw: (Math.abs(Math.cos(a)) * b.w + Math.abs(Math.sin(a)) * b.h) / 2, hh: (Math.abs(Math.cos(a)) * b.h + Math.abs(Math.sin(a)) * b.w) / 2 };
  };
  const { hw, hh } = w ? reach(w) : { hw: 0, hh: 0 };
  const taken = [...(w ? [w] : []), ...design.symbols.map((s) => s.box), ...(design.texts ?? []).map((t) => t.box)].map((b) => ({ cx: b.cx, cy: b.cy, ...reach(b) }));
  const gap = 2;
  const inset = 1.5;
  const fits = (x: number, y: number, sz: number) => {
    const r = sz / 2 + inset;
    if (taken.some((b) => Math.abs(x - b.cx) < b.hw + gap + sz / 2 && Math.abs(y - b.cy) < b.hh + gap + sz / 2)) return false;
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) if (!onOutline(design.footprint, x + (i * r) / 2, y + (j * r) / 2)) return false;
    return true;
  };
  for (let sz = size; sz >= SYMBOL_SIZE.min; sz -= 2) {
    const d = sz / 2 + gap;
    const spots: [number, number][] = w
      ? [[w.cx, w.cy - hh - d], [w.cx, w.cy + hh + d], [w.cx - hw - d, w.cy], [w.cx + hw + d, w.cy], [0, 0]]
      : [[0, 0]];
    for (const [x, y] of spots) if (fits(x, y, sz)) return { x: Math.round(x), y: Math.round(y), size: sz };
  }
  // Anywhere on the outline, every 2 mm, the nearest the middle first.
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const isl of design.footprint)
    for (const [x, y] of isl[0] ?? []) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  const grid: [number, number][] = [];
  for (let x = Math.ceil(x0 / 2) * 2; x <= x1; x += 2) for (let y = Math.ceil(y0 / 2) * 2; y <= y1; y += 2) grid.push([x, y]);
  grid.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]));
  for (let sz = size; sz >= SYMBOL_SIZE.min; sz -= 2)
    for (const [x, y] of grid) if (fits(x, y, sz)) return { x, y, size: sz };
  return { x: 0, y: 0, size };
}

/**
 * The drawn rib as the engine takes it. Sharp: the points themselves (straight between, a corner
 * at each, as the editor draws them). Round: the editor's own curve (`profileDepthAt`) sampled
 * finely, so what prints is the curve the customer drew; the engine then lays its columns
 * where that curve bends.
 */
export function ribProfile(s: Pick<OrnamentSettings, 'rib' | 'ribRound'>): RibProfile {
  const points = s.rib.points.map(([u, d]) => [u, d] as [number, number]);
  if (!s.ribRound) return { points, round: false };
  const N = 96;
  const v = { points, round: true };
  return { points: Array.from({ length: N + 1 }, (_, i) => [i / N, profileDepthAt(v, i / N)] as [number, number]), round: true };
}

/** The customer's outline, or null: the jingle bell has none, its band is where its halves join
 *  (a link or an undo step may still carry one). */
const curveOf = (s: OrnamentSettings) => (isJingle(s.style) ? null : s.curve);

/** The worker's request for these settings. */
export function requestOf(s: OrnamentSettings, prep: Prepared, seeds: BuildRequest['seeds']): BuildRequest {
  return {
    style: s.style,
    size: s.size,
    curve: curveOf(s),
    pattern: s.pattern,
    depth: s.depth,
    count: s.count,
    twist: s.twist,
    ...(s.pattern === 'custom' ? { profile: ribProfile(s) } : {}),
    words: prep.layout ? { layout: prep.layout, islands: prep.islands, raise: s.raise, apart: wordsApart(s) } : null,
    // The added texts print as the symbols do: each a line of its own wrapped where it goes, in
    // the words' part, with a patch or a plate of its own under it.
    symbols: prep.symbols.length || prep.texts.length
      ? {
          list: [
            ...prep.symbols.map((p) => ({ layout: p.layout, islands: p.islands, turns: p.turns, index: p.index, rotate: p.rotate, ...(p.gap ? { gap: p.gap } : {}) })),
            ...prep.texts.map((p) => ({ layout: p.layout, islands: p.islands, turns: [0], index: p.index, rotate: p.rotate, text: true })),
          ],
          raise: s.raise,
          apart: wordsApart(s),
          // Symbols in a colour of their own: a part of their own, apart from the body unless
          // that colour is the body's.
          ...(symbolsOwn(s) ? { own: { apart: symbolsColourOf(s).toLowerCase() !== s.bodyColor.toLowerCase() } } : {}),
        }
      : null,
    backdrop: backdropOf(s),
    ...(s.backdrop === 'plate' ? { plate: { margin: s.plateMargin, corners: s.plateCorners } } : {}),
    // Glue-in: the words, texts and symbols as pieces of their own, and slots for them in the body.
    ...(s.printMode === 'glue' ? { glue: true } : {}),
    // The head for a screw-in; else the type itself (a top printed with the body, or the Hole).
    hanger: s.hangerType === 'screw' ? s.hanger : s.hangerType,
    // The hanger's string hole faces the way the words do.
    face: s.around + FACING,
    topApart: topApart(s),
    fit: FIT_MM[s.fit],
    ...(stripesOn(s) ? { stripes: { count: stripeCount(prep.outline.maxR), twist: STRIPES.twist } } : {}),
    seeds,
  };
}

/** Whether the bauble's symbols print in a colour of their own, not the words': with an AMS, a
 *  Symbols colour picked and not the words'. */
export function symbolsOwn(s: OrnamentSettings): boolean {
  return s.kind === 'bauble' && s.printMode === 'ams' && symbolsColourOf(s).toLowerCase() !== s.wordsColor.toLowerCase();
}

/** Whether the body prints in stripes: asked for, with an AMS, in a second colour, and not on the
 *  jingle bell (its three pieces print apart; stripes would need each split alike). */
export function stripesOn(s: OrnamentSettings): boolean {
  return s.bodyLook === 'stripes' && s.printMode === 'ams' && s.stripeColor.toLowerCase() !== s.bodyColor.toLowerCase() && !isJingle(s.style);
}
