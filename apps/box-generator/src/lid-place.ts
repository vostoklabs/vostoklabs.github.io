import { bboxOf, mapShapes, type Shapes } from '@vostok/shapes';
import { roundedBoxRing } from './geometry/primitives';
import type { LidItem } from './lid-items';

/*
  Where a lid element's shapes go on the lid: the one transform the build uses, kept apart from
  the fonts and symbols that make the shapes, so the Lid view and the tests read the same sums.
*/

export const PLAQUE_CORNER = 2;

export interface PlaceOptions {
  targetW: number;
  targetH: number;
  scale: number;
  rotateDeg: number;
  dx: number;
  dy: number;
  /** Scale the artwork to a share of the lid; without it the artwork keeps its size and only
   *  shrinks when it would not fit. */
  fit: boolean;
}

export interface Placed {
  /** One placed group per group given, in the same order. */
  groups: Shapes[];
  /** A rounded rectangle round the whole element, turned and moved with it. */
  frame: (grow: number) => Shapes;
}

/** How an element is put on a lid whose safe face is `safeW` x `safeH`: text keeps its size,
 *  an icon takes a share of 90 % of the face, a picture 92 %. */
export function placeOptionsOf(item: LidItem, safeW: number, safeH: number): PlaceOptions {
  const share = item.kind === 'symbol' ? 0.9 : 0.92;
  return {
    targetW: safeW * share,
    targetH: safeH * share,
    scale: item.scale,
    rotateDeg: item.rotate,
    dx: item.offsetX,
    dy: item.offsetY,
    fit: item.kind !== 'text',
  };
}

/**
 * Put shapes on the lid: centred, scaled, turned anticlockwise and moved, all groups by the one
 * transform so the colours of a picture stay in register.
 */
export function place(groups: Shapes[], opts: PlaceOptions): Placed | null {
  const all = groups.flat();
  if (!all.length) return null;
  const b = bboxOf(all);
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  if (w < 1e-4 || h < 1e-4) return null;

  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const room = Math.min(opts.targetW / w, opts.targetH / h);
  const k = opts.fit ? room * opts.scale : Math.min(1, room);

  const rad = (opts.rotateDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const turn = ([ux, uy]: [number, number]): [number, number] => [ux * cos - uy * sin + opts.dx, ux * sin + uy * cos + opts.dy];

  return {
    groups: groups.map((g) => mapShapes(g, ([x, y]) => turn([(x - cx) * k, (y - cy) * k]))),
    frame: (grow) => {
      const hw = (w * k) / 2 + grow;
      const hh = (h * k) / 2 + grow;
      const ring = roundedBoxRing(-hw, hw, -hh, hh, Math.min(PLAQUE_CORNER, hw, hh), 6);
      return [[ring.map(turn)]];
    },
  };
}
