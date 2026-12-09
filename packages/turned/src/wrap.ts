/*
  Raised words wrapped round a turned body, printed in a second colour.

  One cylinder per line, at that line's baseline: a point (x, y) of the line's islands, in mm at
  the fitted cap with x along the line and y up from the baseline, goes to

    theta = line.theta + x / rho        rho = the body's radius at the baseline
    s     = line.baselineS + y          arc length up the outline: heights along the surface
    P     = profile(s) + t · n(s), turned by theta

  so a stem stays on one meridian, a width is exact at the baseline, and +x reads left to right
  seen from outside. A curved band of a sphere mapped by latitude would shrink a line by its
  cosine, and theta = x / r(y) would shear every stem; one cylinder per line does neither.

  The letters run from t = -key, into the wall, to t = +raise. The app subtracts this same solid
  from the body: the body gets the pocket, the letters keep their 0.4 mm key, and the two 3MF parts
  touch without overlapping, so no slicer has to decide whose an overlap is. No letter island, an
  i's dot included, can fall off: each one sits in its own pocket.

  The words live on the printable band: the stretch of the outline around the widest point where
  the surface is at least `bandAlpha` from horizontal. Lower than that a raised letter's underside
  becomes a flat ledge. The block is fitted there: made smaller when it is taller than the band or
  a line is longer than `arcShare` of the way round, refused under `capMin`.

  The layout is plain numbers; only `wrapSolid` touches manifold.
*/
import { csOf, extrude, warp, withScope } from '@vostok/manifold';
import type { BodyOutline } from './body';
import type { ReliefPatch } from './relief';

/** The fixed numbers of wrapped words, mm and degrees. */
export const WRAP = {
  /** Smallest cap height that prints: a bold face's strokes reach 0.8 mm, two nozzle lines. */
  capMin: 5,
  /** The first screen's cap height: "Merry Christmas 2026" on a 70 mm Classic. */
  capDefault: 6,
  /** How far the letters stand out. Above 0.8 their undersides would need a bevel. */
  raiseMin: 0.4,
  raiseMax: 0.8,
  /** How far each letter is keyed into the wall (and the body pocketed). */
  key: 0.4,
  /** A line may reach this share of the way round its baseline. */
  arcShare: 0.7,
  /** The band: the surface at least this far from horizontal, degrees. */
  bandAlpha: 55,
  /** Baseline to baseline, × cap. */
  lineSpacing: 1.5,
  /** Least gap between one line's ink and the next, mm: closer, the two colours merge. */
  lineGap: 0.6,
  lineMax: 3,
  /** No letter within this far below where the shoulder reaches the neck, mm along the surface. */
  neckClear: 4,
  /** No letter lower than this above the bed, mm: the solid foot. */
  footClear: 3,
  /** Largest gap a flat facet of a letter may leave against the surface it follows, mm. */
  tol: 0.02,
} as const;

/** One laid-out line, measured at a cap height of 1 mm: its ink width, and how far its ink rises
 *  above and falls below the baseline (descent positive). The app measures it from the font. */
export interface WrapLineMetrics {
  width: number;
  ascent: number;
  descent: number;
}

export interface WrapLayoutOptions {
  /** 1–3, line 1 on top. */
  lines: WrapLineMetrics[];
  /** Asked cap height, mm. */
  cap: number;
  /** Baseline to baseline, × cap. Default `WRAP.lineSpacing`. Never closer than the two lines'
   *  ink plus `WRAP.lineGap`. */
  lineSpacing?: number;
  /** Degrees; 0 = the block's centre faces -Y (the printer's front, the viewer); positive turns
   *  it counter-clockwise seen from above. */
  around?: number;
  /** mm along the surface from the band's default centre, + up. */
  upDown?: number;
  /** The block's default centre (where `upDown` 0 puts it), s along the outline, kept to the
   *  printable stretch round the widest point. Default: the middle of the widest part. For words
   *  that look centred from where the body is seen, `wrapHome()`. */
  homeS?: number;
  /** The raise `wrapSolid` will be given; only `zRange` reads it. Default `WRAP.raiseMax`. */
  raise?: number;
  /**
   * Fit to the front, as the body is seen: a line reaching more than `share` of the way round
   * makes the block smaller, down to `floor` mm (never under `capMin`), before it runs on round
   * the sides; past that `arcShare` holds as before. Being fitted to the front is a choice, not a
   * problem: it adds no note. Without it, nothing changes.
   */
  front?: { share: number; floor: number };
}

/** Same format as the relief core's ReliefMask: theta radians from +x counter-clockwise, s = arc
 *  length mm along outline.outer from the foot edge. theta0 < theta1, and the span may cross ±π:
 *  theta is inside when (theta - theta0) mod 2π <= theta1 - theta0. */
export interface WrapMask {
  theta0: number;
  theta1: number;
  s0: number;
  s1: number;
  /** A smooth patch of the ink's own shape (`wrapPatches`); the box is then where it reaches. */
  patch?: ReliefPatch;
}

export interface WrapLine {
  /** Where the baseline runs, s along the outline. */
  baselineS: number;
  /** The body's radius at the baseline: the line's cylinder. */
  rho: number;
  /** The line's centre, radians from +x counter-clockwise, in (-π, π]. */
  theta: number;
  /** Half the ink width, radians: ink width × cap / 2 / rho. */
  halfAngle: number;
  /** The line's ink, bottom and top, s along the outline. */
  s0: number;
  s1: number;
}

export interface WrapLayout {
  /** As fitted. */
  cap: number;
  lines: WrapLine[];
  /** One per line: its ink rect (the relief core grows it itself). */
  masks: WrapMask[];
  /** The printable band, s range. */
  band: [number, number];
  /** Lowest and highest z of any letter, pocket included (for the colour-change estimate). */
  zRange: [number, number];
  shrunk: boolean;
  moved: boolean;
  /** The block's place as built, mm along the surface from the band's default centre: `upDown`,
   *  clamped to the band. For keeping a control in step. */
  upDown: number;
  /** Customer words, or null. A refused layout still carries its lines, at the cap they would
   *  need (or the cap asked, when that is under `capMin`): show it, never export it. */
  refused: string | null;
  notes: string[];
}

export type Ring = [number, number][];

const TOO_LONG = 'Too long for this size: shorten the line or make the ornament bigger';
const TOO_TALL = 'Too many lines for this size: remove a line or make the ornament bigger';
const NO_ROOM = 'No room for words on this shape';
const rad = (d: number) => (d * Math.PI) / 180;

/** The outer outline by arc length: s, r, z and the unit normal at each point. Shared with
 *  `glue.ts` (not exported from the package). */
export interface Profile {
  S: Float64Array;
  r: Float64Array;
  z: Float64Array;
  nr: Float64Array;
  nz: Float64Array;
}

export function profileOf(o: BodyOutline): Profile {
  const n = o.outer.length;
  const p: Profile = { S: new Float64Array(n), r: new Float64Array(n), z: new Float64Array(n), nr: new Float64Array(n), nz: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    const q = o.outer[i]!;
    if (i) p.S[i] = p.S[i - 1]! + Math.hypot(q.r - p.r[i - 1]!, q.z - p.z[i - 1]!);
    p.r[i] = q.r;
    p.z[i] = q.z;
    p.nr[i] = q.nr;
    p.nz[i] = q.nz;
  }
  return p;
}

/** The segment [i, i + 1] that holds s, clamped to the outline. */
function segmentAt(p: Profile, s: number): number {
  const S = p.S;
  let lo = 0;
  let hi = S.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (S[m]! <= s) lo = m;
    else hi = m;
  }
  return lo;
}

/** r, z, nr, nz at s, into `out`: the outline and its normal interpolated as `bodyMesh` does.
 *  Past either end the end segment carries on straight. */
export function sample(p: Profile, s: number, out: Float64Array): void {
  const i = segmentAt(p, s);
  const j = i + 1;
  const t = (s - p.S[i]!) / (p.S[j]! - p.S[i]! || 1);
  const u = Math.min(1, Math.max(0, t));
  let nr = p.nr[i]! + (p.nr[j]! - p.nr[i]!) * u;
  let nz = p.nz[i]! + (p.nz[j]! - p.nz[i]!) * u;
  const l = Math.hypot(nr, nz) || 1;
  out[0] = p.r[i]! + (p.r[j]! - p.r[i]!) * t;
  out[1] = p.z[i]! + (p.z[j]! - p.z[i]!) * t;
  out[2] = nr / l;
  out[3] = nz / l;
}

/** The stretches of the outline where words may go, as s ranges: steep enough, above the foot,
 *  below the shoulder. */
function stretches(p: Profile, o: BodyOutline): [number, number][] {
  const cosA = Math.cos(rad(WRAP.bandAlpha));
  const n = p.S.length;
  let k = 0;
  while (k < n - 1 && p.z[k]! < o.neckStart) k++;
  const sTop = p.S[k]! - WRAP.neckClear;
  const out: [number, number][] = [];
  let start = -1;
  // No letter under the foot's clearance, or under the body's own floor for words when it has one.
  const floor = Math.max(WRAP.footClear, o.wordsFrom ?? 0);
  for (let i = 0; i <= n; i++) {
    const ok = i < n && Math.abs(p.nz[i]!) <= cosA && p.z[i]! >= floor && p.S[i]! <= sTop;
    if (ok && start < 0) start = i;
    if (!ok && start >= 0) {
      if (i - 1 > start) out.push([p.S[start]!, p.S[i - 1]!]);
      start = -1;
    }
  }
  return out;
}

const gapTo = (b: [number, number], s: number) => (s < b[0] ? b[0] - s : s > b[1] ? s - b[1] : 0);
const nearest = (pool: [number, number][], s: number) => pool.reduce((a, b) => (gapTo(b, s) < gapTo(a, s) ? b : a));

/** The middle of the widest part of a stretch: the equator of a ball, the middle of a barrel. */
function widestIn(p: Profile, b: [number, number]): number {
  let best = -1;
  for (let i = 0; i < p.S.length; i++) if (p.S[i]! >= b[0] && p.S[i]! <= b[1] && (best < 0 || p.r[i]! > p.r[best]!)) best = i;
  if (best < 0) return (b[0] + b[1]) / 2;
  const top = p.r[best]!;
  let a = best;
  let c = best;
  while (a > 0 && p.S[a - 1]! >= b[0] && p.r[a - 1]! >= top - 0.01) a--;
  while (c < p.S.length - 1 && p.S[c + 1]! <= b[1] && p.r[c + 1]! >= top - 0.01) c++;
  return (p.S[a]! + p.S[c]!) / 2;
}

/**
 * Where on the outline the body's middle looks to be, seen from far off at `elevation` degrees
 * above the horizontal, facing the words: s along the outline. From above, the equator of a ball
 * reads well below its middle (its outline's top is the back of the ball, its bottom the front),
 * so words placed there look low. This is the point on the front meridian halfway, on screen,
 * between the body's highest and lowest edge, the neck left out; the one nearest the widest point
 * when there are two. Pass it as `homeS`.
 */
export function wrapHome(outline: BodyOutline, elevation: number): number {
  const p = profileOf(outline);
  const c = Math.cos(rad(elevation));
  const sn = Math.sin(rad(elevation));
  // Screen height of the front meridian, and of the outline's far edge (the back of the body).
  const front = (i: number) => p.z[i]! * c - p.r[i]! * sn;
  let top = -Infinity;
  let bottom = Infinity;
  let wide = 0;
  let last = 0;
  for (let i = 0; i < p.S.length && p.z[i]! <= outline.neckStart; i++) {
    top = Math.max(top, p.z[i]! * c + p.r[i]! * sn);
    bottom = Math.min(bottom, front(i));
    if (p.r[i]! > p.r[wide]!) wide = i;
    last = i;
  }
  const mid = (top + bottom) / 2;
  // Every crossing of the front meridian through the middle; the nearest to the widest point wins.
  let best = p.S[wide]!;
  let gap = Infinity;
  for (let i = 0; i < last; i++) {
    const a = front(i) - mid;
    const b = front(i + 1) - mid;
    if (a === 0 || a * b < 0) {
      const s = p.S[i]! + ((p.S[i + 1]! - p.S[i]!) * a) / (a - b || 1);
      if (Math.abs(s - p.S[wide]!) < gap) {
        gap = Math.abs(s - p.S[wide]!);
        best = s;
      }
    }
  }
  return best;
}

/** An angle in (-π, π]. */
function wrapAngle(a: number): number {
  const t = a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
  return t <= -Math.PI ? t + 2 * Math.PI : t;
}

/**
 * Where the words go and how big: each line's baseline, cylinder and angle, the band, the masks
 * for the relief, and whether the block had to be made smaller, moved, or refused. Plain
 * numbers, no WASM.
 */
export function wrapLayout(outline: BodyOutline, o: WrapLayoutOptions): WrapLayout {
  const m = o.lines;
  const n = m.length;
  if (n > WRAP.lineMax) throw new Error(`wrapLayout: at most ${WRAP.lineMax} lines, not ${n}`);
  const p = profileOf(outline);
  const sp = o.lineSpacing ?? WRAP.lineSpacing;
  const capAsk = o.cap;
  const up = o.upDown ?? 0;
  const theta = wrapAngle(-Math.PI / 2 + rad(o.around ?? 0));
  const raise = o.raise ?? WRAP.raiseMax;
  const empty = (band: [number, number], refused: string | null): WrapLayout => ({
    cap: capAsk, lines: [], masks: [], band, zRange: [0, 0], shrunk: false, moved: false, upDown: 0, refused, notes: [],
  });

  // The block at cap c: baselines down from line 1's at 0, its ink's top and bottom, and the
  // middle of its capitals (line 1's cap height to the last baseline), which it is placed by: a
  // descender typed into a line does not move the words.
  const stack = (c: number) => {
    const y = [0];
    for (let i = 1; i < n; i++) y.push(y[i - 1]! - Math.max(sp * c, (m[i - 1]!.descent + m[i]!.ascent) * c + WRAP.lineGap));
    const last = y[n - 1]!;
    return { y, top: m[0]!.ascent * c, bottom: last - m[n - 1]!.descent * c, mid: (c + last) / 2 };
  };
  const height = (c: number) => {
    const k = stack(c);
    return k.top - k.bottom;
  };

  const all = stretches(p, outline);
  if (!n) return empty(all[0] ?? [0, 0], null);
  const usable = all.filter((b) => b[1] - b[0] >= height(WRAP.capMin));
  const pool = usable.length ? usable : all.length ? [all.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a))] : [];
  if (!pool.length) return empty([0, 0], NO_ROOM);
  // Home is the stretch round the widest point (below the neck); the asked place picks the band.
  let wide = 0;
  for (let i = 0; i < p.S.length && p.z[i]! < outline.neckStart; i++) if (p.r[i]! > p.r[wide]!) wide = i;
  const home = nearest(pool, p.S[wide]!);
  const widest = widestIn(p, home);

  const at = new Float64Array(4);
  /** The block at cap c with its default centre at c0 (kept to the home stretch), then moved by
   *  `upDown` onto the band nearest where it was asked to go. */
  const place = (c: number, c0: number) => {
    const k = stack(c);
    const band = nearest(pool, c0 + up);
    // The centres that keep the block's ink inside a stretch.
    const clampTo = (b: [number, number], v: number) => {
      const lo = b[0] - (k.bottom - k.mid);
      const hi = b[1] - (k.top - k.mid);
      return lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi);
    };
    const def = clampTo(home, c0);
    const asked = def + up;
    const centre = clampTo(band, asked);
    const lines: WrapLine[] = k.y.map((y, i) => {
      const baselineS = centre + y - k.mid;
      sample(p, baselineS, at);
      const rho = at[0]!;
      return { baselineS, rho, theta, halfAngle: (m[i]!.width * c) / 2 / rho, s0: baselineS - m[i]!.descent * c, s1: baselineS + m[i]!.ascent * c };
    });
    return { lines, band, moved: Math.abs(centre - asked) > 1e-6, upDown: centre - def };
  };

  // Fit: smaller while the block is taller than the band or a line reaches too far round. The
  // block's place moves a little with its size, and its cylinders with it, so this repeats.
  const front = o.front;
  const fitAt = (c0: number) => {
    let cap = capAsk;
    // The size the block is meant to be: as asked, or as the front fits it.
    let wanted = capAsk;
    let limit: 'height' | 'arc' | null = null;
    let fit = place(cap, c0);
    for (let it = 0; it < 40; it++) {
      const room = fit.band[1] - fit.band[0];
      if (height(cap) > room) {
        let lo = 0;
        let hi = cap;
        for (let b = 0; b < 50; b++) {
          const mid = (lo + hi) / 2;
          if (height(mid) <= room) lo = mid;
          else hi = mid;
        }
        cap = lo;
        limit = 'height';
      }
      fit = place(cap, c0);
      if (front) {
        // Smaller until every line stays on the front, never under the floor.
        let kf = Infinity;
        fit.lines.forEach((l, i) => {
          const need = m[i]!.width * cap;
          if (need > 0) kf = Math.min(kf, (front.share * 2 * Math.PI * l.rho) / need);
        });
        const next = Math.max(Math.min(cap, Math.max(front.floor, WRAP.capMin)), cap * (it < 20 ? kf : kf * 0.999));
        if (kf < 1 && next < cap - 1e-9) {
          cap = next;
          wanted = Math.min(wanted, cap);
          continue;
        }
      }
      let k = Infinity;
      fit.lines.forEach((l, i) => {
        const need = m[i]!.width * cap;
        if (need > 0) k = Math.min(k, (WRAP.arcShare * 2 * Math.PI * l.rho) / need);
      });
      if (k >= 1) break;
      cap *= it < 20 ? k : k * 0.999;
      limit = 'arc';
    }
    return { cap, limit, wanted, fit: place(cap, c0) };
  };

  // An asked home stays on the home stretch (on a snowman the middle of the whole body is its
  // waist, and the words belong on the big ball below it), and never costs the words their size:
  // where the body narrows towards it, the block stops on the way, as near to it as fits. Fitted
  // to the front, a block a little smaller there (a tenth at most) still goes: it is fitted to
  // look right from there.
  let res = fitAt(widest);
  if (o.homeS !== undefined) {
    const want = Math.min(Math.max(o.homeS, home[0]), home[1]);
    // Never under the front's floor for it, though: that is a size the words had at the widest.
    const least = front ? Math.max(res.cap * 0.9, Math.min(res.cap, Math.max(front.floor, WRAP.capMin))) : res.cap;
    for (let t = 1; t > 1e-9; t -= 0.1) {
      const r = fitAt(widest + (want - widest) * t);
      if (r.cap >= least - 1e-6) {
        res = r;
        break;
      }
    }
  }
  const { cap, limit, fit } = res;
  const band = fit.band;

  let refused: string | null = null;
  if (!(capAsk >= WRAP.capMin)) refused = `Letters must be at least ${WRAP.capMin} mm tall`;
  else if (cap < WRAP.capMin - 1e-9) refused = limit === 'height' ? TOO_TALL : TOO_LONG;
  const shrunk = cap < res.wanted - 1e-9;
  const notes: string[] = [];
  if (!refused && shrunk) notes.push('Words made smaller to fit');
  if (!refused && fit.moved) notes.push('Words moved onto the printable band');

  // Every z a letter reaches: its ink's s range, from the pocket's floor to its top face.
  let zLo = Infinity;
  let zHi = -Infinity;
  const reach = (s: number) => {
    sample(p, s, at);
    for (const t of [-WRAP.key, raise]) {
      const z = at[1]! + t * at[3]!;
      zLo = Math.min(zLo, z);
      zHi = Math.max(zHi, z);
    }
  };
  for (const l of fit.lines) {
    reach(l.s0);
    reach(l.s1);
    for (let i = 0; i < p.S.length; i++) if (p.S[i]! > l.s0 && p.S[i]! < l.s1) reach(p.S[i]!);
  }

  return {
    cap,
    lines: fit.lines,
    masks: fit.lines.map((l) => ({ theta0: l.theta - l.halfAngle, theta1: l.theta + l.halfAngle, s0: l.s0, s1: l.s1 })),
    band: [band[0], band[1]],
    zRange: [zLo, zHi],
    shrunk,
    moved: fit.moved,
    upDown: fit.upDown,
    refused,
    notes,
  };
}

export const signedArea = (r: Ring) => {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i]!;
    const q = r[(i + 1) % r.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};

/** How a smooth patch is drawn round words or a symbol (`wrapPatches`), mm. */
export interface WrapPatchOptions {
  /** The patch reaches this far past the ink. */
  margin: number;
  /** Gaps between letters and notches in the outline closed round this radius, so the patch is
   *  one rounded shape. */
  round: number;
  /** How far past the patch's edge its field reaches: at least the relief's ramp round it.
   *  Default 4. */
  reach?: number;
  /** The field's grid. Default 0.25. */
  step?: number;
  /**
   * A plate in place of the ink's own shape: one rectangle round the box of all the ink, grown by
   * `margin`, drawn in the unwrapped frame of line 1 (x round the body at its radius, y along the
   * outline), so its upright sides run along meridians and it reads as a rectangle from the
   * front. `corners` rounds its corners by that share of half its shorter side (0 square, 1 a
   * round end), held to 0..1. `turn`, degrees anticlockwise as seen from outside, turns it about
   * the ink's middle, the box taken in the turned frame (a turned symbol's plate turns with it).
   * `round` is not used. Absent: the patch follows the ink, as without it.
   */
  plate?: { corners: number; turn?: number };
}

/** Larger than any squared distance on a grid, finite so the parabolas below stay ordered. */
const FAR = 1e20;

/** One row or column of the squared distance transform (Felzenszwalb and Huttenlocher's lower
 *  envelope of parabolas): out[q] = min over p of (q - p)^2 + f[p], and arg[q] that p. */
function sdt1(f: Float64Array, n: number, out: Float64Array, arg: Int32Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    while (s <= z[k]!) {
      k--;
      s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    out[q] = (q - v[k]!) * (q - v[k]!) + f[v[k]!]!;
    arg[q] = v[k]!;
  }
}

/** Each cell's nearest cell where `on` is set (Euclidean, between centres), as its index; -1
 *  when none is. */
function nearestOn(on: Uint8Array, nx: number, ny: number): Int32Array {
  const g = new Float64Array(nx * ny);
  const rowOf = new Int32Array(nx * ny);
  const m = Math.max(nx, ny);
  const f = new Float64Array(m);
  const out = new Float64Array(m);
  const arg = new Int32Array(m);
  const v = new Int32Array(m);
  const z = new Float64Array(m + 1);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) f[j] = on[j * nx + i] ? 0 : FAR;
    sdt1(f, ny, out, arg, v, z);
    for (let j = 0; j < ny; j++) {
      g[j * nx + i] = out[j]!;
      rowOf[j * nx + i] = arg[j]!;
    }
  }
  const near = new Int32Array(nx * ny).fill(-1);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) f[i] = g[j * nx + i]!;
    sdt1(f, nx, out, arg, v, z);
    for (let i = 0; i < nx; i++) if (out[i]! < FAR / 2) near[j * nx + i] = rowOf[j * nx + arg[i]!]! * nx + arg[i]!;
  }
  return near;
}

/**
 * How far each cell's centre lies from the nearest of some line segments, mm, exactly: not from
 * the nearest cell a segment crosses, which would put a step of the grid into every edge drawn
 * from it. Each segment is filed with the cells it passes near; a cell measures to the segments
 * filed round its own nearest such cell and round those of the four cells beside it (where two
 * stretches of line are near alike far off, the nearest cell may be on either). Cells `exact`
 * leaves out (deep inside or far outside, where nothing reads the field closely) take the distance
 * to that nearest cell's centre, good to most of a cell.
 */
function segmentDistance(seg: Float64Array, x0: number, y0: number, step: number, nx: number, ny: number, exact?: (e: number, roughly: number) => boolean): Float64Array {
  const N = nx * ny;
  const n = seg.length / 4;
  const near2 = (0.75 * step) ** 2;
  const d2 = (px: number, py: number, k: number) => {
    const ax = seg[4 * k]!, ay = seg[4 * k + 1]!;
    const ux = seg[4 * k + 2]! - ax, uy = seg[4 * k + 3]! - ay;
    const l2 = ux * ux + uy * uy;
    let t = l2 > 0 ? ((px - ax) * ux + (py - ay) * uy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - ax - t * ux, dy = py - ay - t * uy;
    return dx * dx + dy * dy;
  };
  // Filed by cell, twice over: count, then fill (start[e] .. start[e + 1] in `list`).
  const start = new Int32Array(N + 1);
  const box = new Int32Array(4 * n);
  let filed = new Int32Array(0);
  for (let pass = 0; pass < 2; pass++) {
    const fill = pass === 1 ? new Int32Array(start) : null;
    const list = pass === 1 ? new Int32Array(start[N]!) : null;
    for (let k = 0; k < n; k++) {
      if (pass === 0) {
        box[4 * k] = Math.max(0, Math.floor((Math.min(seg[4 * k]!, seg[4 * k + 2]!) - x0) / step - 0.5));
        box[4 * k + 1] = Math.min(nx - 1, Math.ceil((Math.max(seg[4 * k]!, seg[4 * k + 2]!) - x0) / step + 0.5));
        box[4 * k + 2] = Math.max(0, Math.floor((Math.min(seg[4 * k + 1]!, seg[4 * k + 3]!) - y0) / step - 0.5));
        box[4 * k + 3] = Math.min(ny - 1, Math.ceil((Math.max(seg[4 * k + 1]!, seg[4 * k + 3]!) - y0) / step + 0.5));
      }
      for (let j = box[4 * k + 2]!; j <= box[4 * k + 3]!; j++)
        for (let i = box[4 * k]!; i <= box[4 * k + 1]!; i++) {
          if (d2(x0 + i * step, y0 + j * step, k) > near2) continue;
          const e = j * nx + i;
          if (pass === 0) start[e + 1]!++;
          else list![fill![e]!++] = k;
        }
    }
    if (pass === 0) for (let e = 0; e < N; e++) start[e + 1]! += start[e]!;
    else filed = list!;
  }
  const on = new Uint8Array(N);
  for (let e = 0; e < N; e++) on[e] = start[e + 1]! > start[e]! ? 1 : 0;
  const nearest = nearestOn(on, nx, ny);
  const out = new Float64Array(N).fill(Infinity);
  const seeds = new Int32Array(5);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const e = j * nx + i;
      const own = nearest[e]!;
      if (own < 0) continue;
      const px = x0 + i * step, py = y0 + j * step;
      const rx = px - x0 - (own % nx) * step, ry = py - y0 - Math.floor(own / nx) * step;
      const roughly = Math.sqrt(rx * rx + ry * ry);
      if (exact && !exact(e, roughly)) {
        out[e] = roughly;
        continue;
      }
      let m = 0;
      seeds[m++] = own;
      for (let w = 0; w < 4; w++) {
        const s = w === 0 ? (i > 0 ? nearest[e - 1]! : -1) : w === 1 ? (i + 1 < nx ? nearest[e + 1]! : -1) : w === 2 ? (j > 0 ? nearest[e - nx]! : -1) : j + 1 < ny ? nearest[e + nx]! : -1;
        if (s < 0) continue;
        let seen = false;
        for (let a = 0; a < m; a++) if (seeds[a] === s) seen = true;
        if (!seen) seeds[m++] = s;
      }
      let best = Infinity;
      for (let a = 0; a < m; a++) {
        const s = seeds[a]!;
        const si = s % nx, sj = (s - si) / nx;
        for (let b = Math.max(0, sj - 1); b <= Math.min(ny - 1, sj + 1); b++)
          for (let c = Math.max(0, si - 1); c <= Math.min(nx - 1, si + 1); c++) {
            const f = b * nx + c;
            for (let w = start[f]!; w < start[f + 1]!; w++) {
              const v = d2(px, py, filed[w]!);
              if (v < best) best = v;
            }
          }
      }
      out[e] = Math.sqrt(best);
    }
  return out;
}

/** Where the field `f` (sampled at the cell centres) crosses `level`, as segments (marching
 *  squares, a saddle split by its middle's value). */
function levelSegments(f: Float64Array, level: number, x0: number, y0: number, step: number, nx: number, ny: number): Float64Array {
  const out: number[] = [];
  const at = (i: number, j: number) => f[j * nx + i]! - level;
  for (let j = 0; j + 1 < ny; j++)
    for (let i = 0; i + 1 < nx; i++) {
      // Corners round the square: (i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1).
      const v = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const cx = [i, i + 1, i + 1, i];
      const cy = [j, j, j + 1, j + 1];
      const hits: number[] = [];
      for (let c = 0; c < 4; c++) {
        const a = v[c]!, b = v[(c + 1) % 4]!;
        if ((a > 0) === (b > 0)) continue;
        const t = a / (a - b);
        const c2 = (c + 1) % 4;
        hits.push(x0 + (cx[c]! + t * (cx[c2]! - cx[c]!)) * step, y0 + (cy[c]! + t * (cy[c2]! - cy[c]!)) * step, c);
      }
      if (hits.length === 6) out.push(hits[0]!, hits[1]!, hits[3]!, hits[4]!);
      else if (hits.length === 12) {
        // A saddle: the crossings on edges 0-1 and 2-3, or 1-2 and 3-0, as the middle says.
        const mid = (v[0]! + v[1]! + v[2]! + v[3]!) / 4;
        const pair = (mid > 0) === (v[0]! > 0) ? [[1, 0], [3, 2]] : [[0, 3], [2, 1]];
        // hits are in edge order 0, 1, 2, 3.
        for (const [p, q] of pair) out.push(hits[3 * p!]!, hits[3 * p! + 1]!, hits[3 * q!]!, hits[3 * q! + 1]!);
      }
    }
  return Float64Array.from(out);
}

/** Each ring's sides as segments. */
function ringSegments(rings: Ring[]): Float64Array {
  const out: number[] = [];
  for (const r of rings)
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!;
      out.push(a[0], a[1], b[0], b[1]);
    }
  return Float64Array.from(out);
}

/** The cells whose centres the rings fill (outer rings counter-clockwise, holes clockwise; where
 *  islands overlap they are one). */
function rasterize(rings: Ring[], x0: number, y0: number, step: number, nx: number, ny: number): Uint8Array {
  const on = new Uint8Array(nx * ny);
  const xs: { x: number; w: number }[] = [];
  for (let j = 0; j < ny; j++) {
    const y = y0 + j * step;
    xs.length = 0;
    for (const r of rings)
      for (let i = 0; i < r.length; i++) {
        const a = r[i]!;
        const b = r[(i + 1) % r.length]!;
        if (a[1] <= y === b[1] <= y) continue;
        xs.push({ x: a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]), w: b[1] > a[1] ? 1 : -1 });
      }
    xs.sort((p, q) => p.x - q.x);
    let w = 0;
    for (let t = 0; t + 1 < xs.length; t++) {
      w += xs[t]!.w;
      if (!w) continue;
      const i0 = Math.max(0, Math.ceil((xs[t]!.x - x0) / step));
      const i1 = Math.min(nx - 1, Math.ceil((xs[t + 1]!.x - x0) / step) - 1);
      for (let i = i0; i <= i1; i++) on[j * nx + i] = 1;
    }
  }
  return on;
}

/**
 * The smooth patch under a block of words or under a symbol, for the relief to keep clear
 * (`ReliefMask.patch`): the ink grown by `margin`, its gaps and notches closed round `round`, so
 * it is one rounded shape that follows the ink rather than a box. One patch for the whole layout,
 * every line drawn into the frame of the first (its angle, its radius, its baseline), as a field
 * of how far each point lies from the patch's edge. islands[line] as `wrapSolid` takes them, at
 * the fitted cap. Empty when there is no ink.
 */
export function wrapPatches(layout: WrapLayout, islands: Ring[][][], o: WrapPatchOptions): WrapMask[] {
  const ref = layout.lines[0];
  if (!ref) return [];
  const step = o.step ?? 0.25;
  const rings: Ring[] = [];
  layout.lines.forEach((line, i) => {
    const kx = ref.rho / line.rho;
    const dy = line.baselineS - ref.baselineS;
    const dt = wrapAngle(line.theta - ref.theta) * ref.rho;
    for (const isl of islands[i] ?? [])
      isl.forEach((ring, k) => {
        if (ring.length < 3) return;
        const r = (signedArea(ring) > 0) === (k === 0) ? ring : [...ring].reverse();
        rings.push(r.map(([x, y]) => [dt + x * kx, y + dy] as [number, number]));
      });
  });
  let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      bx0 = Math.min(bx0, x);
      bx1 = Math.max(bx1, x);
      by0 = Math.min(by0, y);
      by1 = Math.max(by1, y);
    }
  if (!Number.isFinite(bx0)) return [];
  if (o.plate) return [platePatch(ref, rings, o, o.plate, step)];
  const pad = o.margin + o.round + (o.reach ?? 4) + 2 * step;
  const x0 = bx0 - pad;
  const y0 = by0 - pad;
  const nx = Math.ceil((bx1 - bx0 + 2 * pad) / step) + 1;
  const ny = Math.ceil((by1 - by0 + 2 * pad) / step) + 1;
  const N = nx * ny;
  // Grown by margin + round, then shrunk back by round: the gaps closed, the corners rounded.
  // Each measured exactly, from the ink's own outline and then from the grown shape's (where the
  // distance to the ink is margin + round), never from cells: a field drawn from cells puts a step
  // of the grid into the patch's edge, which the relief would carve as a staircase.
  const inside = rasterize(rings, x0, y0, step, nx, ny);
  const grow = o.margin + o.round;
  // Exact where it shapes the edge and the ramp round it: the ink's distance round the grown
  // shape's edge (where it is margin + round) and out to where the deepest ramp ends (3 mm past
  // the patch), and inside the grown shape the distance to its edge, to a little past the patch's.
  const toInk = segmentDistance(ringSegments(rings), x0, y0, step, nx, ny, (e, roughly) => !inside[e] && roughly > grow - 1.5 && roughly < Math.max(grow + 1.5, o.margin + 3.5));
  const T = new Float64Array(N);
  for (let e = 0; e < N; e++) T[e] = inside[e] ? -toInk[e]! : toInk[e]!;
  const toGrown = segmentDistance(levelSegments(T, grow, x0, y0, step, nx, ny), x0, y0, step, nx, ny, (e, roughly) => T[e]! <= grow && roughly < o.round + 2);
  const d = new Float32Array(N);
  // Outside the grown shape the edge is the ink's own, grown by margin; inside it, round in from
  // the grown shape's edge.
  for (let e = 0; e < N; e++) d[e] = T[e]! > grow ? T[e]! - o.margin : o.round - toGrown[e]!;
  const xs1 = x0 + (nx - 1) * step;
  return [
    {
      theta0: ref.theta + x0 / ref.rho,
      theta1: ref.theta + xs1 / ref.rho,
      s0: ref.baselineS + y0,
      s1: ref.baselineS + y0 + (ny - 1) * step,
      patch: { theta: ref.theta, rho: ref.rho, s: ref.baselineS, x0, y0, step, nx, ny, d },
    },
  ];
}

/** A plate round some ink (`plateAround`), in the ink's own frame, mm: its middle, its half width
 *  and half height along its own axes, its corners' radius, and its turn, degrees anticlockwise. */
export interface WrapPlate {
  cx: number;
  cy: number;
  hw: number;
  hh: number;
  r: number;
  turn: number;
}

/** How far (x, y) lies outside a plate's edge, mm, negative inside: the exact distance. */
export function plateDistance(p: WrapPlate, x: number, y: number): number {
  const a = (p.turn * Math.PI) / 180;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const dx = x - p.cx;
  const dy = y - p.cy;
  const qx = Math.abs(dx * c + dy * sn) - (p.hw - p.r);
  const qy = Math.abs(-dx * sn + dy * c) - (p.hh - p.r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - p.r;
}

/**
 * The plate round rings of ink: the box round every point, taken in the frame turned by `turn`
 * degrees, grown by `margin` (at least 0), its corners rounded by `corners` (a share of half its
 * shorter side, held to 0..1). Round corners cut into a box's own corners, where a 2 or an L has
 * ink: the plate then grows evenly, only as far as it takes for every point of the ink to lie
 * `margin` inside. Null with no ink.
 */
export function plateAround(rings: Ring[], margin: number, corners: number, turn = 0): WrapPlate | null {
  const a = (turn * Math.PI) / 180;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      const u = x * c + y * sn;
      const v = -x * sn + y * c;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
  if (!Number.isFinite(u0)) return null;
  const m = Math.max(0, margin);
  const share = Math.min(1, Math.max(0, corners));
  const cu = (u0 + u1) / 2;
  const cv = (v0 + v1) / 2;
  const at = (g: number): WrapPlate => {
    const hw = (u1 - u0) / 2 + m + g;
    const hh = (v1 - v0) / 2 + m + g;
    return { cx: cu * c - cv * sn, cy: cu * sn + cv * c, hw, hh, r: share * Math.min(hw, hh), turn };
  };
  // Grown by g, the plate holds the plate before it (its straight core and its corners' round
  // both grow), so how far in the ink lies only rises with g.
  const clear = (p: WrapPlate) => {
    let least = Infinity;
    for (const r of rings) for (const [x, y] of r) least = Math.min(least, -plateDistance(p, x, y));
    return least;
  };
  if (share === 0 || clear(at(0)) >= m - 1e-9) return at(0);
  let lo = 0;
  let hi = m + Math.max(u1 - u0, v1 - v0);
  for (let i = 0; i < 40; i++) {
    const g = (lo + hi) / 2;
    if (clear(at(g)) >= m) hi = g;
    else lo = g;
  }
  return at(hi);
}

/** `wrapPatches`' plate: the rounded rectangle round the ink as an exact distance field, in the
 *  frame of line 1. */
function platePatch(ref: WrapLine, rings: Ring[], o: WrapPatchOptions, plate: { corners: number; turn?: number }, step: number): WrapMask {
  const p = plateAround(rings, o.margin, plate.corners, plate.turn ?? 0)!;
  const a = (p.turn * Math.PI) / 180;
  // Where it reaches in the frame: the turned rectangle's box, and the field's reach past it.
  const ex = Math.abs(Math.cos(a)) * p.hw + Math.abs(Math.sin(a)) * p.hh;
  const ey = Math.abs(Math.sin(a)) * p.hw + Math.abs(Math.cos(a)) * p.hh;
  const pad = (o.reach ?? 4) + 2 * step;
  const x0 = p.cx - ex - pad;
  const y0 = p.cy - ey - pad;
  const nx = Math.ceil((2 * (ex + pad)) / step) + 1;
  const ny = Math.ceil((2 * (ey + pad)) / step) + 1;
  const d = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) d[j * nx + i] = plateDistance(p, x0 + i * step, y0 + j * step);
  return {
    theta0: ref.theta + x0 / ref.rho,
    theta1: ref.theta + (x0 + (nx - 1) * step) / ref.rho,
    s0: ref.baselineS + y0,
    s1: ref.baselineS + y0 + (ny - 1) * step,
    patch: { theta: ref.theta, rho: ref.rho, s: ref.baselineS, x0, y0, step, nx, ny, d },
  };
}

/**
 * The edge length a line's letters are refined to before the warp: a flat facet with edges L on
 * a surface curving with radius R leaves at most L² / 6R, so L = √(6 · tol · R), with R the
 * tightest the surface turns under the line, round the axis (r) or along the outline. Asked for
 * a length, manifold cuts an edge into pieces up to half as long again, so it is asked for less.
 */
function edgeFor(p: Profile, s0: number, s1: number): number {
  let R = Infinity;
  const n = p.S.length;
  for (let i = segmentAt(p, s0 - 1); i < n && p.S[i]! <= s1 + 1; i++) {
    R = Math.min(R, p.r[i]!);
    let j = i;
    while (j < n - 1 && p.S[j]! < p.S[i]! + 1) j++;
    if (j > i) {
      const cos = Math.min(1, p.nr[i]! * p.nr[j]! + p.nz[i]! * p.nz[j]!);
      const k = Math.acos(cos) / (p.S[j]! - p.S[i]!);
      if (k > 1e-9) R = Math.min(R, 1 / k);
    }
  }
  return Math.min(2, Math.max(0.2, Math.sqrt(6 * WRAP.tol * R) / 1.5));
}

/**
 * The letters as one solid, the caller owns it. islands[line] = that line's islands (outer ring
 * then holes, counter-clockwise outer, as islandsFromContours returns), in mm at the FITTED cap,
 * x along the line centred on 0, y up from the baseline at 0.
 *
 * Each line's islands are extruded from t = -key to t = +raise, refined so no facet strays more
 * than `WRAP.tol` from the surface, and warped onto the line's cylinder. Subtract the same solid
 * from the body for the pocket. `raise` is held to `WRAP.raiseMin`–`raiseMax`.
 */
export function wrapSolid(wasm: any, outline: BodyOutline, layout: WrapLayout, islands: Ring[][][], o: { raise: number; key?: number }): any {
  if (islands.length !== layout.lines.length) throw new Error(`wrapSolid: ${islands.length} lines of islands for ${layout.lines.length} laid-out lines`);
  const raise = Math.min(WRAP.raiseMax, Math.max(WRAP.raiseMin, o.raise));
  const key = o.key ?? WRAP.key;
  const p = profileOf(outline);
  return withScope((keep) => {
    const parts: any[] = [];
    layout.lines.forEach((line, i) => {
      // Outer rings counter-clockwise, holes clockwise, filled by the positive rule: islands that
      // overlap (a script face's joins) become one letter.
      const rings: Ring[] = [];
      for (const isl of islands[i]!)
        isl.forEach((ring, k) => {
          if (ring.length < 3) return;
          rings.push((signedArea(ring) > 0) === (k === 0) ? ring : [...ring].reverse());
        });
      if (!rings.length) return;
      const cs = keep(csOf(wasm, rings, 'Positive'));
      if (cs.isEmpty()) return;
      const prism = keep(extrude(wasm, cs, key + raise));
      const fine = keep(prism.refineToLength(edgeFor(p, line.s0, line.s1)));
      const at = new Float64Array(4);
      parts.push(
        keep(
          warp(fine, (v) => {
            const t = v[2]! - key;
            sample(p, line.baselineS + v[1]!, at);
            const th = line.theta + v[0]! / line.rho;
            const R = at[0]! + t * at[2]!;
            v[0] = R * Math.cos(th);
            v[1] = R * Math.sin(th);
            v[2] = at[1]! + t * at[3]!;
          }),
        ),
      );
    });
    return wasm.Manifold.union(parts);
  });
}
