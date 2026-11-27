/*
  The maths of `profileEditor()`, with no DOM: the rules a profile keeps, and the curve drawn
  through its points.

  A profile is one repeat of a repeating cross-section. Each point is `[u, depth]`: `u` from 0 to
  1 across the repeat, left to right; `depth` from 0 (the crest, drawn at the top) to 1 (the
  deepest, at the bottom). The first and last points are the joins with the repeats either side,
  so they sit at u = 0 and u = 1 and have one depth between them.
*/

export type ProfilePoint = [u: number, depth: number];

export interface ProfileValue {
  points: ProfilePoint[];
  /** A smooth curve through the points instead of straight lines with sharp corners. */
  round: boolean;
}

/** The fewest points a profile has: the two joins and one between them. */
export const PROFILE_MIN_POINTS = 3;
/** The most: the two joins and seven between them. */
export const PROFILE_MAX_POINTS = 9;
/** How close two neighbouring points may come across the repeat, as a share of it. */
export const PROFILE_GAP = 0.02;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * The points as a profile can hold them, or null when there is no profile in them.
 *
 * Each depth and position is pulled into 0..1, the points are put in order across the repeat,
 * the first moves to u = 0 and the last to u = 1, the last takes the first's depth, and a point
 * closer than `PROFILE_GAP` to the one before it (or to the far join) is dropped. Fewer than
 * `PROFILE_MIN_POINTS` or more than `PROFILE_MAX_POINTS` left is null. A list that already keeps
 * the rules comes back with the same numbers.
 */
export function cleanProfile(points: unknown): ProfilePoint[] | null {
  if (!Array.isArray(points)) return null;
  const given: ProfilePoint[] = [];
  for (const p of points as unknown[]) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const u = Number(p[0]);
    const d = Number(p[1]);
    if (Number.isFinite(u) && Number.isFinite(d)) given.push([clamp01(u), clamp01(d)]);
  }
  if (given.length < PROFILE_MIN_POINTS) return null;
  given.sort((a, b) => a[0] - b[0]);
  const join = given[0]![1];
  const out: ProfilePoint[] = [[0, join]];
  for (const [u, d] of given.slice(1, -1)) {
    if (u - out[out.length - 1]![0] >= PROFILE_GAP && 1 - u >= PROFILE_GAP) out.push([u, d]);
  }
  out.push([1, join]);
  return out.length >= PROFILE_MIN_POINTS && out.length <= PROFILE_MAX_POINTS ? out : null;
}

/** Whether two lists hold the same numbers. */
export function samePoints(a: readonly (readonly number[])[], b: readonly (readonly number[])[]): boolean {
  return a.length === b.length && a.every((p, i) => Object.is(p[0], b[i]?.[0]) && Object.is(p[1], b[i]?.[1]));
}

/**
 * Catmull-Rom's slope at point i: from the point before it to the point after it. At a join the
 * points either side come from the neighbouring repeats, so the curve leaves one repeat at the
 * slope it enters the next.
 */
function slopeAt(p: readonly (readonly number[])[], i: number): number {
  const n = p.length;
  const before = i === 0 ? [p[n - 2]![0]! - 1, p[n - 2]![1]!] : p[i - 1]!;
  const after = i === n - 1 ? [p[1]![0]! + 1, p[1]![1]!] : p[i + 1]!;
  return (after[1]! - before[1]!) / (after[0]! - before[0]!);
}

/**
 * The depth of a profile at `u`, repeating: u = 1.25 is u = 0.25 of the next repeat.
 *
 * Straight: the line between the two points either side. Round: the Catmull-Rom curve through
 * every point (a cubic between each pair, its slopes from the neighbours, smooth across the
 * joins), held inside 0..1 where it would swing past the crest or the deepest. The curve is a
 * function of `u`, so it never folds back over itself however unevenly the points are spread.
 * This is the curve `profileEditor()` draws: a model built from the same profile should sample
 * it here.
 */
export function profileDepthAt(value: { points: readonly (readonly number[])[]; round: boolean }, u: number): number {
  const p = value.points;
  const t = u - Math.floor(u);
  let i = 0;
  while (i < p.length - 2 && t > p[i + 1]![0]!) i++;
  const [u0, d0] = p[i]! as [number, number];
  const [u1, d1] = p[i + 1]! as [number, number];
  const h = u1 - u0;
  const s = h > 0 ? (t - u0) / h : 0;
  if (!value.round) return d0 + (d1 - d0) * s;
  const s2 = s * s;
  const s3 = s2 * s;
  const d =
    (2 * s3 - 3 * s2 + 1) * d0 +
    (s3 - 2 * s2 + s) * h * slopeAt(p, i) +
    (-2 * s3 + 3 * s2) * d1 +
    (s3 - s2) * h * slopeAt(p, i + 1);
  return clamp01(d);
}

/*
  An outline (`profileEditor({ outline })`) is the half outline of a shape turned round an axis:
  each point is `[x, y]` in real units, `x` out from the axis and `y` up from the floor. The
  points rise in `y`; the first is on the floor, and the last may be where a neck starts.
*/

/** What an outline is held to: its frame, its count of points, and its neck. */
export interface OutlineRules {
  /** How far from the axis a point may go. */
  width: number;
  /** How high the frame reaches. */
  height: number;
  minPoints: number;
  maxPoints: number;
  /** The last point stays at least `radius` from the axis and `height` under the frame's top. */
  neck: { radius: number; height: number } | null;
}

/**
 * The points as an outline can hold them, or null when there is no outline in them.
 *
 * Each point is made numbers, the points are put in order up the outline, the first moves to the
 * floor, every point is pulled into the frame (the last also out to the neck's radius and under
 * its height), and a point less than 0.01 above the one under it is dropped. Fewer than
 * `minPoints` or more than `maxPoints` left is null. A list that already keeps the rules comes
 * back with the same numbers.
 */
export function cleanOutline(points: unknown, rules: OutlineRules): ProfilePoint[] | null {
  if (!Array.isArray(points)) return null;
  const given: ProfilePoint[] = [];
  for (const p of points as unknown[]) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const x = Number(p[0]);
    const y = Number(p[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) given.push([x, y]);
  }
  given.sort((a, b) => a[1] - b[1]);
  const top = rules.height - (rules.neck?.height ?? 0);
  const out: ProfilePoint[] = [];
  for (const [x, y] of given) {
    const up = out.length ? Math.min(top, Math.max(0, y)) : 0;
    if (out.length && up - out[out.length - 1]![1] < 0.01) continue;
    out.push([Math.min(rules.width, Math.max(0, x)), up]);
  }
  const last = out[out.length - 1];
  if (last && rules.neck) last[0] = Math.max(last[0], Math.min(rules.neck.radius, rules.width));
  return out.length >= rules.minPoints && out.length <= rules.maxPoints ? out : null;
}

/** How far out a line through `line` (points rising in y) is at height `y`, straight between
 *  them; held at its ends beyond them. */
export function outlineXAt(line: readonly (readonly number[])[], y: number): number {
  const n = line.length;
  if (!n) return 0;
  if (y <= line[0]![1]!) return line[0]![0]!;
  if (y >= line[n - 1]![1]!) return line[n - 1]![0]!;
  let i = 0;
  while (i < n - 2 && line[i + 1]![1]! < y) i++;
  const [x0, y0] = line[i]! as [number, number];
  const [x1, y1] = line[i + 1]! as [number, number];
  return y1 > y0 ? x0 + ((x1 - x0) * (y - y0)) / (y1 - y0) : x1;
}

/**
 * The surface of a profile from `from` to `to` (in repeats, so -0.5 is half a repeat to the
 * left), as points to draw a line through: every point of the profile in the span, and on a
 * round profile `perSpan` steps between each pair.
 */
export function profileOutline(value: ProfileValue, from: number, to: number, perSpan = 16): ProfilePoint[] {
  const p = value.points;
  const us = [from, to];
  for (let k = Math.floor(from); k <= Math.ceil(to); k++) {
    for (let i = 0; i < p.length - 1; i++) {
      const u0 = p[i]![0] + k;
      const u1 = p[i + 1]![0] + k;
      const steps = value.round ? perSpan : 1;
      for (let j = 0; j < steps; j++) us.push(u0 + ((u1 - u0) * j) / steps);
    }
  }
  const inside = us.filter((u) => u >= from && u <= to).sort((a, b) => a - b);
  const kept = inside.filter((u, i) => i === 0 || u - inside[i - 1]! > 1e-9);
  return kept.map((u): ProfilePoint => [u, profileDepthAt(value, u)]);
}
