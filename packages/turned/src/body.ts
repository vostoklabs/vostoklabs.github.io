/*
  A hollow turned body that prints upright on its foot with no supports: an outline per style,
  turned into one closed triangle mesh with a uniform wall, a solid foot disc and a solid neck
  that the screw thread is cut into.

  One printable-slope rule, outside and inside: every surface is at least `alpha` from
  horizontal, except two flat discs, the foot floor and the neck lip. On an outline r(z) that is
  |dr/dz| <= cot(alpha) everywhere, and because the wall is the outline offset along its normal,
  the inside has the same slopes, so the ceiling of the cavity holds the rule too. The outline a
  style draws is raised to the smallest outline that keeps the rule (its Lipschitz envelope):
  under a ball that is the cone tangent to it at `alpha` (a flat foot of 2R tan(alpha/2) across,
  the ball keeping its height), over it the shoulder cone into the neck, between two balls the
  waist, under a tree's tier its underside. Nothing is clamped, nothing is solid but the foot and
  the neck.

  Then the valleys are rounded to at least the wall and the peaks to twice the wall, so the
  inside, the outline moved in by the wall along its normal, never folds over itself. Rounding by
  a disc keeps the slope rule exactly (a rounded corner turns between two allowed directions).

  The neck is the body's top `neckHeight`, where the thread is cut: at least the neck's width, its
  top edge on the neck's radius. On most styles it is a plain collar over the shoulder; on the
  Tree the top tier runs on through it to the top, so the tree tapers to its tip.

  A customer's own outline (`BodyOptions.curve`, "Edit the curve") takes the style's place: a
  curve through 4–10 points from the foot's edge to where the neck starts, then the neck straight
  from there to its top edge. It goes through the same rule: the slope envelope, a 40° roof from
  the neck's top edge that a shoulder never rises through, the rounding and the checks, so a
  wild drag still prints, or is refused with a reason.

  The mesh is the profile sampled by arc length and turned at `segments` angles: outer rings
  from the foot up, the lip, the bore, the ceiling cone, the inner rings back down, the inner
  floor; a pole at each end. Each inner ring that is the offset of an outer ring names it
  (`twin`), and every ring keeps its normal, so a relief can later push an outer vertex along its
  normal at (s, theta) and move its twin with it.
*/
import { solidFromMesh, type MeshData } from '@vostok/manifold';
import { THREAD_RADII } from './thread';

/** The fixed numbers of a turned body, mm and degrees. */
export const BODY = {
  /** Outside of the neck, across. */
  neckOD: 14.5,
  /** Neck above where the shoulder reaches it. */
  neckHeight: 7,
  /** The solid foot disc (the provenance mark goes in it). */
  footThickness: 3,
  /** Size: across the widest point for a round style, foot to neck top for a tall one
   *  (`BODY_STYLE_SIZE`). Ian, 2026-11-19: "70 mm" is a ball 70 mm across. */
  sizeMin: 50,
  sizeMax: 120,
  sizeDefault: 70,
  /** The slope rule: degrees from horizontal. */
  alphaDefault: 40,
  /** Below this the slicer wants supports: refused. Between it and the default: a warning. */
  alphaFloor: 30,
  /** Two Bambu loops; three when the size is above `thickWallAbove`. */
  wallThin: 0.88,
  wallThick: 1.32,
  thickWallAbove: 90,
  layer: 0.2,
  /** Largest step in or out from one layer to the next the rule allows at 40 degrees. */
  maxStep: 0.25,
  /** PLA, g/cm3. */
  density: 1.24,
  /** Height / foot across: up to `aspectBrim` nothing; up to `aspectMax` an 8 mm brim; above, refused. */
  aspectBrim: 3,
  aspectMax: 4.5,
  tallBrim: 8,
  /** The cavity is never narrower than this across (the snowman's waist). */
  minCavity: 6,
  triangleBudget: 120_000,
  /** A point's radius at its very end (the Icicle's): Ø 0.3, under one 0.4 mm line, so the
   *  printer's last layers are a point. */
  tipR: 0.15,
  /** Under a point's cavity, a solid tip: the provenance voids sit where the outside is at least
   *  this far from the axis past the deepest cut, and the cavity closes above them as a cone this
   *  steep (degrees from horizontal: a ceiling, as it prints on its neck). */
  plugR: 2.75,
  plugCone: 60,
  /** An open mouth's rim (the Open bell's): a solid ring this wide on the plate and this tall. */
  rimWidth: 3,
  rimHeight: 3,
} as const;

export const BODY_STYLES = ['classic', 'drop', 'egg', 'onion', 'lantern', 'spindle', 'bell', 'open-bell', 'sleigh-bell', 'snowman', 'tree', 'icicle'] as const;
export type BodyStyle = (typeof BODY_STYLES)[number];

/**
 * How a body meets the plate. `foot`: on a flat foot disc, every style but two. `point`: the
 * Icicle, upside down on its neck, so its point is a true point; the far end of its cavity closes
 * as a steep cone over a solid tip, where the provenance mark goes, and every print rule is judged
 * the other way up. `mouth`: the Open bell, on the rim of its open mouth, a solid ring where the
 * mark goes.
 */
export type BodyBase = 'foot' | 'point' | 'mouth';
const BASE: Partial<Record<BodyStyle, BodyBase>> = { icicle: 'point', 'open-bell': 'mouth' };
export const bodyBase = (style: BodyStyle): BodyBase => BASE[style] ?? 'foot';
/** Whether a style prints standing on its neck, point up (the Icicle): it takes a screw-in hanger
 *  only, since the neck is what stands on the plate. */
export function printsOnNeck(style: BodyStyle): boolean {
  return bodyBase(style) === 'point';
}

/** What a style's size measures: round styles their width, tall ones their height with the neck. */
export const BODY_STYLE_SIZE: Record<BodyStyle, 'width' | 'height'> = {
  classic: 'width',
  onion: 'width',
  lantern: 'width',
  bell: 'width',
  'open-bell': 'width',
  'sleigh-bell': 'width',
  drop: 'height',
  egg: 'height',
  spindle: 'height',
  snowman: 'height',
  tree: 'height',
  icicle: 'height',
};

/** The style whose top tier runs on through the neck to the top: the Tree, one tree to its tip. */
const TAPERED: ReadonlySet<BodyStyle> = new Set<BodyStyle>(['tree']);

/** A customer's own outline ("Edit the curve"). */
export interface BodyCurve {
  /** (r, z) in mm at `size`, rising in z: the foot's edge first (z = 0), where the neck starts
   *  last. The neck then runs straight from the last point to its top edge, `BODY.neckHeight`
   *  higher on the neck's radius: a collar when the last point is on the neck's radius, a taper
   *  when it is further out. */
  points: [r: number, z: number][];
  /** A smooth curve through the points (a monotone cubic: it never swings past its neighbours, so
   *  the widest point is a point); else straight lines with a corner at each. */
  round: boolean;
  /** The Size it was drawn at. At another Size every point scales with it, except the last
   *  point's distance from the axis, which is the neck's and stays in mm (`curveAt`). */
  size: number;
}

/** The limits of a customer's outline. */
export const BODY_CURVE = {
  /** The foot, the neck's start and two to eight between. */
  minPoints: 4,
  maxPoints: 10,
  /** A dragged point snaps to this, mm (Shift drags free). */
  step: 1,
  /** Nothing nearer the axis than this, mm: the cavity stays `BODY.minCavity` across inside the
   *  thickest wall. */
  minR: 5,
  /** The editor's frame (`curveFrame`): this share of room round the style's own outline, and a
   *  half-width at least this share of the frame's height. */
  frameRoom: 0.25,
  frameAspect: 0.45,
} as const;

export interface BodyOptions {
  style?: BodyStyle;
  /** mm, 50–120, default 70: across a round style, foot to neck top for a tall one
   *  (`BODY_STYLE_SIZE`). With a `curve`, the scale the curve is drawn at (see `BodyCurve.size`). */
  size?: number;
  /** The customer's own outline in place of the style's. One that `cleanCurve` cannot use is
   *  ignored, and the style is built. */
  curve?: BodyCurve | null;
  /** The slope rule, degrees from horizontal. Default 40. */
  alpha?: number;
  /** Force the wall, mm. Default 0.88 up to size 90, 1.32 above. */
  wall?: number;
  /** Radius of the plain bore through the neck into the cavity, which the thread is cut round.
   *  Default `THREAD_RADII.minor - 0.75`. */
  boreR?: number;
  /** End in a finial instead of the neck (`BodyFinial`). Absent: the neck, as always. */
  finial?: BodyFinial | null;
}

/**
 * A top the body narrows into instead of its neck, for a hanger printed in one piece with it.
 * From where the outline comes in to the neck's radius (the collar's foot; on the Tree, its top)
 * the shoulder carries on inward at its own slope, at least `lean`, down to a stem of radius
 * `waist`; the valley where it turns up is rounded to `sweep`; the `head` stands on the stem.
 * Nothing under the head widens faster than the slope rule. Below where it starts the outline is
 * the neck's own, so the words and the pattern are where they always are. The neck's numbers
 * (`neckR`, `boreR`, `boreBottom`, `threadFrom`) stay where a thread would be, and the bore still
 * runs to the top: a finial has no thread, so the caller fills it.
 */
export interface BodyFinial {
  /** The stem's radius, mm (no more than the neck's). */
  waist: number;
  /** The least the shoulder carries on inward, mm for each mm up (a pinched neck that arrives
   *  upright still narrows). At most the slope rule's. */
  lean: number;
  /** Radius of the valley where the shoulder turns up into the stem, mm. */
  sweep: number;
  /** The head starts no lower than this over where the finial starts, mm, the stem running on
   *  straight up to it (room over the cavity's top). Default 0. */
  rise?: number;
  /** The head's outline: (r, h) points rising in h from 0, where the stem has turned straight up
   *  (or `rise`, if higher), straight between them. The last is the top: a flat top of that radius. */
  head: readonly (readonly [r: number, h: number])[];
}

/** A point of a profile in the (r, z) half-plane with its outward normal. */
export interface ProfilePoint {
  r: number;
  z: number;
  nr: number;
  nz: number;
}

export interface BodyDiagnostics {
  /** Why this body cannot be printed, or null. */
  refused: string | null;
  /** 8 when the body is tall for its foot and needs the tall brim, else 0. */
  brim: number;
  warnings: string[];
  /** What the engine changed in a customer's outline, in the customer's words, for the status
   *  line. Empty for a style. */
  notes: string[];
}

export interface BodyOutline {
  style: BodyStyle;
  /** How it stands on the plate (`BodyBase`): its foot, its neck (a point's), or its open mouth. */
  base: BodyBase;
  /** The size asked for (see `BodyOptions.size`). */
  size: number;
  /** Foot to the top of the neck, as built. */
  height: number;
  alpha: number;
  wall: number;
  footR: number;
  /** Widest radius. */
  maxR: number;
  /** Where the neck starts, `BODY.neckHeight` under `height`: where the shoulder reaches the
   *  collar, or on the Tree where its top tier enters the neck. No pattern goes above it. */
  neckStart: number;
  neckR: number;
  boreR: number;
  /** Where the bore opens into the cavity: the top of the ceiling cone. */
  boreBottom: number;
  /** `from` for `threadBore(wasm, { from, to: height })`: low enough that the thread's flat end
   *  lies in the cavity, under the ceiling cone. */
  threadFrom: number;
  /** The outer outline, foot edge (z = 0) to the neck top, finely sampled, normals outward. */
  outer: ProfilePoint[];
  /** The inner surface, inner floor edge (z = footThickness) up to the bore's top, sampled the
   *  same way; its normals point away from the wall, into the cavity. On a point, from where its
   *  closing cone leaves the axis (`innerPole`); on an open mouth, from the rim's inner edge on
   *  the plate. */
  inner: ProfilePoint[];
  /** Where the inner surface closes on the axis at the bottom: the inner floor's centre (z =
   *  footThickness), a point's cone apex, or null for an open mouth. */
  innerPole: number | null;
  /** No letter lower than this, mm (a body made in two halves keeps its words off the joint).
   *  Absent: `WRAP.footClear`. `bodyOutline` never sets it; the caller does. */
  wordsFrom?: number;
  /** A body that ends in a finial (`BodyOptions.finial`): where it leaves the neck's radius, and
   *  where its head starts (h = 0), mm. `height` is the head's top. Absent: the neck. */
  finial?: { base: number; head: number };
  diagnostics: BodyDiagnostics;
}

const DZ = 0.05;
const rad = (d: number) => (d * Math.PI) / 180;
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const ball = (z: number, c: number, R: number) => {
  const d = z - c;
  return d * d >= R * R ? 0 : Math.sqrt(R * R - d * d);
};

interface ShapeCtx {
  H: number;
  alpha: number;
  wall: number;
  neckR: number;
}
/** A style's own outline, r at height z in [0, b]: before the slope rule. `b` sets the scale. */
type Shape = (z: number) => number;

const STYLE: Record<BodyStyle, (b: number, c: ShapeCtx) => Shape> = {
  // A ball, as tall as the body.
  classic: (b) => (z) => ball(z, b / 2, b / 2),
  // A ball under a cone that comes to a point in the neck.
  drop: (b) => {
    const R = 0.31 * b;
    const d = b - R;
    const zt = R + (R * R) / d;
    const rt = R * Math.sqrt(1 - (R / d) ** 2);
    return (z) => (z <= zt ? ball(z, R, R) : z >= b ? 0 : (rt * (b - z)) / (b - zt));
  },
  // A taller oval, fuller below, standing on a slice off its broad end (an egg on its tip would
  // be too narrow a foot for its height).
  egg: (b) => (z) => {
    const cut = 0.15;
    const u = -1 + cut + ((2 - cut) * z) / b;
    return Math.abs(u) >= 1 ? 0 : 0.36 * b * Math.sqrt(1 - u * u) * (1 - 0.12 * u);
  },
  // A wide low bulb, then an ogee pinching into the neck.
  onion: (b, c) => {
    const R = 0.4 * b;
    return (z) => (z <= R ? ball(z, R, R) : z >= b ? 0 : c.neckR + (R - c.neckR) * (1 - smooth((z - R) / (b - R))));
  },
  // A barrel with a band near the foot and one near the roof; the roof is the 40 degree cone.
  lantern: (b) => {
    const Rb = 0.3 * b;
    const band = 0.035 * b;
    return (z) => {
      if (z < 0.1 * b) return 0.24 * b;
      if (z > 0.8 * b) return 0;
      const inBand = (z >= 0.1 * b && z <= 0.16 * b) || (z >= 0.72 * b && z <= 0.8 * b);
      return Rb + (inBand ? band : 0);
    };
  },
  // Two cones, widest a little under the middle; the lower one stops at a foot H/4.4 across.
  spindle: (b, c) => {
    const footR = c.H / 8.8;
    const rm = Math.max(0.3 * b, footR + 2);
    const zm = 0.45 * b;
    return (z) => (z <= zm ? footR + ((rm - footR) * z) / zm : z >= b ? 0 : (rm * (b - z)) / (b - zm));
  },
  // A closed bell: the mouth is the foot, a lip whose underside leans out, the flank sweeping in
  // to the crown.
  bell: (b) => (z) => {
    if (z <= 0.07 * b) return 0.38 * b + (0.06 * b * z) / (0.07 * b);
    if (z <= 0.72 * b) {
      const v = (z - 0.07 * b) / (0.65 * b);
      return 0.3 * b + 0.14 * b * (1 - v) ** 2;
    }
    return ball(z, 0.72 * b, 0.28 * b) * (0.3 / 0.28);
  },
  // A ball with a double band round its middle: two beads standing 8 % of the radius proud, a
  // groove between them on the equator. The slope rule gives each bead 40° flanks and the rounding
  // a round crest, so the groove is a rounded V. (Its holes and slots are cuts, not an outline.)
  'sleigh-bell': (b) => {
    const R = b / 2;
    const proud = 0.08 * R;
    const flat = 0.03 * R;
    const at = 0.078 * R;
    return (z) => (Math.abs(Math.abs(z - R) - at) <= flat ? R + proud : ball(z, R, R));
  },
  // Two balls, the lower one sitting on a slice off its bottom as a snowman sits in the snow, or
  // its foot is too narrow for its height. The waist is at least the upper ball's own foot,
  // R2 tan(alpha/2), and wide enough to keep the cavity BODY.minCavity across: one cavity.
  snowman: (b, c) => {
    const R1 = 0.34 * b;
    const c1 = 0.8 * R1;
    const R2 = 0.7 * R1;
    const c2 = b - R2;
    const waist = Math.max(R2 * Math.tan(rad(c.alpha / 2)), BODY.minCavity / 2 + 2 * c.wall);
    return (z) => Math.max(ball(z, c1, R1), ball(z, c2, R2), z >= c1 && z <= c2 ? waist : 0);
  },
  // Three stacked cones; the slope rule turns each tier's underside into a cone of its own.
  tree: (b) => {
    const tiers: [number, number, number][] = [
      [0.08, 0.75, 0.38],
      [0.36, 0.95, 0.3],
      [0.62, 1.12, 0.21],
    ];
    return (z) => {
      let r = z < 0.08 * b ? 0.12 * b : 0;
      for (const [z0, z1, rb] of tiers) if (z >= z0 * b && z <= Math.min(z1 * b, b)) r = Math.max(r, (rb * b * (z1 * b - z)) / ((z1 - z0) * b));
      return r;
    };
  },
  // Point down, a true point (it prints standing on its neck: `BodyBase` 'point'). Fullest near
  // the top, as a glass icicle is. From the point, a long even taper: straight over its lower half,
  // then rounding into the widest (a parabola that meets the straight line at its own slope and is
  // upright at the widest). Over the widest, a rounded shoulder: a quarter ellipse in to the neck's
  // radius at b, which the slope rule turns into a 40° cone where it comes in to the collar. The
  // widest is the neck's radius plus a tenth of the height, so the shoulder always stands well
  // clear of the collar, a small Size is fuller for its height, and under the neck the cavity stays
  // wider than the thread's end over the deepest relief cut. The last 1.5 mm is a needle at 0.2 mm
  // a millimetre, so the printer's last layers are a point.
  icicle: (b, c) => {
    const zw = 0.78 * b;
    const W = c.neckR + 0.1 * c.H;
    // The needle: from `BODY.tipR` at the end out to `rn`, `zn` up.
    const zn = 1.5;
    const rn = BODY.tipR + 0.2 * zn;
    // The taper, t from the needle (0) to the widest (1): s·t up to t0, then 1 − A(1 − t)², the same
    // there in value and slope, and flat at t = 1.
    const t0 = 0.5;
    const s = 2 / (1 + t0);
    const A = s / (2 * (1 - t0));
    const taper = (t: number) => (t <= t0 ? s * t : 1 - A * (1 - t) ** 2);
    return (z) => {
      if (z <= zn) return BODY.tipR + ((rn - BODY.tipR) * z) / zn;
      if (z <= zw) return rn + (W - rn) * taper((z - zn) / (zw - zn));
      if (z >= b) return 0;
      const u = (z - zw) / (b - zw);
      return c.neckR + (W - c.neckR) * Math.sqrt(1 - u * u);
    };
  },
  // The Bell with its mouth open (`BodyBase` 'mouth').
  'open-bell': (b, c) => STYLE.bell(b, c),
};

/** The style's outline raised to keep the slope rule, with the neck, on a grid of DZ from z = 0.
 *  `neckStart` is where the outline comes in to the neck's radius: the collar's foot, or on a
 *  tapered style the top. */
function envelope(style: BodyStyle, b: number, c: ShapeCtx, L: number): { g: Float64Array; neckStart: number } {
  const shape = STYLE[style](b, c);
  const n = Math.ceil((1.6 * b + 40) / DZ) + 1;
  const g = new Float64Array(n);
  let wide = 0;
  for (let i = 0; i < n; i++) {
    const z = i * DZ;
    g[i] = z <= b ? Math.max(0, shape(z)) : 0;
    if (g[i]! > g[wide]!) wide = i;
  }
  // The neck rises from the widest point up: the shoulder is whatever the slope rule makes of
  // the body above it, meeting the neck.
  for (let i = wide; i < n; i++) g[i] = Math.max(g[i]!, c.neckR);
  const step = L * DZ;
  for (let i = 1; i < n; i++) g[i] = Math.max(g[i]!, g[i - 1]! - step);
  for (let i = n - 2; i >= 0; i--) g[i] = Math.max(g[i]!, g[i + 1]! - step);
  let last = -1;
  for (let i = n - 1; i >= 0; i--)
    if (g[i]! > c.neckR + 1e-9) {
      last = i;
      break;
    }
  // No wider than the neck: no body at all at this scale.
  if (last < 0) return { g, neckStart: -Infinity };
  return { g, neckStart: last * DZ + Math.min(DZ, (g[last]! - c.neckR) / L) };
}

/**
 * The outline with its valleys rounded to at least the wall (closing) and then its peaks to twice
 * the wall (opening): every convex bend is then at least 2 × wall round, so the inside, the wall
 * nearer, cannot fold. Below the foot the outline carries on as its first stretch does, so the
 * foot's edge stays sharp; `f[i + m]` is the outline at z = i·DZ.
 */
function rounded(g: Float64Array, wall: number): { f: Float64Array; m: number } {
  const rv = Math.max(wall, 1);
  const rp = 2 * wall;
  const m = Math.ceil((rv + rp + 1) / DZ);
  const ext = new Float64Array(g.length + m);
  const s0 = g[1]! - g[0]!;
  for (let i = 0; i < m; i++) ext[i] = g[0]! - s0 * (m - i);
  ext.set(g, m);
  return { f: morph(morph(morph(morph(ext, rv, 1), rv, -1), rp, -1), rp, 1), m };
}

/** Grow (sign 1) or shrink (sign -1) the region r <= g(z) by a disc of radius rho. */
function morph(g: Float64Array, rho: number, sign: 1 | -1): Float64Array {
  const K = Math.floor(rho / DZ);
  const h = new Float64Array(2 * K + 1);
  for (let k = -K; k <= K; k++) h[k + K] = Math.sqrt(Math.max(0, rho * rho - (k * DZ) ** 2));
  const n = g.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let best = sign > 0 ? -Infinity : Infinity;
    for (let k = -K; k <= K; k++) {
      const j = i + k < 0 ? 0 : i + k >= n ? n - 1 : i + k;
      const v = g[j]! + sign * h[k + K]!;
      if (sign > 0 ? v > best : v < best) best = v;
    }
    out[i] = best;
  }
  return out;
}

/** Outward normals of a polyline going up, from its neighbours. */
function withNormals(pts: { r: number; z: number }[]): ProfilePoint[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const c = pts[Math.min(pts.length - 1, i + 1)]!;
    const tr = c.r - a.r;
    const tz = c.z - a.z;
    const l = Math.hypot(tr, tz) || 1;
    return { r: p.r, z: p.z, nr: tz / l, nz: -tr / l };
  });
}

interface InnerPath {
  /** From the floor edge up to the bore's top. */
  points: ProfilePoint[];
  /** For each point, the index of the outer point it is the offset of, or -1. */
  twin: number[];
  /** Where it closes on the axis at the bottom (`BodyOutline.innerPole`). */
  pole: number | null;
}

/**
 * A point's solid tip, for a cavity moved in `cut` mm past the wall (a relief's deepest cut):
 * where its provenance voids go (`voidZ`, a zone 2 mm tall within 0.9 mm of the axis, voids of
 * Ø 0.5–0.7 with 0.9 mm of solid all round them) and the apex of the cone the cavity closes with
 * above them (`BODY.plugCone`). `outer` is the outline, rising from the point.
 */
export function tipPlug(outer: readonly { r: number; z: number }[], cut: number): { voidZ: number; apex: number } {
  const want = BODY.plugR + cut;
  let z = outer[outer.length - 1]!.z;
  for (let i = 1; i < outer.length; i++)
    if (outer[i]!.r >= want) {
      const a = outer[i - 1]!;
      const b = outer[i]!;
      z = a.z + ((want - a.r) / (b.r - a.r || 1)) * (b.z - a.z);
      break;
    }
  // 0.9 mm of solid under the lowest void (the point's own end) and above the highest, where the
  // cone at 60° stands 2.6 mm over the zone: 1.3 mm square to it.
  const voidZ = Math.max(1.25, z);
  return { voidZ, apex: voidZ + 2 + 2.6 };
}

/**
 * The bottom of a cavity on a point or an open mouth, given its profile `q` (the outline moved in
 * by the wall plus `cut`, rising in z): the points to put before `q[from]`, and where the cavity
 * closes on the axis (null: it does not, the mouth is open). Point: up the cone from the apex
 * `tipPlug` gives until it meets q. Mouth: the rim's inner face, `BODY.rimWidth` inside the
 * mouth's edge, from `below` up to `BODY.rimHeight`, then out at 45° until it meets q. Null when
 * they never meet.
 */
export function cavityBase(base: 'point' | 'mouth', outer: readonly { r: number; z: number }[], q: readonly { r: number; z: number }[], cut: number, below: number): { lead: { r: number; z: number }[]; from: number; pole: number | null } | null {
  const lerp = (a: { r: number; z: number }, b: { r: number; z: number }, t: number) => ({ r: a.r + t * (b.r - a.r), z: a.z + t * (b.z - a.z) });
  if (base === 'point') {
    const { apex } = tipPlug(outer, cut);
    const k = Math.tan(rad(BODY.plugCone));
    const coneR = (z: number) => (z - apex) / k;
    const i = q.findIndex((p) => p.z >= apex && p.r >= 0 && p.r <= coneR(p.z));
    if (i < 1) return null;
    const a = q[i - 1]!;
    const b = q[i]!;
    let C = { r: b.r, z: b.z };
    if (a.z >= apex && a.r >= 0) {
      const f0 = a.r - coneR(a.z);
      const f1 = b.r - coneR(b.z);
      C = lerp(a, b, Math.min(1, Math.max(0, f0 / (f0 - f1 || 1))));
    }
    // Down the cone from where it meets q to the axis: the apex, or where q itself leaves the axis.
    const pole = C.z - C.r * k;
    const r0 = Math.min(0.3, C.r / 2);
    return { lead: r0 > 1e-3 ? [{ r: r0, z: pole + r0 * k }, C] : [C], from: i, pole };
  }
  // The rim's inside: upright to its top, then out at 45°. Where q is already inside that (a deep
  // cut moves the cavity in past the rim), the cavity is q, upright under its first point.
  const rIn = outer[0]!.r - BODY.rimWidth;
  const top = BODY.rimHeight;
  const bevel = (z: number) => rIn + Math.max(0, z - top);
  if (rIn <= 0) return null;
  const i = q.findIndex((p) => p.r <= bevel(p.z));
  if (i < 0) return null;
  if (i === 0) return { lead: [{ r: q[0]!.r, z: below }], from: 0, pole: null };
  const a = q[i - 1]!;
  const b = q[i]!;
  const f0 = a.r - bevel(a.z);
  const f1 = b.r - bevel(b.z);
  const C = lerp(a, b, Math.min(1, Math.max(0, f0 / (f0 - f1 || 1))));
  return { lead: C.z > top + 1e-6 ? [{ r: rIn, z: below }, { r: rIn, z: top }, C] : [{ r: rIn, z: below }, C], from: i, pole: null };
}

/**
 * The inside: each outer point moved in by the wall along its normal, cut at the inner floor
 * (z = footThickness) and at the ceiling cone, then the cone up to the bore and the bore to the
 * top. The ceiling cone is the shoulder's own offset carried in to the bore; where the outline
 * meets the neck more steeply than `alpha` the wall under it is thicker, never thinner. On a
 * point or an open mouth the bottom is `cavityBase`'s instead of the floor.
 */
function innerPath(outer: ProfilePoint[], o: { wall: number; alpha: number; boreR: number; boreBottom: number; top: number; base?: BodyBase }): InnerPath {
  const tanA = Math.tan(rad(o.alpha));
  const cone = (r: number) => o.boreBottom - (r - o.boreR) * tanA;
  // The inside's normal points away from the wall, into the cavity: the outer one reversed.
  const q = outer.map((p) => ({ r: p.r - o.wall * p.nr, z: p.z - o.wall * p.nz, nr: -p.nr, nz: -p.nz }));
  const floor = BODY.footThickness;
  const base = o.base ?? 'foot';
  const under = base === 'foot' ? null : cavityBase(base, outer, q, 0, 0);
  if (base !== 'foot' && !under) throw new Error('turned body: the inside does not fit between the foot and the neck');
  let k0 = under ? under.from : q.findIndex((p) => p.z >= floor);
  let k1 = -1;
  for (let k = q.length - 1; k >= 0; k--)
    if (q[k]!.z <= cone(q[k]!.r) + 1e-6) {
      k1 = k;
      break;
    }
  if (k0 < (under ? 0 : 1) || k1 < k0 || k1 >= q.length - 1) throw new Error('turned body: the inside does not fit between the foot and the neck');
  // The two cuts are found on the outline between two samples and then offset, not on the chord
  // between two inner samples: across a rounded valley the inner samples are farther apart than
  // the outer ones, and their chord would cut into the wall.
  const offsetAt = (k: number, t: number): ProfilePoint => {
    const a = outer[k]!;
    const b = outer[k + 1]!;
    let nr = a.nr + (b.nr - a.nr) * t;
    let nz = a.nz + (b.nz - a.nz) * t;
    const l = Math.hypot(nr, nz) || 1;
    nr /= l;
    nz /= l;
    return { r: a.r + (b.r - a.r) * t - o.wall * nr, z: a.z + (b.z - a.z) * t - o.wall * nz, nr: -nr, nz: -nz };
  };
  // Bisect the outline between samples k and k + 1 for where the offset leaves `inside`.
  const cut = (k: number, inside: (p: ProfilePoint) => boolean): ProfilePoint => {
    let lo = 0;
    let hi = 1;
    for (let it = 0; it < 40; it++) {
      const mid = (lo + hi) / 2;
      if (inside(offsetAt(k, mid))) lo = mid;
      else hi = mid;
    }
    return offsetAt(k, lo);
  };
  const P = cut(k1, (p) => p.z <= cone(p.r) + 1e-6);
  P.z = cone(P.r);
  const points: ProfilePoint[] = [];
  const twin: number[] = [];
  const push = (p: ProfilePoint, t: number) => {
    const prev = points[points.length - 1];
    if (prev && Math.hypot(p.r - prev.r, p.z - prev.z) < 1e-3) {
      if (t >= 0) {
        points[points.length - 1] = p;
        twin[twin.length - 1] = t;
      }
      return;
    }
    points.push(p);
    twin.push(t);
  };
  if (under) {
    // Each lead point's normal into the cavity, from the segment above it.
    under.lead.forEach((p, i) => {
      const n = under.lead[i + 1] ?? q[k0]!;
      const tr = n.r - p.r;
      const tz = n.z - p.z;
      const l = Math.hypot(tr, tz) || 1;
      push({ r: p.r, z: p.z, nr: -tz / l, nz: tr / l }, -1);
    });
  } else {
    const B = cut(k0 - 1, (p) => p.z < floor);
    B.z = floor;
    push(B, -1);
  }
  for (let k = k0; k <= k1; k++) push(q[k]!, k);
  push(P, -1);
  const cn = { nr: -Math.sin(rad(o.alpha)), nz: -Math.cos(rad(o.alpha)) };
  push({ r: o.boreR, z: o.boreBottom, ...cn }, -1);
  push({ r: o.boreR, z: o.top, nr: -1, nz: 0 }, -1);
  return { points, twin, pole: under ? under.pole : floor };
}

/** Solve the style's scale so the body is `c.H` from the foot to the top of the neck. */
function solveScale(style: BodyStyle, c: ShapeCtx, L: number): number {
  const total = (b: number) => envelope(style, b, c, L).neckStart + (TAPERED.has(style) ? 0 : BODY.neckHeight);
  let lo = 0.2 * c.H;
  let hi = 1.5 * c.H;
  if (!(total(lo) < c.H && total(hi) > c.H)) throw new Error(`turned body: no ${style} is ${c.H} mm high`);
  for (let it = 0; it < 48; it++) {
    const mid = (lo + hi) / 2;
    if (total(mid) < c.H) lo = mid;
    else hi = mid;
  }
  // The side that fits: the neck is then at least BODY.neckHeight, and the body exactly H high.
  return lo;
}

/** Solve the style's scale so the body is `width` across at its widest (before rounding). */
function solveWidth(style: BodyStyle, c: ShapeCtx, L: number, width: number): number {
  const across = (b: number) => {
    const { g } = envelope(style, b, c, L);
    let m = 0;
    for (let i = 0; i < g.length; i++) m = Math.max(m, g[i]!);
    return 2 * m;
  };
  let lo = 0.2 * width;
  let hi = 3 * width;
  if (!(across(lo) < width && across(hi) > width)) throw new Error(`turned body: no ${style} is ${width} mm across`);
  for (let it = 0; it < 48; it++) {
    const mid = (lo + hi) / 2;
    if (across(mid) < width) lo = mid;
    else hi = mid;
  }
  return lo;
}

/* ------------------------------------------------------------------ the customer's outline */

/**
 * r at height z of the curve through `pts` (rising in z), held at the end points beyond them.
 * Straight: a line between each pair. Round: Steffen's monotone cubic, whose slope at a point is
 * zero where the points either side are both nearer the axis or both further out, and never
 * steeper than twice either neighbouring chord: no swing past a neighbour, so the curve's widest
 * point is one of the points.
 */
function curveFn(pts: readonly (readonly [number, number])[], round: boolean): (z: number) => number {
  const n = pts.length;
  const zs = pts.map((p) => p[1]);
  const rs = pts.map((p) => p[0]);
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(zs[i + 1]! - zs[i]!);
    d.push((rs[i + 1]! - rs[i]!) / h[i]!);
  }
  const m = new Float64Array(n);
  if (round) {
    m[0] = d[0]!;
    m[n - 1] = d[n - 2]!;
    for (let i = 1; i < n - 1; i++) {
      const a = d[i - 1]!;
      const b = d[i]!;
      if (a * b <= 0) continue;
      const p = (a * h[i]! + b * h[i - 1]!) / (h[i - 1]! + h[i]!);
      m[i] = Math.sign(a) * Math.min(2 * Math.abs(a), 2 * Math.abs(b), Math.abs(p));
    }
  }
  return (z: number) => {
    if (z <= zs[0]!) return rs[0]!;
    if (z >= zs[n - 1]!) return rs[n - 1]!;
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (zs[mid]! <= z) lo = mid;
      else hi = mid;
    }
    const t = (z - zs[lo]!) / h[lo]!;
    if (!round) return rs[lo]! + (rs[hi]! - rs[lo]!) * t;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * rs[lo]! + (t3 - 2 * t2 + t) * h[lo]! * m[lo]! + (-2 * t3 + 3 * t2) * rs[hi]! + (t3 - t2) * h[lo]! * m[hi]!;
  };
}

/**
 * A customer's outline as the engine can use it, or null when there is none in it (a saved file
 * or a share link is untrusted). Points are made numbers, put in order up the body, the first
 * moved to the floor, any point within 0.01 mm of the one under it dropped, radii below 0 pulled
 * to 0; fewer than `BODY_CURVE.minPoints` or more than `maxPoints` left, or no Size, is null.
 * `round` is true unless it is false.
 */
export function cleanCurve(x: unknown): BodyCurve | null {
  if (!x || typeof x !== 'object') return null;
  const c = x as { points?: unknown; round?: unknown; size?: unknown };
  const size = Number(c.size);
  if (!(Number.isFinite(size) && size > 0) || !Array.isArray(c.points)) return null;
  const given: [number, number][] = [];
  for (const p of c.points as unknown[]) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const r = Number(p[0]);
    const z = Number(p[1]);
    if (Number.isFinite(r) && Number.isFinite(z)) given.push([Math.max(0, r), Math.max(0, z)]);
  }
  given.sort((a, b) => a[1] - b[1]);
  const points: [number, number][] = [];
  for (const p of given) {
    if (!points.length) points.push([p[0], 0]);
    else if (p[1] - points[points.length - 1]![1] >= 0.01) points.push(p);
  }
  if (points.length < BODY_CURVE.minPoints || points.length > BODY_CURVE.maxPoints) return null;
  return { points, round: c.round !== false, size };
}

/** The outline at another Size: every point scaled by size / curve.size, but the last point's
 *  distance from the axis, which belongs to the neck (the same at every Size). */
export function curveAt(curve: BodyCurve, size: number): BodyCurve {
  const k = size / curve.size;
  const last = curve.points.length - 1;
  return { points: curve.points.map(([r, z], i): [number, number] => [i === last ? r : r * k, z * k]), round: curve.round, size };
}

/** How far from the axis and how high a point of the outline may go, mm: the editor's frame for
 *  a style at this Size. Room round the style's own outline (`BODY_CURVE.frameRoom` wider, and as
 *  much higher), never narrower than `frameAspect` of its height, so a thin style still has room
 *  to grow. It follows Size, so the picture in the editor stays the same as Size changes. */
export function curveFrame(style: BodyStyle, size: number): { width: number; height: number } {
  const o = bodyOutline({ style, size });
  const height = (1 + BODY_CURVE.frameRoom) * o.height;
  return { width: Math.max((1 + BODY_CURVE.frameRoom) * o.maxR, BODY_CURVE.frameAspect * height), height };
}

/** How far under a drawn neck its floor (never narrower than the neck) starts, mm. */
const NECK_MARGIN = 3;

/**
 * A customer's outline on the DZ grid, held to the rule. The curve up to the last point, nothing
 * nearer the axis than `BODY_CURVE.minR`, never narrower than the neck from a little under it;
 * raised to keep the slope rule; then a shoulder flatter than the rule is brought down under a
 * roof at `alpha` from the neck's foot, as a style's shoulder meets its collar, and the neck is
 * the neck whatever is under it: straight from its foot (the last point, no further out than the
 * rule allows the neck to lean) to its top edge.
 */
function curveEnvelope(curve: BodyCurve, size: number, c: ShapeCtx, L: number, point = false): { g: Float64Array; neckStart: number; top: number; moved: number } {
  const pts = curveAt(curve, size).points;
  const last = pts[pts.length - 1]!;
  const neckStart = last[1];
  const top = neckStart + BODY.neckHeight;
  const foot = Math.min(Math.max(last[0], c.neckR), c.neckR + BODY.neckHeight * L);
  const neck = (z: number) => foot + ((c.neckR - foot) * (z - neckStart)) / BODY.neckHeight;
  const at = curveFn(pts, curve.round);
  const n = Math.ceil((top + 40) / DZ) + 1;
  const g = new Float64Array(n);
  const drawn = new Float64Array(n);
  // A point comes out from the axis: nothing nearer it than `minR` only once it has got there.
  let reached = !point;
  for (let i = 0; i < n; i++) {
    const z = i * DZ;
    const r = z <= neckStart ? at(z) : z <= top ? neck(z) : c.neckR;
    drawn[i] = r;
    if (!reached && r >= BODY_CURVE.minR) reached = true;
    // The neck's floor starts a little under the neck, so the rounding of a corner where the
    // outline comes out to it never eats into the wall round the thread.
    g[i] = Math.max(r, reached ? BODY_CURVE.minR : BODY.tipR, z >= neckStart - NECK_MARGIN ? c.neckR : 0);
  }
  const step = L * DZ;
  for (let i = 1; i < n; i++) g[i] = Math.max(g[i]!, g[i - 1]! - step);
  for (let i = n - 2; i >= 0; i--) g[i] = Math.max(g[i]!, g[i + 1]! - step);
  for (let i = 0; i < n; i++) {
    const z = i * DZ;
    g[i] = z <= neckStart ? Math.min(g[i]!, foot + (neckStart - z) * L) : z <= top ? neck(z) : c.neckR;
  }
  // How far the rule moved the drawn curve, for the status line.
  let moved = 0;
  for (let i = 0; i * DZ <= neckStart; i++) moved = Math.max(moved, Math.abs(g[i]! - drawn[i]!));
  return { g, neckStart, top, moved };
}

/** A style's outline at this Size on the DZ grid, before the rounding: scaled to the Size, raised
 *  to the slope rule, with its neck. */
function styleEnvelope(style: BodyStyle, size: number, c: ShapeCtx, L: number): { g: Float64Array; neckStart: number; top: number } {
  let b = BODY_STYLE_SIZE[style] === 'height' ? solveScale(style, c, L) : solveWidth(style, c, L, size);
  if (BODY_STYLE_SIZE[style] === 'width') {
    // Rounding can trim a widest point that is a corner (the bell's lip): scale for it.
    for (let it = 0; it < 3; it++) {
      const { f } = rounded(envelope(style, b, c, L).g, c.wall);
      let w = 0;
      for (let i = 0; i < f.length; i++) w = Math.max(w, 2 * f[i]!);
      if (Math.abs(w - size) < 0.01) break;
      b *= size / w;
    }
  }
  const e = envelope(style, b, c, L);
  if (!Number.isFinite(e.neckStart)) throw new Error(`turned body: ${style} is no wider than its neck`);
  // A tapered style's outline reaches the neck's radius at the top; the neck is its last stretch.
  const taper = TAPERED.has(style);
  const top = BODY_STYLE_SIZE[style] === 'height' ? size : e.neckStart + (taper ? 0 : BODY.neckHeight);
  return { g: e.g, neckStart: taper ? top - BODY.neckHeight : e.neckStart, top };
}

/**
 * The outline of a body that ends in a finial (`BodyFinial`), on the grid `g` from z = 0, changed
 * in place from where it comes in to the neck's radius up (below, untouched). The shoulder carries
 * on at its own slope over its last millimetre, held between `lean` and the rule's; the stem and
 * the head over it; the valleys closed with a disc of radius `sweep` (which only ever adds, so the
 * wall over the cavity is never thinner than the shoulder's); then nothing widening upwards faster
 * than the rule. Narrowing upwards is free: the finial is solid. Returns the top, its radius, and
 * where the finial and its head start.
 */
function finialOn(g: Float64Array, neckStart: number, f: BodyFinial, neckR: number, L: number): { top: number; topR: number; base: number; head: number } {
  const n = g.length;
  let ib = Math.max(1, Math.ceil(neckStart / DZ - 1e-9));
  while (ib < n - 1 && g[ib]! > neckR + 1e-6) ib++;
  const base = ib * DZ;
  const back = Math.min(ib, Math.round(1 / DZ));
  const k = Math.min(L, Math.max(f.lean, (g[ib - back]! - g[ib]!) / (back * DZ)));
  const waist = Math.min(f.waist, neckR);
  // Where the shoulder reaches the stem, and where a valley of radius `sweep` there has turned it
  // straight up: its tangent length, sweep · tan(turn / 2), on from the corner. The head no lower
  // than `rise` over the base.
  const meet = base + (neckR - waist) / k;
  const head = Math.max(meet + f.sweep * Math.tan(Math.atan(k) / 2), base + (f.rise ?? 0));
  const pts = f.head;
  const hEnd = pts[pts.length - 1]![1];
  if (head + hEnd + f.sweep > (n - 1) * DZ) throw new Error('turned body: the finial does not fit the grid');
  const radiusAt = (z: number): number => {
    const h = z - head;
    if (h < pts[0]![1]) return waist;
    if (h >= hEnd) return pts[pts.length - 1]![0];
    let j = 1;
    while (pts[j]![1] < h) j++;
    const a = pts[j - 1]!;
    const b = pts[j]!;
    return a[0] + ((b[0] - a[0]) * (h - a[1])) / (b[1] - a[1] || 1);
  };
  const t = Float64Array.from(g);
  for (let i = ib; i < n; i++) t[i] = Math.max(neckR - k * (i * DZ - base), radiusAt(i * DZ));
  const closed = morph(morph(t, f.sweep, 1), f.sweep, -1);
  for (let i = ib; i < n; i++) g[i] = closed[i]!;
  const step = L * DZ;
  for (let i = n - 2; i >= ib; i--) g[i] = Math.max(g[i]!, g[i + 1]! - step);
  return { top: head + hEnd, topR: pts[pts.length - 1]![0], base, head };
}

/**
 * The body's outline for a style and height: the outer and inner profiles, the neck and bore,
 * the foot, and whether it can print (aspect, slope floor, the cavity). Plain numbers, no WASM.
 */
export function bodyOutline(o: BodyOptions = {}): BodyOutline {
  const style = o.style ?? 'classic';
  if (!STYLE[style]) throw new Error(`turned body: no style "${style}"`);
  const size = o.size ?? BODY.sizeDefault;
  const alpha = o.alpha ?? BODY.alphaDefault;
  const wall = o.wall ?? (size > BODY.thickWallAbove ? BODY.wallThick : BODY.wallThin);
  const neckR = BODY.neckOD / 2;
  const boreR = o.boreR ?? THREAD_RADII.minor - 0.75;
  const L = 1 / Math.tan(rad(Math.max(alpha, 1)));
  const diagnostics: BodyDiagnostics = { refused: null, brim: 0, warnings: [], notes: [] };
  const refuse = (why: string) => {
    if (!diagnostics.refused) diagnostics.refused = why;
  };
  if (alpha < BODY.alphaFloor) refuse(`Slopes under ${BODY.alphaFloor}° would need supports inside`);
  else if (alpha < BODY.alphaDefault) diagnostics.warnings.push(`Slopes under ${BODY.alphaDefault}° may sag a little`);
  if (size < BODY.sizeMin || size > BODY.sizeMax) refuse(`Size must be ${BODY.sizeMin}–${BODY.sizeMax} mm`);

  // `c.H` shapes only the tall styles (their foot follows their height); a round style's height
  // is whatever its width makes it.
  const c: ShapeCtx = { H: size, alpha, wall, neckR };
  const curve = o.curve ? cleanCurve(o.curve) : null;
  // A drawn outline stands as its style does: the Icicle's on its neck, the Open bell's open.
  const base = bodyBase(style);
  let g: Float64Array;
  let neckStart: number;
  let top: number;
  if (curve) {
    const e = curveEnvelope(curve, size, c, L, base === 'point');
    ({ g, neckStart, top } = e);
    if (e.moved > 1) diagnostics.notes.push('Outline made steeper so it prints without supports');
  } else ({ g, neckStart, top } = styleEnvelope(style, size, c, L));
  // A finial in place of the neck (`BodyFinial`): the outline from where it leaves the neck's
  // radius up, and the top's own radius. The aspect is judged where the neck's top would be: a
  // slim solid finial no more tips a body over than the screw-in hanger it stands for.
  const neckTop = top;
  let topR = neckR;
  let finial: { base: number; head: number } | null = null;
  if (o.finial) {
    if (base === 'point') throw new Error('turned body: a body printed on its neck takes no finial');
    const e = finialOn(g, neckStart, o.finial, neckR, L);
    ({ top, topR } = e);
    finial = { base: e.base, head: e.head };
  }
  // Above the top the outline runs on as its last millimetre does, so the rounding leaves the
  // neck's top edge on the neck's radius: a collar carries on straight up (as it always has), a
  // taper or a roof carries on inward instead of meeting a collar in a corner the rounding fills.
  {
    const iTop = Math.floor(top / DZ + 1e-9);
    const back = Math.round(1 / DZ);
    const k = Math.min(L, Math.max(0, (g[iTop - back]! - g[iTop]!) / (back * DZ)));
    if (k > 0) for (let i = iTop + 1; i < g.length; i++) g[i] = Math.max(0, g[iTop]! - k * (i - iTop) * DZ);
  }

  const { f, m } = rounded(g, wall);
  const raw: { r: number; z: number }[] = [];
  for (let i = m; i < f.length; i++) {
    const z = (i - m) * DZ;
    if (z >= top - 1e-9) break;
    // A point ends in `BODY.tipR`, never in nothing (the rounding's float noise round the axis).
    raw.push({ r: base === 'point' ? Math.max(f[i]!, BODY.tipR) : f[i]!, z });
  }
  raw.push({ r: topR, z: top });
  const outer = withNormals(raw);
  // The neck's top edge faces out; a finial's top keeps the normal its own outline gives it.
  if (!finial) outer[outer.length - 1] = { r: neckR, z: top, nr: 1, nz: 0 };

  const tanA = Math.tan(rad(alpha));
  const boreBottom = neckStart + (neckR - boreR) * tanA - wall / Math.cos(rad(alpha));
  const threadFrom = boreBottom - (THREAD_RADII.major + 0.05 - boreR) * tanA;
  let inner: ProfilePoint[] = [];
  let innerPole: number | null = BODY.footThickness;
  let lead = 0;
  try {
    const path = innerPath(outer, { wall, alpha, boreR, boreBottom, top, base });
    inner = path.points;
    innerPole = path.pole;
    // A point's cone comes out from the axis: the cavity's width is judged above it.
    if (base === 'point') lead = Math.max(0, path.twin.findIndex((t) => t >= 0));
  } catch (err) {
    // A style always has an inside; a drawn outline too short and wide for one is refused.
    if (!curve) throw err;
    refuse('No room inside this shape: make it taller');
  }

  const footR = outer[0]!.r;
  let maxR = 0;
  for (const p of outer) maxR = Math.max(maxR, p.r);
  if (base === 'point') {
    // It stands on its neck, Ø 14.5, always with the tall brim round it, which is what holds it:
    // the aspect is judged on the brim's outside.
    diagnostics.brim = BODY.tallBrim;
    if (top / (BODY.neckOD + 2 * BODY.tallBrim) > BODY.aspectMax) refuse('Too tall and narrow to stand while printing');
  } else {
    const aspect = neckTop / (2 * footR);
    if (aspect > BODY.aspectMax) refuse('Too tall and narrow to stand while printing');
    else if (aspect > BODY.aspectBrim) diagnostics.brim = BODY.tallBrim;
  }
  let minCav = Infinity;
  for (let i = lead; i < inner.length - 2; i++) minCav = Math.min(minCav, inner[i]!.r);
  if (minCav * 2 < BODY.minCavity - 1e-6) refuse(`The inside narrows to ${(minCav * 2).toFixed(1)} mm: under ${BODY.minCavity} mm it does not print as one hollow`);
  if (!finial && top - threadFrom < 4.5 + 0.8) diagnostics.warnings.push('The neck is short for the thread');

  return { style, base, size, height: top, alpha, wall, footR, maxR, neckStart, neckR, boreR, boreBottom, threadFrom, outer, inner, innerPole, ...(finial ? { finial } : {}), diagnostics };
}

/**
 * A style's own outline as a customer's outline: the editor's first picture, and what "Back to
 * the style" puts back. 4–10 points on the style's outline at this Size, from the foot's edge to
 * where the neck starts, placed where the curve through them keeps nearest the outline: the
 * fewest that keep within 0.3 mm, else ten. Round or straight, whichever keeps nearer (straight
 * for the styles drawn with corners, such as the Tree and the Lantern).
 */
export function styleCurve(style: BodyStyle, size: number = BODY.sizeDefault): BodyCurve {
  // Fitted to the outline before its rounding, which the engine does again: a corner (a tree's
  // tier) is then one point, not two either side of a fillet.
  const alpha = BODY.alphaDefault;
  const c: ShapeCtx = { H: size, alpha, wall: size > BODY.thickWallAbove ? BODY.wallThick : BODY.wallThin, neckR: BODY.neckOD / 2 };
  const env = styleEnvelope(style, size, c, 1 / Math.tan(rad(alpha)));
  const zEnd = env.neckStart;
  const target = (z: number) => {
    const i = Math.min(Math.floor(z / DZ), env.g.length - 2);
    const t = z / DZ - i;
    return env.g[i]! + (env.g[i + 1]! - env.g[i]!) * t;
  };
  const grid: number[] = [];
  for (let z = 0; z < zEnd - 1e-9; z += 0.25) grid.push(z);
  grid.push(zEnd);
  const want = grid.map(target);
  /** The largest gap between the curve through points at these heights and the outline, and where. */
  const miss = (zs: number[], round: boolean): { e: number; at: number } => {
    const f = curveFn(zs.map((z): [number, number] => [target(z), z]), round);
    let e = 0;
    let at = 0;
    grid.forEach((z, k) => {
      const d = Math.abs(f(z) - want[k]!);
      if (d > e) {
        e = d;
        at = z;
      }
    });
    return { e, at };
  };
  const GAP = 1;
  const fit = (round: boolean): { zs: number[]; e: number } => {
    const zs = [0, zEnd];
    let best = miss(zs, round);
    // Add a point where the curve misses most, until it keeps within 0.3 mm or there are ten.
    while (zs.length < BODY_CURVE.maxPoints && (best.e > 0.3 || zs.length < BODY_CURVE.minPoints)) {
      let z = best.at;
      const i = zs.findIndex((q) => q > z);
      if (z - zs[i - 1]! < GAP || zs[i]! - z < GAP) {
        // Too near a point: split the widest span instead.
        let w = 1;
        for (let k = 1; k < zs.length; k++) if (zs[k]! - zs[k - 1]! > zs[w]! - zs[w - 1]!) w = k;
        if (zs[w]! - zs[w - 1]! < 2 * GAP) break;
        z = (zs[w]! + zs[w - 1]!) / 2;
      }
      zs.push(z);
      zs.sort((a, b) => a - b);
      best = miss(zs, round);
    }
    // Then slide each point up or down while that brings the curve nearer, and drop any point
    // the curve keeps within 0.3 mm without.
    const slide = () => {
      for (let pass = 0; pass < 4; pass++) {
        for (const d of [2, 1, 0.5, 0.25]) {
          for (let i = 1; i < zs.length - 1; i++) {
            for (const s of [-d, d]) {
              const z = zs[i]! + s;
              if (z - zs[i - 1]! < GAP || zs[i + 1]! - z < GAP) continue;
              const was = zs[i]!;
              zs[i] = z;
              const m = miss(zs, round);
              if (m.e < best.e - 1e-6) best = m;
              else zs[i] = was;
            }
          }
        }
      }
    };
    slide();
    prune(zs, round);
    best = miss(zs, round);
    slide();
    return { zs, e: best.e };
  };
  const prune = (zs: number[], round: boolean) => {
    for (let i = 1; i < zs.length - 1 && zs.length > BODY_CURVE.minPoints; ) {
      const without = zs.filter((_, k) => k !== i);
      if (miss(without, round).e <= 0.3) zs.splice(i, 1);
      else i++;
    }
  };
  /** Straight: Douglas–Peucker on the outline, which keeps exactly its corners, the tolerance
   *  raised until ten points or fewer will do. */
  const corners = (): { zs: number[]; e: number } => {
    const K = Math.floor(zEnd / DZ);
    const P = Array.from({ length: K + 1 }, (_, k) => [env.g[k]!, k * DZ] as [number, number]);
    if (zEnd - K * DZ > 1e-9) P.push([target(zEnd), zEnd]);
    for (let tol = 0.2; ; tol *= 1.25) {
      const keep = new Uint8Array(P.length);
      keep[0] = keep[P.length - 1] = 1;
      const stack: [number, number][] = [[0, P.length - 1]];
      while (stack.length) {
        const [a, b] = stack.pop()!;
        const [ra, za] = P[a]!;
        const [rb, zb] = P[b]!;
        const len = Math.hypot(rb - ra, zb - za) || 1;
        let far = -1;
        let farD = tol;
        for (let k = a + 1; k < b; k++) {
          const d = Math.abs((rb - ra) * (za - P[k]![1]) - (ra - P[k]![0]) * (zb - za)) / len;
          if (d > farD) {
            farD = d;
            far = k;
          }
        }
        if (far >= 0) {
          keep[far] = 1;
          stack.push([a, far], [far, b]);
        }
      }
      let zs = P.filter((_, k) => keep[k]).map((p) => p[1]);
      // Never two closer than the gap: the lower of a pair goes.
      zs = zs.filter((z, k) => k === 0 || k === zs.length - 1 || (z - zs[k - 1]! >= GAP && zs[k + 1]! - z >= GAP));
      if (zs.length > BODY_CURVE.maxPoints) continue;
      while (zs.length < BODY_CURVE.minPoints) {
        let w = 1;
        for (let k = 1; k < zs.length; k++) if (zs[k]! - zs[k - 1]! > zs[w]! - zs[w - 1]!) w = k;
        zs.splice(w, 0, (zs[w]! + zs[w - 1]!) / 2);
      }
      return { zs, e: miss(zs, false).e };
    }
  };
  const smooth = fit(true);
  const sharp = corners();
  const round = smooth.e <= sharp.e * 1.1;
  const zs = (round ? smooth : sharp).zs;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const points = zs.map((z): [number, number] => [r2(target(z)), r2(z)]);
  // A collar starts on the neck's radius.
  if (!TAPERED.has(style)) points[points.length - 1]![0] = c.neckR;
  return { points, round, size };
}

/** How finely the body is turned. `coarse` while dragging, `full` (the default) for export. */
export type BodyResolution =
  | 'coarse'
  | 'full'
  | {
      segments: number;
      ds: number;
      /** Where the rings go: handed the arc lengths the body would use (every `ds`, closer at the
       *  bends), returns the ones to use, rising from 0 to the outline's length. A relief puts its
       *  own rings where its pattern needs them. Default: the body's own. */
      stations?: (own: number[]) => number[];
      /** Each ring turned about the axis by this, radians, from its arc length: a ring's vertex j
       *  then sits at 2 pi j / segments + turn(s). An inner ring takes its outer twin's turn, the
       *  rings with no twin the turn of the end they are at. Between two rings whose turn rises,
       *  each quad is split along the diagonal that leans with it, so a pattern sheared along the
       *  turn keeps its edges on the mesh's. Default: no turn. */
      turn?: (s: number) => number;
      /** Largest gap a chord may leave against the outline at a bend, mm. Default 0.01 (the
       *  coarse body uses 0.04). */
      tol?: number;
    };

export interface BodyRing extends ProfilePoint {
  /** Which surface the ring is on. */
  part: 'outer' | 'bore' | 'ceiling' | 'inner';
  /** Arc length along the outer outline from the foot edge (outer rings and their twins). */
  s: number;
  /** For an inner ring: the outer ring it is the offset of, or -1. For an outer ring: its inner
   *  twin, or -1. A relief moves both by the same amount along their own normals' line. */
  twin: number;
}

/** The turned mesh, ready for `bodySolid`, with the (s, theta) grid it was made from. */
export interface BodyMesh extends MeshData {
  numProp: 3;
  /** Points round each ring; ring k's vertex j is `1 + k * segments + j`, at theta = 2 pi j / segments. */
  segments: number;
  /** The profile rings in order round the wall: outer (foot edge up), bore top, bore bottom,
   *  ceiling, inner (down), inner floor edge. Vertex 0 is the foot's centre, the last vertex the
   *  inner floor's centre. */
  rings: BodyRing[];
  /** Ring index range of the outer surface, [first, last]. */
  outerRings: [number, number];
  /** Each ring's turn about the axis, radians (`BodyResolution.turn`): vertex j of ring k is at
   *  theta = 2 pi j / segments + turns[k]. Absent: no ring is turned. */
  turns?: Float64Array;
  /** An open mouth: no poles, so ring k's vertex j is `k * segments + j`, and the rim's inner
   *  edge joins the foot's edge across the plate. */
  open?: true;
}

/**
 * Arc lengths along the outline to put rings at: every `ds`, closer where the outline bends, so
 * no chord, outside or in, strays more than `tol` from the curve. Inside a rounded valley the
 * inner surface is the larger arc (radius + wall), so the step there is shorter still.
 */
function sampleAt(src: ProfilePoint[], S: number[], ds: number, tol: number, wall: number): number[] {
  const n = src.length;
  const total = S[n - 1]!;
  const phi = src.map((p) => Math.atan2(p.nr, -p.nz));
  const h = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    let d = phi[b]! - phi[a]!;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    const k = d / (S[b]! - S[a]! || 1);
    const rho = 1 / Math.max(Math.abs(k), 1e-9);
    // Turning towards the axis going up is a bulge; away from it, a valley.
    h[i] = Math.min(ds, k > 0 ? Math.sqrt(8 * tol * rho) : rho * Math.sqrt((8 * tol) / (rho + wall)));
  }
  const out = [0];
  let s = 0;
  let i = 0;
  for (;;) {
    while (i < n - 1 && S[i + 1]! <= s) i++;
    let step = ds;
    for (let k = i; k < n && S[k]! <= s + step; k++) step = Math.min(step, h[k]!);
    step = Math.max(step, 0.02);
    if (s + step >= total - 1e-9) break;
    s += step;
    out.push(s);
  }
  if (out.length > 1 && total - out[out.length - 1]! < 0.3 * ds) out.pop();
  out.push(total);
  return out;
}

/** Sample the outline by arc length and turn it into one closed mesh. */
export function bodyMesh(outline: BodyOutline, resolution: BodyResolution = 'full'): BodyMesh {
  // A finial's bore still runs to its top (`BodyFinial`): its body is the relief's outside less
  // the cavity, with the bore filled by the caller.
  if (outline.finial) throw new Error('turned body: bodyMesh does not turn a finial');
  const src = outline.outer;
  const S = [0];
  for (let i = 1; i < src.length; i++) S.push(S[i - 1]! + Math.hypot(src[i]!.r - src[i - 1]!.r, src[i]!.z - src[i - 1]!.z));
  const total = S[S.length - 1]!;
  let segments: number;
  let ds: number;
  // Largest gap a chord may leave against the true outline, outside or in, mm.
  let tol: number;
  if (typeof resolution === 'object') {
    segments = resolution.segments;
    ds = resolution.ds;
    tol = resolution.tol ?? 0.01;
  } else if (resolution === 'coarse') {
    segments = 48;
    ds = Math.max(1.2, total / 80);
    tol = 0.04;
  } else {
    segments = 144;
    ds = 0.5;
    tol = 0.01;
  }
  // Outer and inner rings share the budget; the full mesh widens its steps until it fits.
  const rowsMax = Math.floor((BODY.triangleBudget - 2 * segments) / (2 * segments)) - 6;
  let at = sampleAt(src, S, ds, tol, outline.wall);
  while (typeof resolution === 'string' && 2 * at.length > rowsMax) {
    ds *= 1.08;
    tol *= 1.08;
    at = sampleAt(src, S, ds, tol, outline.wall);
  }
  if (typeof resolution === 'object' && resolution.stations) {
    at = resolution.stations(at);
    if (at.length < 2 || at[0] !== 0 || Math.abs(at[at.length - 1]! - total) > 1e-9 || at.some((s, i) => i > 0 && !(s > at[i - 1]!)))
      throw new Error('turned body: stations must rise from 0 to the outline length');
    at[at.length - 1] = total;
  }
  const N = at.length;
  const outer: ProfilePoint[] = [];
  const sOf: number[] = [];
  let j = 0;
  for (const s of at) {
    while (j < src.length - 2 && S[j + 1]! < s) j++;
    const a = src[j]!;
    const b = src[j + 1]!;
    const t = Math.min(1, Math.max(0, (s - S[j]!) / (S[j + 1]! - S[j]! || 1)));
    const nr = a.nr + (b.nr - a.nr) * t;
    const nz = a.nz + (b.nz - a.nz) * t;
    const l = Math.hypot(nr, nz) || 1;
    outer.push({ r: a.r + (b.r - a.r) * t, z: a.z + (b.z - a.z) * t, nr: nr / l, nz: nz / l });
    sOf.push(s);
  }
  outer[0] = { ...src[0]! };
  outer[N - 1] = { ...src[src.length - 1]! };
  const inner = innerPath(outer, { wall: outline.wall, alpha: outline.alpha, boreR: outline.boreR, boreBottom: outline.boreBottom, top: outline.height, base: outline.base });
  // An open mouth has no poles: the rim's inner edge joins the foot's edge across the plate.
  const open = inner.pole === null;
  const o0 = open ? 0 : 1;

  const rings: BodyRing[] = outer.map((p, k) => ({ ...p, part: 'outer', s: sOf[k]!, twin: -1 }));
  const n = inner.points.length;
  for (let i = n - 1; i >= 0; i--) {
    const p = inner.points[i]!;
    const t = inner.twin[i]!;
    const part = i === n - 1 ? 'bore' : i === n - 2 ? 'ceiling' : i === n - 3 ? 'ceiling' : 'inner';
    if (t >= 0) rings[t]!.twin = rings.length;
    rings.push({ ...p, part: t >= 0 ? 'inner' : part, s: t >= 0 ? sOf[t]! : NaN, twin: t });
  }

  const nr = rings.length;
  const turnOf = typeof resolution === 'object' ? resolution.turn : undefined;
  let turns: Float64Array | undefined;
  if (turnOf) {
    // Outer rings and their twins by arc length; the inner rings with no twin by the end they
    // are at: the ceiling and the bore at the top, the floor's edge at the foot.
    turns = new Float64Array(nr);
    let firstTwin = -1;
    for (let k = 0; k < nr; k++) {
      const g = rings[k]!;
      if (k < N || g.twin >= 0) {
        turns[k] = turnOf(g.s);
        if (k >= N && firstTwin < 0) firstTwin = k;
      } else turns[k] = turnOf(firstTwin < 0 ? total : 0);
    }
  }
  const vp = new Float32Array((nr * segments + 2 * o0) * 3);
  const cos: number[] = [];
  const sin: number[] = [];
  for (let q = 0; q < segments; q++) {
    cos.push(Math.cos((2 * Math.PI * q) / segments));
    sin.push(Math.sin((2 * Math.PI * q) / segments));
  }
  rings.forEach((g, k) => {
    const tc = turns ? Math.cos(turns[k]!) : 1;
    const ts = turns ? Math.sin(turns[k]!) : 0;
    for (let q = 0; q < segments; q++) {
      const v = (o0 + k * segments + q) * 3;
      const c = cos[q]! * tc - sin[q]! * ts;
      const s = sin[q]! * tc + cos[q]! * ts;
      vp[v] = g.r * c;
      vp[v + 1] = g.r * s;
      vp[v + 2] = g.z;
    }
  });
  const last = 1 + nr * segments;
  if (!open) vp[last * 3 + 2] = inner.pole!;
  const tri = new Uint32Array((2 * (nr - 1) * segments + 2 * segments) * 3);
  let t = 0;
  const put = (a: number, b: number, c: number) => {
    tri[t++] = a;
    tri[t++] = b;
    tri[t++] = c;
  };
  const V = (k: number, q: number) => o0 + k * segments + (q % segments);
  if (!open) for (let q = 0; q < segments; q++) put(0, V(0, q + 1), V(0, q));
  for (let k = 0; k < nr - (open ? 0 : 1); k++) {
    // Turning up: ring k + 1's vertex q sits past ring k's, so the short diagonal of each quad
    // is (k, q + 1)-(k + 1, q). An open mouth's last band runs from the rim back to the foot.
    const k1 = (k + 1) % nr;
    const lean = turns ? turns[k1]! - turns[k]! > 1e-12 : false;
    for (let q = 0; q < segments; q++) {
      if (lean) {
        put(V(k, q), V(k, q + 1), V(k1, q));
        put(V(k, q + 1), V(k1, q + 1), V(k1, q));
      } else {
        put(V(k, q), V(k, q + 1), V(k1, q + 1));
        put(V(k, q), V(k1, q + 1), V(k1, q));
      }
    }
  }
  if (!open) for (let q = 0; q < segments; q++) put(V(nr - 1, q), V(nr - 1, q + 1), last);
  if (meshVolume(vp, tri) < 0)
    for (let i = 0; i < tri.length; i += 3) {
      const x = tri[i + 1]!;
      tri[i + 1] = tri[i + 2]!;
      tri[i + 2] = x;
    }
  return { numProp: 3, vertProperties: vp, triVerts: tri, segments, rings, outerRings: [0, N - 1], ...(turns ? { turns } : {}), ...(open ? { open: true as const } : {}) };
}

function meshVolume(vp: Float32Array, tri: Uint32Array): number {
  let v = 0;
  for (let i = 0; i < tri.length; i += 3) {
    const a = tri[i]! * 3;
    const b = tri[i + 1]! * 3;
    const c = tri[i + 2]! * 3;
    const ax = vp[a]!, ay = vp[a + 1]!, az = vp[a + 2]!;
    const bx = vp[b]!, by = vp[b + 1]!, bz = vp[b + 2]!;
    const cx = vp[c]!, cy = vp[c + 1]!, cz = vp[c + 2]!;
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

/** The body as a manifold solid. The caller owns it. Throws `wasm.ManifoldError` if the mesh
 *  does not close, with nothing left in the heap. */
export function bodySolid(wasm: any, mesh: BodyMesh): any {
  return solidFromMesh(wasm, mesh);
}

export interface LayerSteps {
  /** Largest step outward from one 0.2 mm layer to the next, mm. */
  out: number;
  /** Largest step inward, mm. */
  in: number;
}

export interface BodyReport {
  style: BodyStyle;
  height: number;
  /** Widest, across, mm. */
  width: number;
  footDiameter: number;
  /** Height / foot across. */
  aspect: number;
  wall: number;
  /** Measured on the mesh, every column, the two discs excepted. */
  steps: { outer: LayerSteps; inner: LayerSteps };
  /** Shallowest surface found, degrees from horizontal, the two discs excepted. */
  minSlope: number;
  /** cm3 and grams of PLA. */
  volume: number;
  grams: number;
  triangles: number;
  diagnostics: BodyDiagnostics;
}

/** Steps between layers along one column of rings (going up), as (rho, z). */
function columnSteps(rho: number[], z: number[], from: number, out: LayerSteps): void {
  let i = 0;
  let prev = NaN;
  for (let zl = from + BODY.layer / 2; zl < z[z.length - 1]!; zl += BODY.layer) {
    while (i < z.length - 2 && z[i + 1]! < zl) i++;
    const t = (zl - z[i]!) / (z[i + 1]! - z[i]!);
    const r = rho[i]! + (rho[i + 1]! - rho[i]!) * t;
    if (Number.isFinite(prev)) {
      out.out = Math.max(out.out, r - prev);
      out.in = Math.max(out.in, prev - r);
    }
    prev = r;
  }
}

/** What the body is: size, foot, aspect, wall, the slope rule measured, weight and size of mesh. */
export function bodyReport(outline: BodyOutline, mesh: BodyMesh): BodyReport {
  const { segments, rings, vertProperties: vp } = mesh;
  const [o0, o1] = mesh.outerRings;
  const steps = { outer: { out: 0, in: 0 }, inner: { out: 0, in: 0 } };
  let minSlope = 90;
  const warnings = [...outline.diagnostics.warnings];
  let folds = false;
  for (let q = 0; q < segments; q++) {
    const col = (ks: number[]) => {
      const rho: number[] = [];
      const z: number[] = [];
      for (const k of ks) {
        const v = ((mesh.open ? 0 : 1) + k * segments + q) * 3;
        rho.push(Math.hypot(vp[v]!, vp[v + 1]!));
        z.push(vp[v + 2]!);
      }
      for (let i = 1; i < z.length; i++) {
        const dz = z[i]! - z[i - 1]!;
        if (dz <= 0) folds = true;
        minSlope = Math.min(minSlope, (Math.atan2(Math.abs(dz), Math.abs(rho[i]! - rho[i - 1]!)) * 180) / Math.PI);
      }
      return { rho, z };
    };
    const outs: number[] = [];
    for (let k = o0; k <= o1; k++) outs.push(k);
    const ins: number[] = [];
    for (let k = rings.length - 1; k > o1; k--) ins.push(k);
    const a = col(outs);
    columnSteps(a.rho, a.z, 0, steps.outer);
    const b = col(ins);
    columnSteps(b.rho, b.z, outline.base === 'foot' ? BODY.footThickness : b.z[0]!, steps.inner);
  }
  if (folds) warnings.push('The profile folds back on itself');
  const volume = meshVolume(vp, mesh.triVerts) / 1000;
  return {
    style: outline.style,
    height: outline.height,
    width: 2 * outline.maxR,
    footDiameter: 2 * outline.footR,
    aspect: outline.height / (2 * outline.footR),
    wall: outline.wall,
    steps,
    minSlope,
    volume,
    grams: volume * BODY.density,
    triangles: mesh.triVerts.length / 3,
    diagnostics: { ...outline.diagnostics, warnings },
  };
}
