// Your logo in the worker, where manifold is. Two jobs:
//
//   shapeLogo   the traced outlines made one clean drawing in its own frame (centred, longest
//               side 1, y up): shapes that overlap joined into one, and with Invert, turned
//               inside out: a plate with the logo cut out of it
//   closeGaps   at the size it prints, the gaps between its parts too narrow for a nozzle line
//               closed, so the parts either side print as one
import { csOf, withScope } from '@vostok/manifold';
import { fromCS, toCS } from '@vostok/laser/csg2d';
import { roundedRectRing } from '@vostok/shapes';
import type { Ring } from '@vostok/turned';

/** Invert's plate: this far past the logo on every side, its corners this round; shares of the
 *  logo's longest side. */
export const LOGO_FRAME = { margin: 0.1, corner: 0.12 } as const;

function boxOf(islands: Ring[][]) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const isl of islands)
    for (const ring of isl)
      for (const [x, y] of ring) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  return { x0, x1, y0, y1 };
}

/** Centred on its box, longest side 1. */
function toUnit(islands: Ring[][]): Ring[][] {
  if (!islands.length) return [];
  const b = boxOf(islands);
  const k = 1 / Math.max(b.x1 - b.x0, b.y1 - b.y0, 1e-9);
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  return islands.map((isl) => isl.map((ring) => ring.map(([x, y]) => [(x - cx) * k, (y - cy) * k] as [number, number])));
}

/** The traced islands (any frame, y up, outer then holes, any winding) joined into one drawing,
 *  inverted when asked, in the symbol frame. Empty in, empty out. */
export function shapeLogo(wasm: any, islands: Ring[][], invert: boolean): Ring[][] {
  const live = islands.filter((isl) => (isl[0]?.length ?? 0) >= 3);
  if (!live.length) return [];
  return withScope((keep) => {
    let cs = toCS(wasm, live, keep);
    if (invert) {
      const b = boxOf(live);
      const side = Math.max(b.x1 - b.x0, b.y1 - b.y0);
      const m = LOGO_FRAME.margin * side;
      const w = b.x1 - b.x0 + 2 * m;
      const h = b.y1 - b.y0 + 2 * m;
      const frame = keep(csOf(wasm, [roundedRectRing(w, h, LOGO_FRAME.corner * side, 10, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2])]));
      cs = keep(frame.subtract(cs));
    }
    return toUnit(fromCS(cs, keep) as Ring[][]);
  });
}

/** Islands in mm with every gap under `gap` mm closed (out by half of it, back in): parts that
 *  close join, convex corners stay sharp, inside corners round by half the gap. */
export function closeGaps(wasm: any, islands: Ring[][], gap: number): Ring[][] {
  if (!islands.length || !(gap > 0)) return islands;
  return withScope((keep) => {
    const cs = toCS(wasm, islands, keep);
    const closed = keep(keep(cs.offset(gap / 2, 'Round', 2, 32)).offset(-gap / 2, 'Round', 2, 32));
    return fromCS(closed, keep) as Ring[][];
  });
}
