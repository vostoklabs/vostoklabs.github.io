// Walls that curve: an outline carried through a profile, moving in and out as it rises, the way a
// potter's wheel does for a circle. Bowls, soft boxes and lids are each one closed skin made here,
// with nothing to cut out afterwards.
import { loftSolid, type Level, type Step } from '@vostok/manifold';
import type { Kit } from '../kit/kit';
import { ringArea, type Ring, type Section } from '../kit/section';
import type { Solid } from '../kit/solid';

export { bendSteps as bend, type Step } from '@vostok/manifold';

/** Part of the way round the skin: one outline and the steps it takes. */
export interface Run {
  of: Section;
  steps: Step[];
  /** Rounds the outline's corners to at least this at every step, so a heart's point stays soft
   *  however far in it goes. */
  soft?: number;
}

/**
 * One closed skin: starts with a face looking down, follows the runs, and ends with a face looking
 * up. Up the outside, over the rim and down the inside is a bowl. `through` is cut straight from
 * the first face to the last, which it must lie inside of: letters through a floor.
 */
export function loft(k: Kit, runs: Run[], through?: Section): Solid {
  const levels: Level[] = [];
  for (const run of runs) {
    const made = new Map<string, Ring>();
    for (const [inset, z] of run.steps) {
      const key = inset.toFixed(3);
      let ring = made.get(key);
      if (!ring) {
        ring = run.of.grow(-inset).roundOut(run.soft ?? 0).simplify(0.012).rings().reduce((a, b) => (ringArea(b) > ringArea(a) ? b : a));
        made.set(key, ring);
      }
      levels.push({ ring, z });
    }
  }
  return k.solid(loftSolid(k.wasm, levels, through?.simplify(0.01).rings()));
}
