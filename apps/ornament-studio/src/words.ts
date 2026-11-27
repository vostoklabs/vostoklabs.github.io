// The words as flat outlines, on the main thread where the faces live: each line laid out in the
// chosen face (the shelf's "Text to outlines"), grouped into islands with their holes, centred
// on x = 0 with the baseline on y = 0, and measured for the wrap core. A symbol is laid out the
// same way, as a line of one glyph. The worker wraps them.
import { getHorizontalContours } from '@vostok/fonts/textLayout';
import { faceMetrics } from '@vostok/fonts/metrics';
import { islandsFromContours } from '@vostok/shapes';
import type { Ring, WrapLineMetrics } from '@vostok/turned';

/** A parsed face, as `getFont()` hands it over. */
export type Face = Parameters<typeof getHorizontalContours>[0];

export interface LaidLine {
  /** At the asked cap height, mm: islands (outer ring, then holes). */
  islands: Ring[][];
  /** Per 1 mm of cap height. */
  metrics: WrapLineMetrics;
}

/** The thinnest stroke the face draws, as a share of its cap height. */
export function strokeOf(face: Face): number {
  return faceMetrics(face as never).stroke;
}

/** Lay out each line at capitals `cap` mm tall, `spacing` % of the letter size between letters. */
export function layLines(face: Face, lines: string[], cap: number, spacing: number): LaidLine[] {
  const em = cap / faceMetrics(face as never).cap;
  return lines.map((text) => {
    // `baseline: true` puts the line's baseline on y = 0.
    const laid = getHorizontalContours(face, null, text, '', em, em, 0, 'center', 0, spacing / 100, { baseline: true });
    const islands = islandsFromContours(laid.contours) as Ring[][];
    const baseline = 0;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const island of islands)
      for (const [x, y] of island[0]!) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    if (!Number.isFinite(x0)) return { islands: [], metrics: { width: 0, ascent: 1, descent: 0 } };
    const cx = (x0 + x1) / 2;
    const moved = islands.map((isl) => isl.map((ring) => ring.map(([x, y]) => [x - cx, y - baseline] as [number, number])));
    return {
      islands: moved,
      metrics: { width: (x1 - x0) / cap, ascent: (y1 - baseline) / cap, descent: Math.max(0, baseline - y0) / cap },
    };
  });
}

/** A symbol laid out as a line of one glyph, for the wrap core: its islands turned by `rotate`
 *  degrees counter-clockwise, `size` mm tall before the turn (turning never changes its size),
 *  the ink centred on x = 0 and on y = size / 2, so the wrap core's "middle of the capitals" is
 *  the middle of the ink. Measured per 1 mm of `size`; `ink` is its bottom and top, mm. */
export function laySymbol(unit: Ring[][], size: number, rotate: number): LaidLine & { ink: [number, number] } {
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const isl of unit)
    for (const [, y] of isl[0] ?? []) {
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  if (!(y1 > y0)) return { islands: [], metrics: { width: 0, ascent: 1, descent: 0 }, ink: [0, 0] };
  const k = size / (y1 - y0);
  const a = (rotate * Math.PI) / 180;
  const c = Math.cos(a) * k;
  const sn = Math.sin(a) * k;
  const turned = unit.map((isl) => isl.map((ring) => ring.map(([x, y]) => [x * c - y * sn, x * sn + y * c] as [number, number])));
  let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
  for (const isl of turned)
    for (const [x, y] of isl[0] ?? []) {
      bx0 = Math.min(bx0, x);
      bx1 = Math.max(bx1, x);
      by0 = Math.min(by0, y);
      by1 = Math.max(by1, y);
    }
  const dx = -(bx0 + bx1) / 2;
  const dy = size / 2 - (by0 + by1) / 2;
  const islands = turned.map((isl) => isl.map((ring) => ring.map(([x, y]) => [x + dx, y + dy] as [number, number])));
  const bottom = by0 + dy;
  const top = by1 + dy;
  return {
    islands,
    metrics: { width: (bx1 - bx0) / size, ascent: top / size, descent: Math.max(0, -bottom) / size },
    ink: [bottom, top],
  };
}

/** The same islands at `k` times the size: the layout is linear in the letter size. */
export function scaleIslands(islands: Ring[][], k: number): Ring[][] {
  if (k === 1) return islands;
  return islands.map((isl) => isl.map((ring) => ring.map(([x, y]) => [x * k, y * k] as [number, number])));
}
