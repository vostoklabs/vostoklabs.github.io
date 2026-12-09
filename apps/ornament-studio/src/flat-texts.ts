// The texts a customer adds on a flat ornament (Add text, under the words), from the settings to
// the worker's request, and where a new one lands. No DOM: the screen and the node test both run
// this path. The worker places them (`placeTexts` in geometry/flat.ts); the 2D view moves them.
//
// Adapted from the clicker's "words on a picture" (its add-text flow and `placeNewWord`); the
// clicker is untouched. An added text is one line in the words' font, raised in the words'
// colour, its capitals held to the least the face prints, like the words.
import type { Diagnostic } from '@vostok/ui-kit';
import { bboxOf, insideShapes, type Pt } from '@vostok/shapes';
import { FLAT_TEXT, spacingOf, type FlatText, type OrnamentSettings } from './state';
import { layLines, type Face } from './words';
import { minCapOf } from './prepare';
import type { DesignBoxMm, FlatDesign, FlatTextIn } from './geometry/flatTypes';

/** What a new text says until it is typed over: the clicker's word, which reads as "type here". */
export const NEW_TEXT = 'Text';

/**
 * The added texts as the worker takes them: each typed one laid out in the face at its own size,
 * with the least the face may print. An empty one is left out (its field is still there); one the
 * face cannot write is left out and said, by its name.
 */
export function flatTextsOf(s: OrnamentSettings, face: Face, supports: (text: string) => boolean): { texts: FlatTextIn[]; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const texts: FlatTextIn[] = [];
  const minCap = minCapOf(face);
  s.flatTexts.forEach((t, index) => {
    const text = t.text.normalize('NFC').trim();
    if (!text) return;
    if (!supports(text)) {
      diagnostics.push({ level: 'error', code: 'glyphs', message: `This font cannot write some letters of Text ${index + 1}`, fix: 'Choose a font without a mark, or change the text.' });
      return;
    }
    const line = layLines(face, [text], t.size, spacingOf(s, s.font))[0]!;
    texts.push({ index, line, cap: t.size, minCap, rotate: t.rotate, x: t.x, y: t.y });
  });
  return { texts, diagnostics };
}

/** A box's reach along x and y once it is turned, mm (half of each). */
function reachOf(b: DesignBoxMm): { cx: number; cy: number; hw: number; hh: number } {
  const a = (b.rotation * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  return { cx: b.cx, cy: b.cy, hw: (c * b.w + s * b.h) / 2, hh: (c * b.h + s * b.w) / 2 };
}

/**
 * Where a new text goes, mm from the outline's middle (+y up), and its capitals: the first place,
 * at `size` or smaller down to `minCap`, under the words, over them, beside them, or in the middle,
 * where the text's box (`measure(cap)`) is on the outline 1.5 mm in from every edge and 2 mm clear
 * of the words, every symbol, every other text and the holder's eye; failing those, the nearest
 * the middle anywhere on the outline, every 2 mm. So, where there is room, it never lands on
 * something or off the edge and warns of nothing the moment it is added. On an ornament with no
 * room left (the first screen's three-line greeting fills a 70 mm round), it goes on the outline at
 * `minCap` where it lies on the least, and the build says it gives way. Nowhere: the middle.
 */
export function textSpot(design: FlatDesign | null, size: number, minCap: number, measure: (cap: number) => { w: number; h: number }): { x: number; y: number; size: number } {
  if (!design) return { x: 0, y: 0, size };
  const gap = 2;
  const inset = 1.5;
  const taken = [
    ...(design.words ? [design.words.box] : []),
    ...design.symbols.map((s) => s.box),
    ...(design.texts ?? []).map((t) => t.box),
  ].map(reachOf);
  const words = design.words ? reachOf(design.words.box) : null;
  const eye = design.eye;
  /** On the outline, `inset` in, and clear of the holder's eye. */
  const onIt = (x: number, y: number, w: number, h: number) => {
    if (eye) {
      // The nearest point of the box to the eye, kept a hole's border (3 mm) and a gap clear.
      const nx = Math.min(Math.max(eye.at[0], x - w / 2), x + w / 2);
      const ny = Math.min(Math.max(eye.at[1], y - h / 2), y + h / 2);
      if (Math.hypot(nx - eye.at[0], ny - eye.at[1]) < eye.r + 3 + gap) return false;
    }
    const rx = w / 2 + inset;
    const ry = h / 2 + inset;
    for (let i = -2; i <= 2; i++)
      for (let j = -1; j <= 1; j++) if (!insideShapes(design.footprint, [x + (i * rx) / 2, y + j * ry] as Pt)) return false;
    return true;
  };
  /** How much of the box, grown by the gap, lies on what is already there, mm². */
  const crowd = (x: number, y: number, w: number, h: number) => {
    let a = 0;
    for (const o of taken) {
      const ox = Math.min(x + w / 2, o.cx + o.hw) - Math.max(x - w / 2, o.cx - o.hw) + gap;
      const oy = Math.min(y + h / 2, o.cy + o.hh) - Math.max(y - h / 2, o.cy - o.hh) + gap;
      if (ox > 0 && oy > 0) a += ox * oy;
    }
    return a;
  };
  const fits = (x: number, y: number, w: number, h: number) => crowd(x, y, w, h) === 0 && onIt(x, y, w, h);
  const sizes: number[] = [];
  for (let s = size; s >= minCap - 1e-9; s -= 0.5) sizes.push(Math.round(s * 10) / 10);
  if (!sizes.length) sizes.push(size);
  // `+ 0`: never −0 in the settings.
  const half = (v: number) => Math.round(v * 2) / 2 + 0;
  for (const s of sizes) {
    const { w, h } = measure(s);
    const spots: Pt[] = words
      ? [[words.cx, words.cy - words.hh - gap - h / 2], [words.cx, words.cy + words.hh + gap + h / 2], [words.cx - words.hw - gap - w / 2, words.cy], [words.cx + words.hw + gap + w / 2, words.cy], [0, 0]]
      : [[0, 0]];
    for (const [x, y] of spots) if (fits(half(x), half(y), w, h)) return { x: half(x), y: half(y), size: s };
  }
  // Anywhere on the outline, every 2 mm, the nearest the middle first.
  const b = bboxOf(design.footprint);
  const grid: Pt[] = [];
  for (let gx = Math.ceil(b.minX / 2) * 2; gx <= b.maxX; gx += 2) for (let gy = Math.ceil(b.minY / 2) * 2; gy <= b.maxY; gy += 2) grid.push([gx, gy]);
  grid.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]));
  for (const s of sizes) {
    const { w, h } = measure(s);
    for (const [x, y] of grid) if (fits(x, y, w, h)) return { x, y, size: s };
  }
  // A full ornament: the least printable text on the outline where it lies on the least (the build
  // then says it gives way, and the customer drags it), else the middle.
  const least = sizes[sizes.length - 1]!;
  const { w, h } = measure(least);
  let best: { x: number; y: number; size: number } | null = null;
  let bestCrowd = Infinity;
  for (const [x, y] of grid) {
    if (!onIt(x, y, w, h)) continue;
    const c = crowd(x, y, w, h);
    if (c < bestCrowd - 1e-9) {
      bestCrowd = c;
      best = { x, y, size: least };
    }
  }
  return best ?? { x: 0, y: 0, size };
}

/** The box a line of `text` takes at capitals `cap`, mm: its letters' own width and height. */
export function measureText(face: Face, text: string, cap: number, spacing: number): { w: number; h: number } {
  const l = layLines(face, [text], cap, spacing)[0]!;
  return { w: l.metrics.width * cap, h: (l.metrics.ascent + l.metrics.descent) * cap };
}

/** A new text's capitals: `FLAT_TEXT.sizeDefault`, or the least the face prints when that is more,
 *  on the Size row's 0.5 mm steps. */
export const newTextSize = (minCap: number): number => Math.max(FLAT_TEXT.sizeDefault, Math.ceil(minCap * 2) / 2);

/** The added texts after a Reset (Lettering's, or every setting's), a flat ornament's or a bauble's:
 *  what they say and where they were put is the customer's, as the typed lines are, so it stays;
 *  their size and turn, which are lettering, go back to a new text's. */
export const textsReset = <T extends Pick<FlatText, 'size' | 'rotate'>>(list: readonly T[]): T[] => list.map((t) => ({ ...t, size: FLAT_TEXT.sizeDefault, rotate: 0 }));
