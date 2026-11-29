// Your logo as an item on the ornament: a symbol whose id is `logo:<key>`. The picture or SVG it
// came from lives in `logo.ts` under that key, never in the settings (undo keeps sixty copies of
// those); the item holds the key, its place, and its own two settings, Invert and Detail. Here is
// everything about it that needs no picture: the id, the ranges, and the print minimums at the
// size it prints. No DOM: the screen, the worker's request and the node tests all run this.
import { bboxOfPoints, segmentDistance, type Box, type Pt } from '@vostok/shapes';
import type { Ring } from '@vostok/turned';

const PREFIX = 'logo:';
export const isLogoId = (id: string): boolean => id.startsWith(PREFIX);
export const logoKeyOf = (id: string): string => id.slice(PREFIX.length);
export const logoIdOf = (key: string): string => PREFIX + key;

/** Detail, %: how closely a picture's outline is followed (100: every wiggle; 0: smoothed
 *  right out). The tracer's smoothing, turned round so more is more. */
export const LOGO_DETAIL = { min: 0, max: 100, step: 5, default: 50 } as const;

/**
 * What a logo keeps so it prints, at the size it prints: a part whose box is under
 * `speck` mm both ways is left off (it would print as a blob or not at all), at most `islands`
 * parts are kept (the biggest), and parts closer than `gap` mm are joined (the worker closes the
 * gap: no nozzle line fits in it).
 */
export const LOGO_PRINT = { speck: 1.5, islands: 300, gap: 0.6 } as const;

/** A logo item's own two settings, as saved (absent on a library symbol). */
export interface LogoLook {
  invert: boolean;
  detail: number;
}

/** A logo item's Invert and Detail held to what their rows can show: off and the default when
 *  absent or not a value they take. */
export function logoLook(item: { invert?: unknown; detail?: unknown }): LogoLook {
  const d = typeof item.detail === 'number' && isFinite(item.detail) ? item.detail : LOGO_DETAIL.default;
  const stepped = Math.round(d / LOGO_DETAIL.step) * LOGO_DETAIL.step;
  return { invert: item.invert === true, detail: Math.min(LOGO_DETAIL.max, Math.max(LOGO_DETAIL.min, stepped)) };
}

/** The key an item's outline is held under for `prepare` (its `outlines`): a library symbol's id;
 *  a logo's id with its Invert and Detail, which change what is traced. */
export function outlineKeyOf(item: { id: string; invert?: unknown; detail?: unknown }): string {
  if (!isLogoId(item.id)) return item.id;
  const { invert, detail } = logoLook(item);
  return `${item.id}|${invert ? 'inverted' : 'plain'}|${detail}`;
}

/** The bottom and top of the outer rings: what `laySymbol` makes `size` mm tall. */
function heightOf(unit: Ring[][]): number {
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const isl of unit)
    for (const [, y] of isl[0] ?? []) {
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  return y1 > y0 ? y1 - y0 : 0;
}

const areaOf = (ring: Ring): number => {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j]![0] * ring[i]![1] - ring[i]![0] * ring[j]![1];
  return Math.abs(a / 2);
};

/**
 * How many of a drawing's islands come closer than `reach` to another: what the worker's
 * `closeGaps` joins (out by half the gap and back in joins two parts exactly when they are under
 * the gap apart). Only the edges near the other island's box are compared.
 */
function joinedCount(islands: Ring[][], reach: number): number {
  const boxes = islands.map((isl) => bboxOfPoints(isl[0] ?? []));
  const near = (b: Box, c: Box) => c.maxX >= b.minX - reach && c.minX <= b.maxX + reach && c.maxY >= b.minY - reach && c.minY <= b.maxY + reach;
  /** Island `i`'s edges within reach of box `b`. */
  const edgesNear = (i: number, b: Box) => {
    const out: [Pt, Pt][] = [];
    for (const ring of islands[i]!)
      for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
        const p = ring[j]!;
        const q = ring[k]!;
        if (near(b, bboxOfPoints([p, q]))) out.push([p, q]);
      }
    return out;
  };
  const joined = new Set<number>();
  for (let i = 0; i < islands.length; i++)
    for (let j = i + 1; j < islands.length; j++) {
      const a = boxes[i]!;
      if (!near(boxes[j]!, a)) continue;
      const mine = edgesNear(i, boxes[j]!);
      const theirs = mine.length ? edgesNear(j, a) : [];
      if (mine.some(([p, q]) => theirs.some(([r, s]) => segmentDistance(p, q, r, s) < reach))) {
        joined.add(i);
        joined.add(j);
      }
    }
  return joined.size;
}

/**
 * A logo's islands (its own frame) as they print `size` mm tall: specks left off, and no more
 * than `LOGO_PRINT.islands` (the biggest kept, in their order). How many of each went, and how
 * many of those kept the worker joins to another (`joined`: closer than `LOGO_PRINT.gap`), for
 * the status line.
 */
export function printableLogo(unit: Ring[][], size: number): { islands: Ring[][]; dropped: number; capped: number; joined: number } {
  const kept = keptLogo(unit, size);
  const h = heightOf(unit);
  return { ...kept, joined: h > 0 && size > 0 ? joinedCount(kept.islands, (LOGO_PRINT.gap * h) / size) : 0 };
}

function keptLogo(unit: Ring[][], size: number): { islands: Ring[][]; dropped: number; capped: number } {
  const h = heightOf(unit);
  if (!(h > 0) || !(size > 0)) return { islands: [], dropped: 0, capped: 0 };
  const k = size / h;
  const speck = LOGO_PRINT.speck / k;
  const kept = unit.filter((isl) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of isl[0] ?? []) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return x1 - x0 >= speck || y1 - y0 >= speck;
  });
  const dropped = unit.length - kept.length;
  if (kept.length <= LOGO_PRINT.islands) return { islands: kept, dropped, capped: 0 };
  const big = new Set(
    kept
      .map((isl, i) => ({ i, a: areaOf(isl[0] ?? []) }))
      .sort((p, q) => q.a - p.a)
      .slice(0, LOGO_PRINT.islands)
      .map((x) => x.i),
  );
  return { islands: kept.filter((_, i) => big.has(i)), dropped, capped: kept.length - LOGO_PRINT.islands };
}

/** What the status line says when a logo lost parts to print, or had parts joined. */
export function logoNotes(r: { dropped: number; capped: number; joined?: number }): string[] {
  const out: string[] = [];
  if (r.dropped) out.push(`Specks under ${LOGO_PRINT.speck} mm left off your logo`);
  if (r.capped) out.push(`Your logo kept to its ${LOGO_PRINT.islands} biggest parts`);
  if (r.joined) out.push(`Gaps under ${LOGO_PRINT.gap} mm in your logo closed`);
  return out;
}

/** Islands as SVG path data for `viewBox="-0.5 -0.5 1 1"` (Y down), drawn non-zero: a picture
 *  of the logo for its chip. */
export function logoPath(unit: Ring[][]): string {
  const f = (v: number) => String(Math.round(v * 10000) / 10000);
  return unit
    .flat()
    .filter((r) => r.length >= 3)
    .map((r) => `M${r.map(([x, y]) => `${f(x)} ${f(-y)}`).join('L')}Z`)
    .join('');
}
