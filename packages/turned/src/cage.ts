/*
  An open cage: the wall of a turned body cut through into a lattice of blades that twist round
  both ways at once and cross, with see-through openings between them. It prints upright on its
  foot with no supports.

  The rule that makes it print: every blade climbs. A blade is a strip on the wall; its lowest
  edge (where its lower side meets the inside) is a line, and a line climbing at beta from
  horizontal steps out h / tan(beta) each layer. So every blade, and every edge of every opening,
  climbs at `CAGE.climb` (40 degrees) or more. On a wall leaning alpha from horizontal, a blade
  leaning psi from the meridian climbs at asin(sin alpha cos psi): where the wall is upright it may
  lean up to 50 degrees, where it leans at 40 it must run straight up the meridian. The twist is
  shaped with height to hold that (a loxodrome, leaning less where the wall leans), and capped
  when asked for more than the body allows; a blade's side face is never flatter than its climb.

  The openings are the diamonds between the blades. One whose natural tip would fall outside the
  stretch it is cut in (a solid band, a sharp bend, a word) is closed by a pointed arch whose sides
  climb at the limit, never by a flat edge: a flat top would be a bridge. Openings narrower than
  `CAGE.holeMin` across are left solid; if the openings would take more than `CAGE.openMax` of the
  outside, the blades are made wider.

  Solid: the foot band (the foot's 40 degree cone and 5 mm more), the top band (the shoulder's
  cone and 8 mm below it, never above the cavity's ceiling), a band round every sharp bend and
  ledge of the outline (a tier's edge, a snowman's waist), and whatever a word or a symbol stands
  on (`ReliefMask.patch`, the same patches the relief keeps smooth).

  Plain numbers: `cagePlan` lays the openings out; `cageCutter` makes them a solid to subtract
  from the body (outside minus cavity), cut along the outline's normal through the whole wall.
*/
import { BODY, type BodyOutline } from './body';
import { RELIEF_CONTROLS, patchDistance, reliefStretches, type ReliefMask, type ReliefPlan } from './relief';
import { csOf, extrude, warp, withScope } from '@vostok/manifold';

/** The cage's limits, mm unless named. */
const OWN = RELIEF_CONTROLS.cage;
export const CAGE = {
  bladesMin: OWN.count![0],
  bladesMax: OWN.count![1],
  /** A blade's width in the surface: at least the narrowest a nozzle prints strongly (four
   *  lines, 1.6 mm). The relief's `depth` carries it. */
  widthMin: OWN.depth![0],
  widthMax: OWN.depth![1],
  /** Degrees each blade turns over the cage, as asked. */
  twistMin: OWN.twist![0],
  twistMax: OWN.twist![1],
  /** The wall the blades are cut from: three loops, the strong wall. */
  wall: BODY.wallThick,
  /** Every blade and every opening's edge climbs at least this, degrees from horizontal; the
   *  blades are laid out at `climb + climbSpare`, so the solid, whose cut lines meet a faceted
   *  cavity, keeps it too. */
  climb: 40,
  climbSpare: 2,
  /** No opening narrower than this across (its widest circle), mm. */
  holeMin: 3,
  /** The openings take at most this share of the outside. */
  openMax: 0.5,
  /** Where the outline leans less than this from horizontal it is a 40 degree cone. */
  cone: 42,
  /** Solid past the foot's cone, and below the shoulder's, mm of arc. */
  footBand: 5,
  shoulderBand: 8,
  /** Solid this far either side of a sharp bend of the outline, mm of arc. */
  bendBand: 3,
  /** Openings stay at least this clear of the cavity's ceiling, mm of arc. */
  ceilingClear: 2,
  /** Openings keep this far outside a patch's edge (the patch already reaches past the ink). */
  patchClear: 0.5,
  /** The openings' outline steps along the body, full / coarse, mm. */
  ds: [0.3, 0.8],
  /** The cutter's sides: no farther than this from the opening's own curve, and no longer than
   *  `side`, full / coarse, mm. */
  tol: [0.015, 0.05],
  side: [2.5, 4],
  /** The cutter's longest edge across an opening before it is bent onto the body, full /
   *  coarse, mm: its flat pieces sag less than `PAST`. */
  edge: [4, 6],
} as const;

export interface CageOptions {
  /** Blades each way. */
  blades: number;
  /** Blade width in the surface, mm. */
  width: number;
  /** Degrees each blade turns over the cage. */
  twist: number;
  /** What words and symbols stand on: kept solid. */
  mask?: readonly ReliefMask[];
  resolution?: 'coarse' | 'full';
}

/** One opening: its middle's angle (radians), and its half width round the body (radians) at
 *  each arc length up the outline (mm), zero at both tips. */
export interface CageHole {
  theta: number;
  s: Float64Array;
  half: Float64Array;
}

export interface CagePlan {
  /** After the limits. */
  blades: number;
  width: number;
  /** Degrees each blade turns, as built. */
  twist: number;
  /** The most this body allows, degrees. */
  twistMost: number;
  /** Short customer sentences, one for each thing the engine changed. */
  notes: string[];
  /** Arc lengths the blades run between: below and above is solid. */
  span: [number, number];
  /** The stretches openings may be cut in (the span less the bends). */
  stretches: [number, number][];
  holes: CageHole[];
  /** Share of the outside that is open. */
  open: number;
  /** The narrowest opening's widest circle across, and the least any blade or opening edge
   *  climbs, degrees (the layout's own numbers; the tests measure the solid). */
  narrowest: number;
  climbLeast: number;
  ms: number;
}

const TAU = 2 * Math.PI;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** The outline read once: arc length, radius, height, normal, lean from horizontal, and the
 *  tan of the most a line may lean from the meridian there and still climb at `beta`. */
interface Track {
  n: number;
  S: Float64Array;
  r: Float64Array;
  z: Float64Array;
  nr: Float64Array;
  nz: Float64Array;
  alpha: Float64Array;
  /** tan(psi_max) at the layout's climb. */
  lean: Float64Array;
  /** The arch: the integral of lean / r from the foot (radians), how far an arch's side turns. */
  arch: Float64Array;
  total: number;
}

function trackOf(outline: BodyOutline): Track {
  const P = outline.outer;
  const n = P.length;
  const t: Track = { n, S: new Float64Array(n), r: new Float64Array(n), z: new Float64Array(n), nr: new Float64Array(n), nz: new Float64Array(n), alpha: new Float64Array(n), lean: new Float64Array(n), arch: new Float64Array(n), total: 0 };
  const sb = Math.sin(rad(CAGE.climb + CAGE.climbSpare));
  for (let i = 0; i < n; i++) {
    const p = P[i]!;
    if (i) t.S[i] = t.S[i - 1]! + Math.hypot(p.r - P[i - 1]!.r, p.z - P[i - 1]!.z);
    t.r[i] = p.r;
    t.z[i] = p.z;
    t.nr[i] = p.nr;
    t.nz[i] = p.nz;
    const a = Math.atan2(Math.abs(p.nr), Math.abs(p.nz));
    t.alpha[i] = a;
    const k = Math.sin(a) / sb;
    t.lean[i] = k > 1 ? Math.sqrt(k * k - 1) : 0;
  }
  for (let i = 1; i < n; i++) {
    const ds = t.S[i]! - t.S[i - 1]!;
    t.arch[i] = t.arch[i - 1]! + (ds * 0.5 * (t.lean[i]! / Math.max(t.r[i]!, 0.5) + t.lean[i - 1]! / Math.max(t.r[i - 1]!, 0.5)));
  }
  t.total = t.S[n - 1]!;
  return t;
}

/** Index of the outline point at or below arc length s. */
function indexAt(S: Float64Array, s: number): number {
  let lo = 0;
  let hi = S.length - 1;
  if (s <= S[0]!) return 0;
  if (s >= S[hi]!) return hi - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (S[m]! <= s) lo = m;
    else hi = m;
  }
  return lo;
}

/** A value kept at the outline points, read at arc length s. */
function read(T: Track, f: Float64Array, s: number): number {
  const i = indexAt(T.S, s);
  const j = Math.min(i + 1, T.n - 1);
  const u = clamp((s - T.S[i]!) / (T.S[j]! - T.S[i]! || 1), 0, 1);
  return f[i]! + (f[j]! - f[i]!) * u;
}

/**
 * Where the blades may run: from the foot band's top to the top band's foot, and within that the
 * stretches clear of sharp bends and ledges. The top stays `ceilingClear` under the cavity's
 * ceiling, so every opening goes through into air.
 */
function spanOf(outline: BodyOutline, T: Track, relief: ReliefPlan): { span: [number, number]; stretches: [number, number][] } {
  const cone = rad(CAGE.cone);
  // The neck: no opening above where it starts.
  let iNeck = T.n - 1;
  for (let i = 0; i < T.n; i++)
    if (T.z[i]! >= outline.neckStart) {
      iNeck = i;
      break;
    }
  let iFoot = 0;
  while (iFoot < iNeck && T.alpha[iFoot]! < cone) iFoot++;
  let iShoulder = iNeck;
  while (iShoulder > iFoot && T.alpha[iShoulder - 1]! < cone) iShoulder--;
  // The cavity's ceiling: where the inside, the outline moved in by the inset, meets its cone.
  const inset = relief.cavity.inset;
  const tanA = Math.tan(rad(outline.alpha));
  let sCeiling = T.S[iNeck]!;
  for (let i = iNeck; i > 0; i--) {
    const qr = T.r[i]! - inset * T.nr[i]!;
    const qz = T.z[i]! - inset * T.nz[i]!;
    const zc = relief.cavity.boreBottom - (qr - outline.boreR) * tanA;
    if (qz < zc) {
      sCeiling = T.S[i]!;
      break;
    }
  }
  const lo = T.S[iFoot]! + CAGE.footBand;
  const hi = Math.min(T.S[iShoulder]! - CAGE.shoulderBand, sCeiling - CAGE.ceilingClear);
  const span: [number, number] = [lo, Math.max(lo, hi)];
  // Less every sharp bend and ledge, grown by bendBand.
  const st = reliefStretches(outline);
  const cut: [number, number][] = [...st.bends.map((b) => [b.s - CAGE.bendBand, b.s + CAGE.bendBand] as [number, number]), ...st.ledges.map(([a, b]) => [a - CAGE.bendBand, b + CAGE.bendBand] as [number, number])].sort((a, b) => a[0] - b[0]);
  const stretches: [number, number][] = [];
  let from = span[0];
  for (const [a, b] of cut) {
    if (b <= from) continue;
    if (a >= span[1]) break;
    if (a > from) stretches.push([from, a]);
    from = Math.max(from, b);
  }
  if (span[1] > from) stretches.push([from, span[1]]);
  return { span, stretches: stretches.filter(([a, b]) => b - a >= CAGE.holeMin) };
}

/** The blades' turn at each outline point for a lean `c` (tan, from the meridian) capped where
 *  the wall leans: phi rises by min(c, lean) / r a mm inside the span, nothing outside. */
function turnOf(T: Track, span: [number, number], c: number, out: Float64Array): number {
  out[0] = 0;
  for (let i = 1; i < T.n; i++) {
    const a = clamp(T.S[i - 1]!, span[0], span[1]);
    const b = clamp(T.S[i]!, span[0], span[1]);
    const g0 = Math.min(c, T.lean[i - 1]!) / Math.max(T.r[i - 1]!, 0.5);
    const g1 = Math.min(c, T.lean[i]!) / Math.max(T.r[i]!, 0.5);
    out[i] = out[i - 1]! + (b - a) * 0.5 * (g0 + g1);
  }
  return out[T.n - 1]!;
}

/** The largest circle inside an opening, across, mm: on its middle line by symmetry. */
function widestCircle(s: number[], X: number[]): number {
  let best = 0;
  for (let c = 0; c < s.length; c++) {
    if (X[c]! <= best) continue;
    let rho = X[c]!;
    for (let k = 0; k < s.length && rho > best; k++) {
      const d = Math.hypot(X[k]!, s[k]! - s[c]!);
      if (d < rho) rho = d;
    }
    // The tips are on the outline too.
    rho = Math.min(rho, s[c]! - s[0]!, s[s.length - 1]! - s[c]!);
    if (rho > best) best = rho;
  }
  return 2 * best;
}

/**
 * The cage on this body: the blades after the limits, the twist as it can be built, and every
 * opening. Pure numbers, a few ms. `relief` is the body's relief plan (`reliefPlan` with the
 * pattern 'cage'): its cavity sets how high the openings may go.
 */
export function cagePlan(outline: BodyOutline, relief: ReliefPlan, o: CageOptions): CagePlan {
  const t0 = performance.now();
  const notes: string[] = [];
  const full = (o.resolution ?? 'full') === 'full';
  const T = trackOf(outline);
  const N = Math.round(clamp(o.blades, CAGE.bladesMin, CAGE.bladesMax));
  let width = clamp(o.width, CAGE.widthMin, CAGE.widthMax);
  const { span, stretches } = spanOf(outline, T, relief);

  // The twist: a loxodrome leaning c, held to the wall's own limit; c found for the twist asked.
  const phi = new Float64Array(T.n);
  let leanMax = 0;
  for (let i = 0; i < T.n; i++) if (T.S[i]! >= span[0] && T.S[i]! <= span[1]) leanMax = Math.max(leanMax, T.lean[i]!);
  const most = turnOf(T, span, leanMax, phi);
  let want = rad(clamp(o.twist, CAGE.twistMin, CAGE.twistMax));
  if (want > most + 1e-9) {
    want = most;
    notes.push('Twist reduced to print');
  }
  let lo = 0;
  let hi = leanMax;
  for (let it = 0; it < 48; it++) {
    const mid = (lo + hi) / 2;
    if (turnOf(T, span, mid, phi) < want) lo = mid;
    else hi = mid;
  }
  const c = hi;
  const turned = turnOf(T, span, c, phi);
  // Centred: phi runs from -turned / 2 at the span's foot to turned / 2 at its top.
  for (let i = 0; i < T.n; i++) phi[i] = phi[i]! - turned / 2;
  // Each point's blade lean, for the blades' width round the body.
  const cosPsi = new Float64Array(T.n);
  for (let i = 0; i < T.n; i++) cosPsi[i] = 1 / Math.hypot(1, Math.min(c, T.lean[i]!));

  const step = Math.PI / N;
  // A diamond in front, on the middle row.
  const theta0 = -Math.PI / 2 - step;
  const ds = CAGE.ds[full ? 0 : 1];
  const patches = (o.mask ?? []).filter((m) => m.patch);
  const boxes = (o.mask ?? []).filter((m) => !m.patch);

  /** Every opening for blades `w` wide; with the words' patches kept solid when `withMask`. */
  const layout = (w: number, withMask: boolean): CageHole[] => {
    const holes: CageHole[] = [];
    const halfBlade = (s: number) => (0.5 * w) / (Math.max(read(T, T.r, s), 0.5) * read(T, cosPsi, s));
    const mLo = Math.ceil((-turned / 2 - step) / step - 1e-9);
    const mHi = Math.floor((turned / 2 + step) / step + 1e-9);
    for (let m = mLo; m <= mHi; m++) {
      // Where this row's diamonds lie: phi within a step of m steps.
      const aPhi = (m - 1) * step;
      const bPhi = (m + 1) * step;
      let sLo = Infinity;
      let sHi = -Infinity;
      for (let i = 0; i < T.n; i++) {
        const s = T.S[i]!;
        if (s < span[0] || s > span[1]) continue;
        if (phi[i]! > aPhi && phi[i]! < bPhi) {
          sLo = Math.min(sLo, s);
          sHi = Math.max(sHi, s);
        }
      }
      if (!(sHi > sLo)) continue;
      // Widen by a sample either way: the tips are found where the half width reaches zero.
      sLo = Math.max(span[0], sLo - 0.1);
      sHi = Math.min(span[1], sHi + 0.1);
      for (const [b0, b1] of stretches) {
        const p0 = Math.max(sLo, b0);
        const p1 = Math.min(sHi, b1);
        if (p1 - p0 < CAGE.holeMin) continue;
        // The row's profile, the same for each of its N diamonds.
        const count = Math.max(4, Math.ceil((p1 - p0) / ds));
        const S: number[] = [];
        const W: number[] = [];
        for (let k = 0; k <= count; k++) {
          const s = p0 + ((p1 - p0) * k) / count;
          S.push(s);
          W.push(step - Math.abs(read(T, phi, s) - m * step) - halfBlade(s));
        }
        for (let i = 0; i < N; i++) {
          const theta = theta0 + (2 * i + m + 1) * step;
          // The runs of the profile clear of every patch: each is its own opening.
          let runs: [number, number][] = [[0, count]];
          if (withMask && (patches.length || boxes.length)) runs = clearRuns(T, S, W, theta, 0, count, patches, boxes);
          for (const [k0, k1] of runs) {
            const hole = shaped(T, S, W, k0, k1, theta);
            if (hole) holes.push(hole);
          }
        }
      }
    }
    return holes;
  };

  const area = outsideArea(T);
  const openOf = (holes: CageHole[]) => {
    let a = 0;
    for (const h of holes)
      for (let k = 1; k < h.s.length; k++) {
        const s0 = h.s[k - 1]!, s1 = h.s[k]!;
        a += (s1 - s0) * (h.half[k - 1]! * read(T, T.r, s0) + h.half[k]! * read(T, T.r, s1));
      }
    return a / area;
  };
  // Strong enough: no more than openMax of the outside open, the blades widened if it would be.
  if (openOf(layout(width, false)) > CAGE.openMax) {
    let a = width;
    let b = width;
    while (openOf(layout(b, false)) > CAGE.openMax && b < 40) b *= 1.5;
    for (let it = 0; it < 18; it++) {
      const mid = (a + b) / 2;
      if (openOf(layout(mid, false)) > CAGE.openMax) a = mid;
      else b = mid;
    }
    width = Math.ceil(b * 20) / 20;
    notes.push('Blades made wider to keep it strong');
  }
  const holes = layout(width, true);
  if (!holes.length) notes.push('No room for openings here: fewer blades or a bigger size');

  // The layout's own numbers: the narrowest opening, and the least climb of any opening's side.
  let narrowest = Infinity;
  let climbLeast = 90;
  for (const h of holes) {
    const S = Array.from(h.s);
    const X = S.map((s, k) => h.half[k]! * read(T, T.r, s));
    narrowest = Math.min(narrowest, widestCircle(S, X));
    for (let k = 1; k < S.length; k++) {
      const sm = 0.5 * (S[k]! + S[k - 1]!);
      const lean = (read(T, T.r, sm) * Math.abs(h.half[k]! - h.half[k - 1]!)) / (S[k]! - S[k - 1]! || 1e-9);
      const a = read(T, T.alpha, sm);
      climbLeast = Math.min(climbLeast, deg(Math.asin(clamp(Math.sin(a) / Math.hypot(1, lean), -1, 1))));
    }
  }
  return {
    blades: N,
    width,
    twist: Math.round(deg(turned)),
    twistMost: Math.round(deg(most)),
    notes,
    span,
    stretches,
    holes,
    open: openOf(holes),
    narrowest: Number.isFinite(narrowest) ? narrowest : 0,
    climbLeast,
    ms: performance.now() - t0,
  };
}

/** The outside's area, mm2: what the open share is of. */
function outsideArea(T: Track): number {
  let a = 0;
  for (let i = 1; i < T.n; i++) a += Math.PI * (T.r[i]! + T.r[i - 1]!) * (T.S[i]! - T.S[i - 1]!);
  return a;
}

/** The runs of samples k0..k1 whose span round the body (theta +- W) keeps clear of every patch
 *  and box, as [first, last] index pairs. */
function clearRuns(T: Track, S: number[], W: number[], theta: number, k0: number, k1: number, patches: readonly ReliefMask[], boxes: readonly ReliefMask[]): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  for (let k = k0; k <= k1; k++) {
    const half = W[k]!;
    let blocked = false;
    if (half > 0) {
      const r = Math.max(read(T, T.r, S[k]!), 0.5);
      const n = Math.max(2, Math.ceil((2 * half * r) / 0.4));
      for (let j = 0; j <= n && !blocked; j++) {
        const th = theta - half + (2 * half * j) / n;
        if (patches.length && patchDistance(patches, S[k]!, th) < CAGE.patchClear) blocked = true;
        else if (boxes.length && inBox(boxes, S[k]!, th, r)) blocked = true;
      }
    }
    if (!blocked && start < 0) start = k;
    if (blocked && start >= 0) {
      runs.push([start, k - 1]);
      start = -1;
    }
  }
  if (start >= 0) runs.push([start, k1]);
  return runs;
}

/** Inside a box mask (an older word mask, the box itself), grown by the patch clearance. */
function inBox(boxes: readonly ReliefMask[], s: number, theta: number, r: number): boolean {
  for (const k of boxes) {
    const s0 = Math.min(k.s0, k.s1) - CAGE.patchClear;
    const s1 = Math.max(k.s0, k.s1) + CAGE.patchClear;
    if (s < s0 || s > s1) continue;
    let w = k.theta1 - k.theta0;
    if (w >= TAU) return true;
    if (w < 0) w = ((w % TAU) + TAU) % TAU;
    const pad = CAGE.patchClear / Math.max(r, 0.5);
    const x = (((theta - k.theta0 + pad) % TAU) + TAU) % TAU;
    if (x <= w + 2 * pad) return true;
  }
  return false;
}

/**
 * One opening from a run of a row's profile: its half width the least of the blades' gap and a
 * pointed arch from each end (an end inside the run's samples, where a band, a bend or a word
 * stops it), trimmed to where it is open, its tips found between samples. Null when it is
 * narrower than `CAGE.holeMin` across.
 */
function shaped(T: Track, S: number[], W: number[], k0: number, k1: number, theta: number): CageHole | null {
  if (k1 - k0 < 2) return null;
  const sBot = S[k0]!;
  const sTop = S[k1]!;
  const aBot = read(T, T.arch, sBot);
  const aTop = read(T, T.arch, sTop);
  const x: number[] = [];
  const A: number[] = [];
  for (let k = k0; k <= k1; k++) {
    const a = read(T, T.arch, S[k]!);
    A.push(a);
    x.push(Math.min(W[k]!, aTop - a, a - aBot));
  }
  // No side leans past the limit anywhere: the half width changes between two samples by no more
  // than an arch's side would (a blade's edge can, a little, where its width round the body
  // changes fast). Only ever narrower.
  for (let k = 1; k < x.length; k++) x[k] = Math.min(x[k]!, x[k - 1]! + (A[k]! - A[k - 1]!));
  for (let k = x.length - 2; k >= 0; k--) x[k] = Math.min(x[k]!, x[k + 1]! + (A[k + 1]! - A[k]!));
  // The open run: where x > 0 (one run: each of the three is single-peaked).
  let a = -1;
  let b = -1;
  for (let k = 0; k < x.length; k++)
    if (x[k]! > 1e-9) {
      if (a < 0) a = k;
      b = k;
    }
  if (a < 0 || b - a < 1) return null;
  const s: number[] = [];
  const half: number[] = [];
  // The tips, where x crosses zero between samples.
  const tip = (i: number, j: number) => {
    const xi = x[i]!, xj = x[j]!;
    const u = xi / (xi - xj || 1e-12);
    return S[k0 + i]! + (S[k0 + j]! - S[k0 + i]!) * clamp(u, 0, 1);
  };
  s.push(a > 0 ? tip(a, a - 1) : S[k0 + a]!);
  half.push(0);
  for (let k = a; k <= b; k++) {
    if (k === a && a === 0) continue;
    if (k === b && b === x.length - 1) continue;
    s.push(S[k0 + k]!);
    half.push(x[k]!);
  }
  s.push(b < x.length - 1 ? tip(b, b + 1) : S[k0 + b]!);
  half.push(0);
  const X = s.map((v, k) => half[k]! * read(T, T.r, v));
  if (widestCircle(s, X) < CAGE.holeMin) return null;
  return { theta, s: Float64Array.from(s), half: Float64Array.from(half) };
}

/** The outline at arc length s: radius, height and unit normal. */
function pointAt(T: Track, s: number, out: Float64Array): void {
  const i = indexAt(T.S, s);
  const j = Math.min(i + 1, T.n - 1);
  const u = clamp((s - T.S[i]!) / (T.S[j]! - T.S[i]! || 1), 0, 1);
  out[0] = T.r[i]! + (T.r[j]! - T.r[i]!) * u;
  out[1] = T.z[i]! + (T.z[j]! - T.z[i]!) * u;
  let nr = T.nr[i]! + (T.nr[j]! - T.nr[i]!) * u;
  let nz = T.nz[i]! + (T.nz[j]! - T.nz[i]!) * u;
  const l = Math.hypot(nr, nz) || 1;
  nr /= l;
  nz /= l;
  out[2] = nr;
  out[3] = nz;
}

/** How far the cutter reaches past the outside and into the cavity, mm. */
const PAST = 0.5;

/** The samples of one side of an opening to keep: within `tol` mm of its curve (half width as mm
 *  round the body against arc length), none farther apart than `side`. Douglas-Peucker. */
function thinned(T: Track, h: CageHole, tol: number, side: number): number[] {
  const n = h.s.length;
  const y = h.s;
  const x = new Float64Array(n);
  for (let k = 0; k < n; k++) x[k] = h.half[k]! * read(T, T.r, y[k]!);
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const dp = (a: number, b: number) => {
    let worst = -1;
    let at = -1;
    const dx = x[b]! - x[a]!, dy = y[b]! - y[a]!;
    const l = Math.hypot(dx, dy) || 1e-12;
    for (let i = a + 1; i < b; i++) {
      const e = Math.abs((x[i]! - x[a]!) * dy - (y[i]! - y[a]!) * dx) / l;
      if (e > worst) {
        worst = e;
        at = i;
      }
    }
    if (at >= 0 && (worst > tol || y[b]! - y[a]! > side)) {
      keep[at] = 1;
      dp(a, at);
      dp(at, b);
    }
  };
  dp(0, n - 1);
  const out: number[] = [];
  for (let k = 0; k < n; k++) if (keep[k]) out.push(k);
  return out;
}

/**
 * The openings as one solid, to subtract from the body: each opening drawn in the frame
 * (angle x the widest radius, arc length), stood up through the wall from `PAST` mm outside the
 * outline to `PAST` mm into the cavity (`inset` mm in, the relief plan's `cavity.inset`), and
 * bent onto the body along the outline's normal, so every side of an opening is square to the
 * wall. Null when there are none. The caller owns the solid.
 */
export function cageCutter(wasm: any, outline: BodyOutline, plan: CagePlan, inset: number, resolution: 'coarse' | 'full' = 'full'): any {
  if (!plan.holes.length) return null;
  const T = trackOf(outline);
  const full = resolution === 'full';
  const rho = outline.maxR;
  const rings: [number, number][][] = [];
  for (const h of plan.holes) {
    const ks = thinned(T, h, CAGE.tol[full ? 0 : 1], CAGE.side[full ? 0 : 1]);
    const ring: [number, number][] = [];
    // Up the right side, then down the left: counter-clockwise.
    for (const k of ks) ring.push([(h.theta + h.half[k]!) * rho, h.s[k]!]);
    for (let i = ks.length - 2; i >= 1; i--) ring.push([(h.theta - h.half[ks[i]!]!) * rho, h.s[ks[i]!]!]);
    rings.push(ring);
  }
  const depth = inset + 2 * PAST;
  return withScope((keep) => {
    const cs = keep(csOf(wasm, rings, 'Positive'));
    const prism = keep(extrude(wasm, cs, depth));
    const fine = keep(prism.refineToLength(CAGE.edge[full ? 0 : 1]));
    const at = new Float64Array(4);
    return warp(fine, (v) => {
      const th = v[0]! / rho;
      pointAt(T, v[1]!, at);
      const t = v[2]! - (inset + PAST);
      const R = at[0]! + t * at[2]!;
      v[0] = R * Math.cos(th);
      v[1] = R * Math.sin(th);
      v[2] = at[1]! + t * at[3]!;
    });
  });
}
