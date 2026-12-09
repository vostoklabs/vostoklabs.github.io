// The small pictures on the rail's picture tiles: drawings of what each choice does, as SVG data
// URLs. Grey on the tile's own background, so they read in the light and the dark theme.
import { solve, type Layout } from '@vostok/layout';
import { HOOK_PLATE, HOOK_PLATE_SPAN, hookLines, type HookShape } from './geometry/hook';

export const INK = '#8a94a6';
export const FILL = `fill="${INK}" fill-opacity=".3" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"`;
export const url = (w: number, h: number, body: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;

/** A bin's side: the box turned forward by `deg` as a whole, its opening toward you, its back
 *  upright against the board and its foot flat on the bed, the room between them solid. */
export function leanPicture(deg: number): string {
  const a = (deg * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
  // The box, side on: `d` deep, `h` tall, walls `t`; the board's face at x0, the bed at y0.
  const d = 22, h = 24, t = 2.6, x0 = 14, y0 = 38;
  // A point of the box (forward of its back face, up from its floor) where the turn puts it.
  const at = (fwd: number, up: number) => `${(x0 + fwd * c + up * s).toFixed(1)} ${(y0 + fwd * s - up * c - d * s).toFixed(1)}`;
  const top = (h * c + d * s).toFixed(1);
  const side = `M${x0} ${y0}V${(y0 - +top).toFixed(1)}L${at(0, h)}L${at(t, h)}L${at(t, t)}L${at(d - t, t)}L${at(d - t, h)}L${at(d, h)}L${at(d, 0)}Z`;
  return url(64, 44, `<rect x="${x0 - 5}" y="4" width="4" height="36" rx="1" fill="${INK}"/><path d="${side}" ${FILL}/>`);
}

/** A bin's side: the front full height, or dropped to a lip. */
export function frontPicture(low: boolean): string {
  // Side view: a full front is a U; a low one keeps its back full height and drops to a lip.
  const side = low ? 'M14 8V38H48V27H19V8Z' : 'M14 8V38H48V8H45.6V35.6H16.4V8Z';
  return url(64, 44, `<rect x="9" y="4" width="4" height="36" rx="1" fill="${INK}"/><path d="${side}" ${FILL}/>`);
}

/** The back of a bin against the board: barbed clips, or hooks with their lips down. */
export function hangPicture(kind: 'clips' | 'hooks'): string {
  const board = `<rect x="22" y="3" width="6" height="38" rx="1" fill="${INK}" fill-opacity=".55"/>`;
  const bin = `<rect x="4" y="7" width="18" height="30" rx="2" ${FILL}/>`;
  const one = (y: number) =>
    kind === 'clips'
      ? `<path d="M22 ${y}h9l3 -2.5M31 ${y}l3 2.5" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<path d="M22 ${y}h10v8" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  return url(44, 44, bin + board + one(12) + one(28));
}

/** A hook from the side: its plate against the board, and the line of its arm. */
export function hookPicture(shape: HookShape): string {
  const k = 0.68, x0 = 14, y0 = 41;
  const at = ([y, z]: readonly [number, number]) => `${(x0 - y * k).toFixed(1)} ${(y0 - z * k).toFixed(1)}`;
  const arms = hookLines(shape, 44)
    .map((l) => `<path d="M${l.map(at).join('L')}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join('');
  const top = y0 - HOOK_PLATE_SPAN.high * k, low = y0 - HOOK_PLATE_SPAN.low * k;
  return url(64, 44, `<rect x="9" y="3" width="4" height="38" rx="1" fill="${INK}"/><rect x="${x0}" y="${top.toFixed(1)}" width="${(HOOK_PLATE * k).toFixed(1)}" height="${(low - top).toFixed(1)}" rx="1" ${FILL}/>${arms}`);
}

/** A layout seen from above, from its solved sections. */
export function layoutPicture(layout: Layout): string {
  const rects = solve(layout, { x: 0, y: 0, w: 40, d: 30 }, { divider: 2.4, minSection: 1 }).map((p) => p.rect);
  return url(46, 36, `<rect x="1" y="1" width="44" height="34" rx="3" fill="${INK}" fill-opacity=".45" stroke="${INK}" stroke-width="1.2"/>${rects
    .map((r) => `<rect x="${r.x + 3}" y="${r.y + 3}" width="${r.w}" height="${r.d}" rx="1.4" fill="#101620" fill-opacity=".85"/>`)
    .join('')}`);
}
