// Type for the designs ported from Laser Studio, on the main thread where the faces live: a line
// laid out one glyph at a time (Laser Studio's `layoutGlyphRun`, with one face and no fallback),
// the same line as centred islands (its `textLayer` for one line), a line set round a circle (its
// `arcTextLayer`), and a face's cap height. Pure: no DOM, no manifold.
import { pathCommandsToPolygons } from '@vostok/fonts/textLayout';
import { faceMetrics } from '@vostok/fonts/metrics';
import { bboxOf, islandsFromContours, mapShapes, placeShapes, poleOf, type Box, type Pt, type Shapes } from '@vostok/shapes';
import type { Face } from '../words';

/** One laid-out character: the pen runs along y = 0 from x = 0. */
export interface Glyph {
  char: string;
  shapes: Shapes;
  /** To the next pen position, mm: the advance, kerning and letter spacing. */
  advance: number;
  penX: number;
}

/** Capitals' height per mm of em. */
export const capRatio = (face: Face): number => faceMetrics(face as never).cap;

/** The em size that gives capitals `cap` mm tall. */
export const emFor = (face: Face, cap: number): number => cap / capRatio(face);

/**
 * A line, glyph by glyph, at `size` mm to the em, `tracking` × size between letters: each glyph
 * laid out at its pen (not at zero and moved), its advance carrying its kerning.
 */
export function glyphRun(face: Face, text: string, size: number, tracking = 0): Glyph[] {
  const f = face as any;
  const chars = Array.from(text);
  const scale = size / f.unitsPerEm;
  const track = tracking * size;
  const out: Glyph[] = [];
  let penX = 0;
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i]!;
    const glyph = f.charToGlyph(char);
    const contours = pathCommandsToPolygons(glyph.getPath(penX, 0, size).commands);
    const shapes = islandsFromContours(contours) as Shapes;
    let advance = (glyph.advanceWidth || 0) * scale;
    if (i < chars.length - 1 && f.getKerningValue) {
      const next = f.charToGlyph(chars[i + 1]!);
      if (next && next.index !== 0) advance += f.getKerningValue(glyph, next) * scale;
    }
    advance += track;
    out.push({ char, shapes, advance, penX });
    penX += advance;
  }
  return out;
}

/** A line as islands, its ink box centred on `at`. Empty text: nothing. */
export function lineShapes(face: Face, text: string, size: number, tracking = 0, at: Pt = [0, 0]): Shapes {
  const ink = glyphRun(face, text, size, tracking).flatMap((g) => g.shapes);
  if (!ink.length) return [];
  const b = bboxOf(ink);
  return mapShapes(ink, ([x, y]) => [x - (b.minX + b.maxX) / 2 + at[0], y - (b.minY + b.maxY) / 2 + at[1]]);
}

/**
 * A line set round a circle centred on the origin, one glyph at a time: each advance becomes an
 * angle on the baseline circle `radius`, each glyph turned so its baseline is tangent there, the
 * whole word centred on `centreDeg` (90 the top). `outside` reads clockwise with the tops away
 * from the centre (the top of a ring); `inside` reads counter-clockwise with the tops toward it
 * (the bottom). The outlines are moved, never bent.
 */
export function arcShapes(face: Face, text: string, size: number, tracking: number, radius: number, centreDeg: number, direction: 'outside' | 'inside'): Shapes {
  const run = glyphRun(face, text, size, tracking);
  if (!run.length) return [];
  const r = Math.max(Math.abs(radius), 1e-3);
  const steps = run.map((g) => g.advance / r);
  const total = steps.reduce((a, b) => a + b, 0);
  const inside = direction === 'inside';
  const dir = inside ? 1 : -1;
  const out: Shapes = [];
  let angle = (centreDeg * Math.PI) / 180 - (dir * total) / 2;
  for (let i = 0; i < run.length; i++) {
    const g = run[i]!;
    const at = angle + (dir * steps[i]!) / 2;
    angle += dir * steps[i]!;
    if (!g.shapes.length) continue;
    const local = placeShapes(g.shapes, -(g.penX + g.advance / 2), 0, 0);
    out.push(...placeShapes(local, r * Math.cos(at), r * Math.sin(at), (at * 180) / Math.PI + (inside ? 90 : -90)));
  }
  return out;
}

/** The narrowest counter (the hole in an a, an o) the islands carry, mm; Infinity with none. */
export function smallestCounter(shapes: Shapes): number {
  let min = Infinity;
  for (const island of shapes) for (let i = 1; i < island.length; i++) min = Math.min(min, 2 * poleOf(island[i]!, 0.05).radius);
  return min;
}

/** Laser Studio's hairline bold for a welded word, 1.2 % of the em, held back so no counter
 *  closes under 1 mm. */
export function thickenOf(shapes: Shapes, size: number): number {
  const counter = smallestCounter(shapes);
  const cap = Number.isFinite(counter) ? Math.max(0, (counter - 1) / 2) : Infinity;
  return Math.min(0.012 * size, cap);
}

export const scaleShapes = (shapes: Shapes, k: number): Shapes => (k === 1 ? shapes : mapShapes(shapes, ([x, y]) => [x * k, y * k]));
export const moveShapes = (shapes: Shapes, dx: number, dy: number): Shapes => (dx || dy ? mapShapes(shapes, ([x, y]) => [x + dx, y + dy]) : shapes);

/** A box grown by `g` all round. */
export const grownBox = (b: Box, g: number): Box => ({ minX: b.minX - g, minY: b.minY - g, maxX: b.maxX + g, maxY: b.maxY + g });
