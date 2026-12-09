/**
 * Opening a box by hand: where along its travel a grabbed point comes nearest the pointer.
 *
 * `path` is the grabbed point on screen at evenly spaced steps of the travel, closed first and
 * open last; the answer is a place on that travel, 0 closed to 1 open.
 *
 * A lid that waits while its latches turn sits on one spot for a stretch of the travel, so
 * nearness alone cannot place it. A step along the travel has to earn itself in pixels: among
 * spots as near the pointer, the one nearest `from` (where the travel stands now) wins.
 */
const STICK = 0.05;

export function travelNearest(
  path: readonly (readonly [number, number])[],
  x: number,
  y: number,
  from: number,
): number {
  const last = path.length - 1;
  if (last < 1) return from;
  let length = 0;
  for (let i = 0; i < last; i++) {
    length += Math.hypot(path[i + 1]![0] - path[i]![0], path[i + 1]![1] - path[i]![1]);
  }
  // Seen end on, the travel is a dot on screen and the pointer cannot say where along it.
  if (length < 1) return from;
  const reluctance = (length * STICK) ** 2;

  let best = from;
  let bestCost = Infinity;
  for (let i = 0; i < last; i++) {
    const [ax, ay] = path[i]!;
    const dx = path[i + 1]![0] - ax;
    const dy = path[i + 1]![1] - ay;
    const len2 = dx * dx + dy * dy;
    const lo = i / last;
    const hi = (i + 1) / last;
    let t: number;
    let px = ax;
    let py = ay;
    if (len2 < 1e-9) {
      // Standing still here: every place on this step is as near, so the nearest to `from`.
      t = Math.min(hi, Math.max(lo, from));
    } else {
      const u = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2));
      t = lo + u / last;
      px = ax + u * dx;
      py = ay + u * dy;
    }
    const cost = (x - px) ** 2 + (y - py) ** 2 + reluctance * (t - from) ** 2;
    if (cost < bestCost) {
      bestCost = cost;
      best = t;
    }
  }
  return best;
}
