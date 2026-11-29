/*
  A relief cut into the outside of a turned body: twisted ribs, flat-topped ridges, square teeth
  and slots, pinstripes, beads, pleats, candy spirals, flutes, melon lobes, zigzag steps and
  chevrons, knit stitches, quilted channels, diamond pyramids, honeycomb pockets, gem facets, or a
  rib the customer draws. The body still prints upright on its foot with no supports.

  Solid relief over a smooth cavity. The outside is the outline with the pattern cut into it: the
  outline is the crest, so the size is still the size, and the words stand on the crests. The
  inside is a turned surface with no pattern at all, the outline moved in by the wall plus the
  deepest cut (`reliefCavity`). Nothing inside has to follow the pattern, so it can be as deep and
  as sharp as the nozzle can draw it: no inner ceiling faces down, nothing folds, a groove can be
  narrower than the wall. Under the crests the wall is thicker, which the slicer fills with walls
  and sparse infill.

  Crisp edges need the mesh to follow them, so each pattern lays its own mesh out:

  - ribs (every pattern with a cross-section, and the drawn rib): the rib's cross-section is a
    profile across one repeat, sampled where it bends (a corner is exactly a column, a round part
    is as many columns as it takes to hold 0.025 mm). Every ring is turned by the twist at its
    height, so the columns run along the ribs pole to pole: loxodromes, crossing every meridian at
    one angle, so a rib leans the same everywhere and spirals into the neck. Zigzag and chevron
    turn one way and then the other, with a ring at every kink.
  - knit: columns of V stitches, rows as tall as the stitches are wide, so they shrink into both
    ends; a ring at every row's edge and a column down every stitch's crease. Where a ring crosses
    a leaf's outline the nearest point moves onto it, round the ring or along the outline, and the
    quads are split along those lines, so the outlines are curves and not steps.
  - lattice (quilted, honeycomb, facets): a staggered lattice of loxodromes, ring j
    turned half a column more than ring j - 1, so the mesh's columns are one family of helices and
    its other diagonals the opposite family. A gem facet is a flat plane of whole lattice
    triangles; a quilted channel's walls and a honeycomb's ridges run along lattice lines.
  - diamonds: straight columns, and a ring at every step of a row as wide as a column step, so a
    pyramid's ridges are mesh lines and its grooves the quads' diagonals.

  The outline is read for where it bends sharply (a tree's tier edge and the crease above it, a
  snowman's waist, a spindle's ridge): the pattern goes out into every such bend and comes back
  after it, so it runs stretch by stretch, tier by tier, and every edge between stretches stays
  clean. A ledge, a stretch facing down flatter than `RELIEF.ledgeAngle` up to a ridge (a tier's
  underside, a bell's lip), stays smooth. The cut goes along the outline's normal averaged over a
  window as wide as the depth needs, and is never deeper than that direction turns slowly enough
  for, so a groove's floor can never fold over itself round a ridge. All of it is read from the
  outline alone, never from a style's name, so a drawn outline gets the same.

  The print rule is held on the outer faces themselves: no face faces down flatter than
  `RELIEF.slopeMin` (30 degrees) from horizontal. The body under it keeps its own 40. A rib's
  flanks face sideways, so ribs keep their whole depth everywhere. Knit fills its undercuts with a
  chamfer, column by column; any face still past the rule gives up depth at its deepest corner
  until none is. Faces that face up are free: there is no inside under them.

  The pattern runs from the foot's edge to where the neck starts, coming in over `footRamp` and
  going out over `neckRamp`. A lattice shrinks with the body into both ends, its cells keeping
  their shape. Ribs and knit end on a clean line where the body has narrowed to `endShare` of its
  width (`narrowEnds`): further in their repeat crowds into the pole and their faces fold.

  Smooth patches under words and symbols are carved last, into the pattern as held
  (`carvePatches`), and the faces round them split along their edges, so an edge is a curve.

  Plain numbers, no WASM: `reliefMesh` hands back the outside as one closed mesh, and
  `reliefCavity` the air inside it (with the bore) as another; the body is the one minus the other.
*/
import { BODY, cavityBase, type BodyOutline } from './body';

export const RELIEF_PATTERNS = [
  'smooth',
  'twist', 'ridges', 'castle', 'slots', 'pinstripe', 'beads', 'pleats', 'candy', 'flutes', 'lobes', 'zigzag', 'chevron',
  'knit', 'quilted', 'diamonds', 'honeycomb', 'facets',
  // Not a relief: an open cage of crossing blades cut through the wall (`cage.ts`). Its outside
  // is the outline; its depth is the blades' width, its count the blades each way.
  'cage',
  'custom',
] as const;
export type ReliefPattern = (typeof RELIEF_PATTERNS)[number];

/** The gallery in tile order, each with the name a customer would give it: Smooth first, the drawn
 *  rib last. */
export const RELIEF_GALLERY: { value: ReliefPattern; label: string }[] = [
  { value: 'smooth', label: 'Smooth' },
  { value: 'ridges', label: 'Ridges' },
  { value: 'twist', label: 'Twist' },
  { value: 'candy', label: 'Candy' },
  { value: 'castle', label: 'Castle' },
  { value: 'slots', label: 'Slots' },
  { value: 'pinstripe', label: 'Pinstripe' },
  { value: 'beads', label: 'Beads' },
  { value: 'pleats', label: 'Pleats' },
  { value: 'flutes', label: 'Flutes' },
  { value: 'lobes', label: 'Melon' },
  { value: 'zigzag', label: 'Zigzag' },
  { value: 'chevron', label: 'Chevron' },
  { value: 'knit', label: 'Knit' },
  { value: 'quilted', label: 'Quilted' },
  { value: 'diamonds', label: 'Diamonds' },
  { value: 'honeycomb', label: 'Honeycomb' },
  { value: 'facets', label: 'Facets' },
  { value: 'cage', label: 'Lattice' },
  { value: 'custom', label: 'Custom' },
];

/** A stretch kept smooth (under a word), in the mesh's own coordinates: theta in radians from +x
 *  counter-clockwise (theta0 < theta1, may run past +-pi, read modulo 2 pi), s = arc length in mm
 *  along outline.outer from the foot edge. */
export interface ReliefMask {
  theta0: number;
  theta1: number;
  s0: number;
  s1: number;
  /** A smooth patch of its own shape in place of the box (the box is then only where to look):
   *  the relief is the outline itself inside it, comes back in from its edge over
   *  `RELIEF.patchBlend` (more for a deep pattern), and below it no faster than the print rule
   *  lets a face lean out. `wrapPatches` makes them round words and symbols. */
  patch?: ReliefPatch;
}

/**
 * A patch's shape as a distance field, in its own frame: the point (x, y) mm of the frame lies at
 * theta = `theta` + x / `rho`, s = `s` + y (as a wrapped line's letters do). `d` holds, at
 * (x0 + i step, y0 + j step), row by row in y, how far the point lies outside the patch's edge,
 * mm (negative inside). Off the grid is far outside.
 */
export interface ReliefPatch {
  theta: number;
  rho: number;
  s: number;
  x0: number;
  y0: number;
  step: number;
  nx: number;
  ny: number;
  d: Float32Array;
}

/**
 * A rib's cross-section, for the custom pattern: points across one repeat, `u` 0 to 1 from one
 * side to the other, `depth` 0 (the crest, the body's own surface) to 1 (the deepest cut). The
 * first and the last point are the same depth: the next rib starts where this one ends. Sharp
 * corners between points; `round` draws a smooth curve through them instead.
 */
export interface RibProfile {
  points: [u: number, depth: number][];
  round?: boolean;
}

export interface ReliefOptions {
  pattern: ReliefPattern;
  /** mm, how deep the cut is at the widest point. Default `RELIEF_DEFAULTS[pattern].depth`.
   *  Facets ignore it: a facet is as deep as its plane is. */
  depth?: number;
  /** Repeats round the body. Default `RELIEF_DEFAULTS[pattern].count`. */
  count?: number;
  /** Degrees the ribs turn over the patterned height (flutes, twist, lobes, custom). */
  twist?: number;
  /** The custom pattern's rib. Default `RELIEF_PROFILES.custom`. */
  profile?: RibProfile;
  /** Kept smooth, for words. None by default: the words stand on the crests. */
  mask?: ReliefMask[];
  /** Default true. False ONLY for a test print: the print rule is not held and `plan.warnings`
   *  says it may not print. */
  fade?: boolean;
}

/** The limits a relief is held to, mm unless named. */
export const RELIEF = {
  depthMin: 0.4,
  depthMax: 5,
  /** And never deeper than this share of the widest radius. */
  depthOfRadius: 0.15,
  countMin: 5,
  countMax: 48,
  /** Degrees over the patterned height, either way. */
  twistMax: 240,
  /** A twisted rib or a zigzag leg leans at most this far from the meridian, as tan: 1 is 45
   *  degrees, so its sideways face is never flatter than 45 and each layer steps aside no more
   *  than a layer's height. */
  leanMax: 1,
  /** Zigzag legs lean this far, as tan (about 35 degrees). */
  zigzagLean: 0.7,
  /** A repeat narrower than this is gone (four lines), back in full this much wider. */
  pitchMin: 1.6,
  pitchBlend: 1.2,
  /** A rib keeps its whole depth while its repeat is at least this share of the widest one; below,
   *  its depth shrinks with it. */
  pitchFull: 0.6,
  /** Ribs and knit end on a clean line where the body has narrowed to this share of its widest
   *  (the widest of the stretch between sharp bends they run on), going out over the ramp before
   *  it: below that their repeat crowds into the pole and their faces fold. */
  endShare: 0.5,
  /** The print rule: no outer face faces down flatter than this, degrees from horizontal. The
   *  body itself stays at its own `alpha` (40). */
  slopeMin: 30,
  /** The pattern comes in over this much arc above the foot's edge and goes out over this much
   *  below the neck, mm. */
  footRamp: 2.5,
  neckRamp: 2.5,
  /** A bend of the outline tighter than this round (mm) that turns at least `bendTurn` degrees is
   *  an edge between two stretches: the pattern goes out into it and comes back in after it, over
   *  `bendRamp` times the depth (at least `footRamp`). */
  bendRadius: 8,
  bendTurn: 25,
  bendRamp: 1,
  /** A stretch that faces down flatter than this (degrees from horizontal) up to a ridge is a ledge
   *  (a tier's underside) and stays smooth. */
  ledgeAngle: 55,
  /** The cut follows the outline's normal averaged over this times the depth either side, and is
   *  never deeper than `cutTurn` over how fast that direction turns (eased at `capSlope`), so its
   *  floor never folds round a ridge. */
  cutWindow: 0.45,
  cutTurn: 0.7,
  capSlope: 0.5,
  /** A masked word's plate: the mask grown by this, and the pattern back in full this much
   *  further out (up and down, at least as far as it is deep). */
  maskGrow: 0.6,
  maskBlend: 1.2,
  /** A patch's edge: the pattern back in full this far out round it and above it, mm, or this
   *  share of the depth when that is more. Below it the print rule sets the ramp. */
  patchBlend: 1.2,
  patchBlendOfDepth: 0.6,
  /** Above this share of the patterned area under words, a note says so. */
  maskedNote: 0.4,
  /** Ring spacing on the outline, full / coarse, and the most a chord may stray from it. */
  ds: [0.45, 1.2],
  tol: [0.01, 0.04],
  /** How closely the columns follow a rib's profile, full / coarse, mm. */
  profileTol: [0.025, 0.07],
  /** Triangle budgets for the outside, full / coarse. Full leaves room under 450k for what the
   *  app cuts into the body. */
  trianglesFull: 340_000,
  trianglesCoarse: 90_000,
} as const;

/** What the first screen shows for each pattern: they print and look right at 70 mm, as deep as
 *  the print rules let them be there. */
export const RELIEF_DEFAULTS: Record<ReliefPattern, { depth: number; count: number; twist: number }> = {
  smooth: { depth: 0, count: 0, twist: 0 },
  twist: { depth: 4.5, count: 11, twist: 170 },
  ridges: { depth: 5, count: 26, twist: 60 },
  castle: { depth: 4, count: 18, twist: 120 },
  slots: { depth: 4, count: 16, twist: -45 },
  pinstripe: { depth: 2.5, count: 12, twist: 90 },
  beads: { depth: 4, count: 18, twist: 0 },
  pleats: { depth: 4, count: 24, twist: 0 },
  candy: { depth: 4, count: 7, twist: 200 },
  flutes: { depth: 2.4, count: 26, twist: 0 },
  lobes: { depth: 5, count: 8, twist: 0 },
  zigzag: { depth: 3.2, count: 16, twist: 0 },
  chevron: { depth: 3, count: 20, twist: 0 },
  knit: { depth: 2.5, count: 22, twist: 0 },
  quilted: { depth: 2.1, count: 16, twist: 0 },
  // Deep pyramids, twelve round: bold enough to read from across a room.
  diamonds: { depth: 4.5, count: 12, twist: 0 },
  honeycomb: { depth: 3, count: 10, twist: 0 },
  facets: { depth: 1, count: 12, twist: 0 },
  // The cage: blades 2.4 mm wide, eight each way, nearly as much twist as a ball allows (86° at
  // 50 mm, 89° at 70).
  cage: { depth: 2.4, count: 8, twist: 80 },
  custom: { depth: 4, count: 16, twist: 60 },
};

const TWIST: [number, number] = [-RELIEF.twistMax, RELIEF.twistMax];

/** Which controls each pattern has, and their ranges: a control a pattern does not list does not
 *  apply to it (hide it). */
export const RELIEF_CONTROLS: Record<ReliefPattern, { depth?: [number, number]; count?: [number, number]; twist?: [number, number] }> = {
  smooth: {},
  twist: { depth: [1, 5], count: [8, 28], twist: TWIST },
  ridges: { depth: [1, 5], count: [12, 40], twist: TWIST },
  castle: { depth: [1, 5], count: [10, 32], twist: TWIST },
  slots: { depth: [1, 5], count: [8, 28], twist: TWIST },
  pinstripe: { depth: [1, 3.5], count: [6, 20], twist: TWIST },
  beads: { depth: [1, 5], count: [10, 30], twist: TWIST },
  pleats: { depth: [1, 5], count: [12, 40], twist: TWIST },
  candy: { depth: [1, 5], count: [5, 12], twist: TWIST },
  flutes: { depth: [0.6, 3], count: [16, 40], twist: [-120, 120] },
  lobes: { depth: [0.8, 5], count: [5, 16], twist: [-120, 120] },
  zigzag: { depth: [1, 4], count: [8, 28] },
  chevron: { depth: [1, 4], count: [10, 32] },
  knit: { depth: [0.8, 3.2], count: [14, 32] },
  quilted: { depth: [0.8, 3], count: [8, 24] },
  diamonds: { depth: [1, 5], count: [8, 24] },
  honeycomb: { depth: [1, 4], count: [6, 16] },
  facets: { count: [8, 20] },
  // Blade width (mm, four lines at the least), blades each way, degrees each blade turns.
  cage: { depth: [1.6, 4], count: [2, 12], twist: [30, 360] },
  custom: { depth: [0.6, 5], count: [6, 40], twist: TWIST },
};

/** For the app's sliders: every pattern's range together (`RELIEF_CONTROLS` has each one's). */
export const RELIEF_RANGE: { depth: [number, number]; count: [number, number]; twist: [number, number] } = {
  depth: [RELIEF.depthMin, RELIEF.depthMax],
  count: [Math.min(RELIEF.countMin, RELIEF_CONTROLS.cage.count![0]), RELIEF.countMax],
  twist: [-RELIEF.twistMax, Math.max(RELIEF.twistMax, RELIEF_CONTROLS.cage.twist![1])],
};

/** The ribs' cross-sections, as the custom pattern takes them: what each built-in drawn rib is,
 *  and the custom pattern's first rib. */
export const RELIEF_PROFILES: Record<'custom' | 'ridges' | 'castle' | 'slots' | 'pinstripe' | 'pleats' | 'candy' | 'chevron', RibProfile> = {
  // A round bead between two V grooves.
  custom: { points: [[0, 1], [0.12, 0.35], [0.3, 0.06], [0.5, 0], [0.7, 0.06], [0.88, 0.35], [1, 1]], round: true },
  // A flat-topped rib with round shoulders over a wide flat floor (drawn in the app, kept).
  ridges: { points: [[0, 1], [0.26, 1], [0.41, 0], [0.5, 0], [0.6, 0], [0.74, 1], [1, 1]], round: true },
  // Square teeth, half crest and half groove.
  castle: { points: [[0, 0], [0.45, 0], [0.5, 1], [0.95, 1], [1, 0]] },
  // A wide crest with one narrow square slot.
  slots: { points: [[0, 0], [0.66, 0], [0.7, 1], [0.96, 1], [1, 0]] },
  // A wide crest with two narrow grooves close together.
  pinstripe: { points: [[0, 0], [0.5, 0], [0.53, 1], [0.61, 1], [0.64, 0], [0.7, 0], [0.73, 1], [0.81, 1], [0.84, 0], [1, 0]] },
  // Folds: sharp crests and sharp valleys.
  pleats: { points: [[0, 0], [0.5, 1], [1, 0]] },
  // Wide flat bands with narrow square grooves between, for a strong spiral.
  candy: { points: [[0, 0], [0.62, 0], [0.67, 1], [0.95, 1], [1, 0]] },
  // V grooves between flat crests.
  chevron: { points: [[0, 0], [0.3, 0], [0.5, 1], [0.7, 0], [1, 0]] },
};

export interface ReliefPlan {
  pattern: ReliefPattern;
  /** After the limits: depth at the widest point, mm (a facet's, as cut); repeats; degrees. */
  depth: number;
  count: number;
  twist: number;
  /** Short customer sentences, one for each thing the engine changed. */
  notes: string[];
  /** Will-not-print warnings (fade off, a custom rib that cannot be drawn). */
  warnings: string[];
  /** Share of the patterned area the masks keep smooth, 0..1. */
  maskedShare: number;
  /** The arc length range along outline.outer the pattern covers, mm. */
  span: [number, number];
  /** How far the relief reaches from the body's outline, mm: `out` beyond it (0: everything is
   *  cut in), `in` below it (the deepest cut). See `reliefReach`. */
  reach: { out: number; in: number };
  /** The air inside: the outline moved in by `inset` (the wall plus the deepest cut), its ceiling
   *  cone meeting the bore at `boreBottom`, and the thread to start at `threadFrom` (low enough
   *  to run out into the cavity) for `threadBore(wasm, { from: threadFrom, to: outline.height })`. */
  cavity: { inset: number; boreBottom: number; threadFrom: number };
}

/** What a built relief came to: for tests, the status line and the estimate. */
export interface ReliefReport {
  triangles: number;
  /** mm2 of outer face facing down flatter than the body's own 40 degrees (and so between 30 and
   *  40), and flatter than 30 (0 unless the print rule was off). */
  down40: number;
  down30: number;
  /** The deepest cut made, mm. */
  deepest: number;
  ms: number;
}

/** The outside of a body with its relief, as one closed mesh, ready for `solidFromMesh`. */
export interface ReliefShell {
  numProp: 3;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
  /** Rings of the grid and points round each; ring k's point q is vertex 1 + k * columns + q. */
  rings: number;
  columns: number;
  /** Each ring's arc length along outline.outer, mm. */
  s: Float64Array;
}

const TAU = 2 * Math.PI;
const rad = (d: number) => (d * Math.PI) / 180;
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * Words on a relief: how far the relief reaches out of and into the body's outline, mm. Give the
 * letters a key of `in + 0.4` and a raise of `out` plus their own, and they stand above the
 * crests with their backs filling the grooves; the key stays inside the wall.
 */
export function reliefReach(plan: ReliefPlan): { out: number; in: number } {
  return { out: plan.reach.out, in: plan.reach.in };
}

/**
 * How the outline is split for a pattern: the arc length range the pattern covers, the sharp bends
 * it goes out into and comes back after (radians turned: positive a ridge, negative a crease), and
 * the ledges that stay smooth, all in mm of arc along `outline.outer` from the foot's edge. Read
 * from the outline alone. For tests, and for anything that wants to sit between the tiers.
 */
export function reliefStretches(outline: BodyOutline): { span: [number, number]; bends: { s: number; turn: number }[]; ledges: [number, number][] } {
  const L = layout(outline);
  return { span: [L.foot0, L.neck0], bends: L.bends.map((b) => ({ s: b.s, turn: b.turn })), ledges: L.ledges.map(([a, b]) => [a, b] as [number, number]) };
}

type Family = 'ribs' | 'knit' | 'lattice' | 'cage';
type RibPattern = 'twist' | 'ridges' | 'castle' | 'slots' | 'pinstripe' | 'beads' | 'pleats' | 'candy' | 'flutes' | 'lobes' | 'zigzag' | 'chevron' | 'custom';
type LatticePattern = 'quilted' | 'diamonds' | 'honeycomb' | 'facets';
const FAMILY: Record<Exclude<ReliefPattern, 'smooth'>, Family> = {
  twist: 'ribs',
  ridges: 'ribs',
  castle: 'ribs',
  slots: 'ribs',
  pinstripe: 'ribs',
  beads: 'ribs',
  pleats: 'ribs',
  candy: 'ribs',
  flutes: 'ribs',
  lobes: 'ribs',
  zigzag: 'ribs',
  chevron: 'ribs',
  custom: 'ribs',
  quilted: 'lattice',
  diamonds: 'lattice',
  honeycomb: 'lattice',
  facets: 'lattice',
  knit: 'knit',
  cage: 'cage',
};

/** The lattice patterns' layout: columns a repeat (full, coarse; even), the helices' lean (tan of
 *  their angle to the meridian), and whether a whole number of rows of cells fits between the
 *  outline's corners (so a facet's edge lands on each corner). */
const LATTICE: Record<Exclude<LatticePattern, 'diamonds'>, { per: readonly [number, number]; lean: number; rows: boolean }> = {
  quilted: { per: [20, 10], lean: 0.6, rows: false },
  honeycomb: { per: [24, 12], lean: 0.6, rows: false },
  facets: { per: [16, 8], lean: 0.75, rows: true },
};

/** Quilted: a channel's flat floor, in lattice steps at full resolution (each wall is one more). */
const CHANNEL_FLOOR = 2;
/** The deepest a tiled pattern's depth may be against its repeat at the widest point. */
const LATTICE_ASPECT: Record<Exclude<LatticePattern, 'facets'> | 'knit', number> = { quilted: 0.16, diamonds: 0.5, honeycomb: 0.18, knit: 0.26 };
/** Honeycomb: a ridge's flat top, in lattice steps at full resolution (each wall is one more). */
const RIDGE_TOP = 2;
/** The deepest a rib's depth may be against its repeat at the widest point; zigzag ribs turn one
 *  way then the other. */
const RIBS: Record<RibPattern, { aspect: number; zigzag?: boolean }> = {
  twist: { aspect: 0.42 },
  ridges: { aspect: 0.62 },
  castle: { aspect: 0.5 },
  slots: { aspect: 0.6 },
  pinstripe: { aspect: 0.3 },
  beads: { aspect: 0.42 },
  pleats: { aspect: 0.5 },
  candy: { aspect: 0.3 },
  flutes: { aspect: 0.32 },
  lobes: { aspect: 0.3 },
  zigzag: { aspect: 0.24, zigzag: true },
  chevron: { aspect: 0.35, zigzag: true },
  custom: { aspect: 0.6 },
};

/* ------------------------------------------------------------------ the ribs' profiles */

/** A profile across one repeat: depth 0..1 at u 0..1, and the u where it has a corner. */
interface Profile {
  at: (u: number) => number;
  corners: number[];
}

/** A reed: a round bead, sharp where two meet, with a floor `g` (share of the repeat) between. */
function reed(g: number, power = 1): Profile {
  return {
    at: (u) => {
      const x = Math.abs(2 * u - 1) / (1 - g);
      return x >= 1 ? 1 : 1 - Math.pow(Math.sqrt(1 - x * x), power);
    },
    corners: [0, g / 2, 1 - g / 2],
  };
}

/** A melon lobe: a shallow round dome, `dip` deep at its edges, then a V slit `slit` (share of
 *  the repeat each side) down to the floor. */
function lobe(dip: number, slit: number): Profile {
  return {
    at: (u) => {
      const v = Math.min(u, 1 - u);
      if (v < slit) return 1 - (1 - dip) * (v / slit);
      const x = (u - 0.5) / (0.5 - slit);
      return dip * x * x;
    },
    corners: [0, slit, 1 - slit],
  };
}

/** A shingle: the surface falls across the band from the crest to the floor, then steps straight
 *  back up to the next band's crest. */
function shingle(step: number): Profile {
  return {
    at: (u) => (u <= 1 - step ? Math.pow(u / (1 - step), 1.25) : (1 - u) / step),
    corners: [0, 1 - step],
  };
}

/** The customer's rib: straight between the points, or a smooth curve through them. */
function drawn(p: RibProfile): Profile {
  const pts = p.points.map(([u, d]) => [clamp(u, 0, 1), clamp(d, 0, 1)] as [number, number]).sort((a, b) => a[0] - b[0]);
  if (pts.length < 2) return { at: () => 0, corners: [0] };
  // The repeat closes: the ends meet at the first point's depth.
  if (pts[0]![0] > 0) pts.unshift([0, pts[pts.length - 1]![1]]);
  if (pts[pts.length - 1]![0] < 1) pts.push([1, pts[0]![1]]);
  pts[pts.length - 1]![1] = pts[0]![1];
  const n = pts.length;
  const lin = (u: number) => {
    let i = 0;
    while (i < n - 2 && pts[i + 1]![0] < u) i++;
    const [u0, d0] = pts[i]!;
    const [u1, d1] = pts[i + 1]!;
    return d0 + (d1 - d0) * clamp((u - u0) / (u1 - u0 || 1), 0, 1);
  };
  if (!p.round) return { at: lin, corners: pts.slice(0, -1).map((q) => q[0]) };
  // Periodic Catmull-Rom through the points (the last is the first again), clamped to 0..1.
  const ring = pts.slice(0, -1);
  const m = ring.length;
  const P = (i: number) => {
    const k = mod(i, m);
    const turns = Math.floor(i / m);
    return [ring[k]![0] + turns, ring[k]![1]] as [number, number];
  };
  return {
    at: (u) => {
      let i = 0;
      while (i < m - 1 && ring[i + 1]![0] <= u) i++;
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      const t = clamp((u - p1[0]) / (p2[0] - p1[0] || 1), 0, 1);
      const t2 = t * t, t3 = t2 * t;
      const d = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      return clamp(d, 0, 1);
    },
    corners: [0],
  };
}

/** Bead and reel: a big round bead `big` of the repeat wide, then a small one whose top is `low`
 *  down, sharp V's between. */
function beadReel(big: number, low: number): Profile {
  const dome = (x: number) => (Math.abs(x) >= 1 ? 1 : 1 - Math.pow(Math.sqrt(1 - x * x), 0.8));
  return {
    at: (u) => (u <= big ? dome((2 * u) / big - 1) : low + (1 - low) * dome((2 * (u - big)) / (1 - big) - 1)),
    corners: [0, big],
  };
}

function profileOf(pattern: RibPattern, o: ReliefOptions): Profile {
  switch (pattern) {
    case 'flutes':
      return reed(0.06);
    case 'twist':
      return reed(0.12, 0.7);
    case 'lobes':
      return lobe(0.04, 0.075);
    case 'zigzag':
      return shingle(0.035);
    case 'beads':
      return beadReel(0.64, 0.38);
    case 'custom':
      return drawn(o.profile ?? RELIEF_PROFILES.custom);
    default:
      return drawn(RELIEF_PROFILES[pattern]);
  }
}

/**
 * Where the columns go across one repeat: the profile's corners, and enough points between them
 * that no chord strays more than `tol` mm from the curve at the widest point (Douglas-Peucker on
 * the profile drawn `pitch` wide and `depth` deep). Fractions in [0, 1), rising, starting at 0.
 */
function columnsOf(p: Profile, pitch: number, depth: number, tol: number): { u: number[]; d: number[] } {
  const M = 720;
  const keep = new Uint8Array(M + 1);
  const U: number[] = [];
  const D: number[] = [];
  for (let i = 0; i <= M; i++) {
    U.push(i / M);
    D.push(p.at(i / M));
  }
  // Each corner snapped onto the dense sample, so it is kept exactly.
  keep[0] = keep[M] = 1;
  for (const c of p.corners) {
    const i = Math.round(clamp(c, 0, 1) * M);
    U[i] = clamp(c, 0, 1);
    D[i] = p.at(U[i]!);
    keep[i] = 1;
  }
  const x = (i: number) => U[i]! * pitch;
  const y = (i: number) => D[i]! * depth;
  const dp = (a: number, b: number) => {
    let worst = -1;
    let at = -1;
    const dx = x(b) - x(a), dy = y(b) - y(a);
    const l = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) {
      const e = Math.abs((x(i) - x(a)) * dy - (y(i) - y(a)) * dx) / l;
      if (e > worst) {
        worst = e;
        at = i;
      }
    }
    if (worst > tol) {
      keep[at] = 1;
      dp(a, at);
      dp(at, b);
    }
  };
  let a = 0;
  for (let i = 1; i <= M; i++)
    if (keep[i]) {
      dp(a, i);
      a = i;
    }
  const u: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < M; i++)
    if (keep[i]) {
      u.push(U[i]!);
      d.push(D[i]!);
    }
  return { u, d };
}

/* ------------------------------------------------------------------ the outline */

/** A tight bend of the outline: a tree's tier edge (convex) or the crease above it (concave), a
 *  snowman's waist, a spindle's ridge. */
interface Bend {
  /** Arc length of its middle (the turn's centroid), mm. */
  s: number;
  /** Radians the outline turns through it: positive convex (a ridge), negative concave (a crease). */
  turn: number;
  /** Where the bend begins, and the outline's normal angle just before it (`Layout.tau`). */
  from: number;
  tauIn: number;
  /** The outline's normal angle just after it. */
  tauOut: number;
}

/** Where on the outline the pattern goes, and the outline's arc length and bends. */
interface Layout {
  /** Arc length at each outline.outer point. */
  S: Float64Array;
  total: number;
  /** The pattern runs from foot0 (the foot's edge) to neck0 (where the neck starts). */
  foot0: number;
  neck0: number;
  span: number;
  /** Curvature at each outline point, 1/mm, signed (positive turning towards the axis: convex). */
  k: Float64Array;
  /** The outline's normal angle at each point, radians: 0 facing straight down, pi/2 out, pi up. */
  tau: Float64Array;
  /** The tight bends inside the span, going up. */
  bends: Bend[];
  /** Arc lengths of the bends: the pattern comes in and goes out at each, so it runs stretch by
   *  stretch (tier by tier) and every edge between stretches stays clean. */
  corners: number[];
  /** Ledges: stretches of outline that face down, flatter than `RELIEF.ledgeAngle`, from a bend
   *  (or the foot's edge) up to a ridge above them: a tier's underside, a bell's lip. They stay
   *  smooth. [s0, s1] pairs. */
  ledges: [number, number][];
  /** How far the pattern comes in from a bend, the foot's edge and the neck, mm (`rampOf`). */
  ramp: number;
  /** Set for a mesh: each outline point's cut direction and deepest cut (`cutDirections`). */
  cut?: { cr: Float64Array; cz: Float64Array; cap: Float64Array };
}

/** How far a pattern `depth` deep comes in from a bend, mm: long enough that the cut never folds
 *  round the bend and the ramp's ceiling stays steep. */
const rampOf = (depth: number) => Math.max(RELIEF.footRamp, RELIEF.bendRamp * depth);

function layout(outline: BodyOutline, depth = 0): Layout {
  const P = outline.outer;
  const n = P.length;
  const S = new Float64Array(n);
  for (let i = 1; i < n; i++) S[i] = S[i - 1]! + Math.hypot(P[i]!.r - P[i - 1]!.r, P[i]!.z - P[i - 1]!.z);
  const total = S[n - 1]!;
  let sNeck = total;
  for (let i = 1; i < n; i++)
    if (P[i]!.z >= outline.neckStart) {
      const t = (outline.neckStart - P[i - 1]!.z) / (P[i]!.z - P[i - 1]!.z || 1);
      sNeck = S[i - 1]! + t * (S[i]! - S[i - 1]!);
      break;
    }
  const tau = new Float64Array(n);
  for (let i = 0; i < n; i++) tau[i] = Math.atan2(P[i]!.nr, -P[i]!.nz);
  const k = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2);
    const b = Math.min(n - 1, i + 2);
    k[i] = (tau[b]! - tau[a]!) / (S[b]! - S[a]! || 1);
  }
  const foot0 = 0;
  const neck0 = sNeck;
  // Bends: every run of the outline tighter than `bendRadius`, one way, that turns at least
  // `bendTurn` in all, at the centroid of its turning. Read from the outline alone, so a drawn
  // outline gets the same treatment as a style.
  const bends: Bend[] = [];
  const tight = 1 / RELIEF.bendRadius;
  for (let i = 1; i < n - 1; ) {
    const sign = Math.sign(k[i]!);
    if (Math.abs(k[i]!) < tight) {
      i++;
      continue;
    }
    let turn = 0;
    let moment = 0;
    let j = i;
    for (; j < n - 1 && Math.abs(k[j]!) >= tight && Math.sign(k[j]!) === sign; j++) {
      const ds = 0.5 * (S[Math.min(n - 1, j + 1)]! - S[Math.max(0, j - 1)]!);
      turn += k[j]! * ds;
      moment += k[j]! * ds * S[j]!;
    }
    const s = moment / (turn || 1);
    if (Math.abs(turn) >= rad(RELIEF.bendTurn) && s > foot0 + 1 && s < neck0 - 1) bends.push({ s, turn, from: S[i]!, tauIn: tau[Math.max(0, i - 1)]!, tauOut: tau[Math.min(n - 1, j)]! });
    i = j;
  }
  // Ledges: below each ridge, from the bend under it (or the foot's edge) up to the ridge, where
  // the outline comes into the ridge facing down flatter than ledgeAngle: a tier's underside, a
  // bell's lip. Read where the ridge's bend begins, so a short underside that is mostly its two
  // rounded bends still counts. On a body printed on its neck (`BodyBase` 'point') the other way
  // up: above each ridge, up to the next bend (or where the neck starts), where the outline leaves
  // the ridge facing up flatter than ledgeAngle.
  const ledges: [number, number][] = [];
  const onNeck = outline.base === 'point';
  for (let b = 0; b < bends.length; b++) {
    if (onNeck) {
      if (bends[b]!.turn <= 0 || Math.PI - bends[b]!.tauOut > rad(RELIEF.ledgeAngle)) continue;
      ledges.push([bends[b]!.s, b + 1 < bends.length ? bends[b + 1]!.s : neck0]);
      continue;
    }
    if (bends[b]!.turn <= 0 || bends[b]!.tauIn > rad(RELIEF.ledgeAngle)) continue;
    ledges.push([b > 0 ? bends[b - 1]!.s : foot0, bends[b]!.s]);
  }
  return { S, total, foot0, neck0, span: Math.max(neck0 - foot0, 1e-6), k, tau, bends, corners: bends.map((b) => b.s), ledges, ramp: rampOf(depth) };
}

/**
 * The direction each ring is cut along: the outline's normal, turned no faster than `cutTurn /
 * depth` radians a mm (the normal's angle averaged over a window as wide as the turn needs), so
 * the cut's floor never folds round a convex bend tighter than the cut is deep. Where the outline
 * bends gently that is the normal itself; round a ridge the cut leans with it. Also the deepest
 * each ring may be cut for that, mm: `cutTurn` over how fast the direction still turns, eased
 * along the outline at `capSlope`.
 */
function cutDirections(L: Layout, depth: number): { cr: Float64Array; cz: Float64Array; cap: Float64Array } {
  const n = L.S.length;
  const { S, tau } = L;
  // The prefix integral of tau over arc length, for window means.
  const T = new Float64Array(n);
  for (let i = 1; i < n; i++) T[i] = T[i - 1]! + 0.5 * (tau[i]! + tau[i - 1]!) * (S[i]! - S[i - 1]!);
  const Tat = (s: number) => {
    const c = clamp(s, 0, L.total);
    const i = indexAt(S, c);
    const j = Math.min(i + 1, n - 1);
    const t = (c - S[i]!) / (S[j]! - S[i]! || 1);
    // tau varies linearly between samples: the integral's part of this sample step.
    const ta = tau[i]!, tb = tau[j]!;
    const dsx = c - S[i]!;
    return T[i]! + dsx * (ta + 0.5 * (tb - ta) * t);
  };
  const h = Math.max(0.3, RELIEF.cutWindow * depth);
  const cr = new Float64Array(n);
  const cz = new Float64Array(n);
  const tc = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, S[i]! - h);
    const b = Math.min(L.total, S[i]! + h);
    const m = b - a > 1e-9 ? (Tat(b) - Tat(a)) / (b - a) : tau[i]!;
    tc[i] = m;
    cr[i] = Math.sin(m);
    cz[i] = -Math.cos(m);
  }
  // How fast the cut direction turns (convex only), and the depth that keeps its floor unfolded.
  const cap = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2);
    const b = Math.min(n - 1, i + 2);
    const kc = (tc[b]! - tc[a]!) / (S[b]! - S[a]! || 1);
    cap[i] = kc > 1e-6 ? RELIEF.cutTurn / kc : RELIEF.depthMax;
  }
  for (let i = 1; i < n; i++) cap[i] = Math.min(cap[i]!, cap[i - 1]! + RELIEF.capSlope * (S[i]! - S[i - 1]!));
  for (let i = n - 2; i >= 0; i--) cap[i] = Math.min(cap[i]!, cap[i + 1]! + RELIEF.capSlope * (S[i + 1]! - S[i]!));
  return { cr, cz, cap };
}

/** Index of the outline point at or below arc length s. */
function indexAt(S: Float64Array, s: number): number {
  let lo = 0;
  let hi = S.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (S[m]! <= s) lo = m;
    else hi = m;
  }
  return lo;
}

/** The outline at arc length s: radius, height and unit normal. */
function pointAt(outline: BodyOutline, L: Layout, s: number): { r: number; z: number; nr: number; nz: number } {
  const P = outline.outer;
  const i = indexAt(L.S, s);
  const j = Math.min(i + 1, P.length - 1);
  const t = clamp((s - L.S[i]!) / (L.S[j]! - L.S[i]! || 1), 0, 1);
  const a = P[i]!;
  const b = P[j]!;
  let nr = a.nr + (b.nr - a.nr) * t;
  let nz = a.nz + (b.nz - a.nz) * t;
  const l = Math.hypot(nr, nz) || 1;
  nr /= l;
  nz /= l;
  return { r: a.r + (b.r - a.r) * t, z: a.z + (b.z - a.z) * t, nr, nz };
}

/** How much of the pattern a ring at s carries: in over the foot ramp, out over the neck ramp,
 *  out and back in at every bend, none on a ledge. */
function envAt(L: Layout, s: number): number {
  let e = smooth((s - L.foot0) / RELIEF.footRamp) * smooth((L.neck0 - s) / RELIEF.neckRamp);
  if (e <= 0) return 0;
  for (const [a, b] of L.ledges) if (s > a && s < b) return 0;
  for (const c of L.corners) {
    const d = Math.abs(s - c);
    if (d < L.ramp) e *= smooth(d / L.ramp);
  }
  return e;
}

/**
 * Where ribs and knit run before the body narrows too far for them, 0..1 at s: 1 while the outline
 * is at least `RELIEF.endShare` of its stretch's widest (a stretch runs between the outline's sharp
 * bends, the foot's edge and the neck, as `envAt` splits it), going out over `L.ramp` before it
 * narrows past that, and 0 beyond. So the pattern ends on a clean line round the body, all the
 * way round at one height, instead of crowding into the pole where its faces would fold.
 */
function narrowEnds(outline: BodyOutline, L: Layout): (s: number) => number {
  const P = outline.outer;
  const knots = [L.foot0, ...L.corners, L.neck0];
  // Each stretch's runs at least endShare of its widest, [from, to, ramp at from, ramp at to].
  const runs: [number, number, boolean, boolean][] = [];
  for (let k = 0; k + 1 < knots.length; k++) {
    const a = knots[k]!, b = knots[k + 1]!;
    let wide = 0;
    for (let i = 0; i < P.length; i++) if (L.S[i]! >= a && L.S[i]! <= b) wide = Math.max(wide, P[i]!.r);
    const least = RELIEF.endShare * wide;
    let from = -1;
    for (let i = 0; i < P.length; i++) {
      const si = L.S[i]!;
      if (si < a) continue;
      const ok = si <= b && P[i]!.r >= least;
      // Where r crosses the least between this point and the one before.
      const cross = () => {
        const r0 = P[i - 1]!.r, r1 = P[i]!.r;
        return L.S[i - 1]! + ((least - r0) / (r1 - r0 || 1)) * (si - L.S[i - 1]!);
      };
      if (ok && from < 0) from = i > 0 && L.S[i - 1]! >= a ? cross() : a;
      if (!ok && from >= 0) {
        const to = si > b ? b : cross();
        runs.push([from, to, from > a + 1e-6, to < b - 1e-6]);
        from = -1;
      }
      if (si > b) break;
    }
    if (from >= 0) runs.push([from, b, from > a + 1e-6, false]);
  }
  return (sv: number) => {
    for (const [a, b, ra, rb] of runs) {
      if (sv < a || sv > b) continue;
      const d = Math.min(ra ? sv - a : Infinity, rb ? b - sv : Infinity);
      return d === Infinity ? 1 : smooth(d / L.ramp);
    }
    return 0;
  };
}

/** The integral of ds / r over the span from foot0 to s: a loxodrome turns `lean` times this. */
function inverseRadius(outline: BodyOutline, L: Layout): Float64Array {
  const P = outline.outer;
  const n = P.length;
  const I = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const a = clamp(L.S[i - 1]!, L.foot0, L.neck0);
    const b = clamp(L.S[i]!, L.foot0, L.neck0);
    const r = Math.max(0.5 * (P[i - 1]!.r + P[i]!.r), 1);
    I[i] = I[i - 1]! + (b - a) / r;
  }
  return I;
}

/** Values kept at the outline points, read at arc length s. */
function at(L: Layout, f: Float64Array, s: number): number {
  const i = indexAt(L.S, s);
  const j = Math.min(i + 1, f.length - 1);
  const t = clamp((s - L.S[i]!) / (L.S[j]! - L.S[i]! || 1), 0, 1);
  return f[i]! + (f[j]! - f[i]!) * t;
}

/**
 * The lattice's turn: phi(s) at each outline point, rising as lean / r over the span (a
 * loxodrome), scaled between the span's ends and the outline's corners so each stretch turns a
 * whole number of `quantum`. Constant outside the span.
 */
function latticeTurn(outline: BodyOutline, L: Layout, lean: number, quantum: number): Float64Array {
  const I0 = inverseRadius(outline, L);
  const n = I0.length;
  const I = I0.map((v) => v * lean);
  const knots = [L.foot0, ...L.corners, L.neck0];
  const phi = new Float64Array(n);
  const Iat = (s: number) => at(L, I, s);
  const segment = (k: number) => {
    const raw = Iat(knots[k + 1]!) - Iat(knots[k]!);
    const steps = Math.max(1, Math.round(raw / quantum));
    return raw > 1e-12 ? (steps * quantum) / raw : 1;
  };
  let k = 0;
  let base = 0;
  let scale = segment(0);
  for (let i = 0; i < n; i++) {
    const s = clamp(L.S[i]!, L.foot0, L.neck0);
    while (k < knots.length - 2 && s > knots[k + 1]!) {
      base += scale * (Iat(knots[k + 1]!) - Iat(knots[k]!));
      k++;
      scale = segment(k);
    }
    phi[i] = base + scale * (Iat(s) - Iat(knots[k]!));
  }
  return phi;
}

/** The arc lengths where phi = j step, j = 0, 1, ... up the span (the first at foot0, the last at
 *  neck0 when the span holds a whole number of steps). */
function latticeStations(L: Layout, phi: Float64Array, step: number): number[] {
  const out: number[] = [L.foot0];
  const top = at(L, phi, L.neck0);
  const J = Math.round(top / step);
  let i = indexAt(L.S, L.foot0);
  for (let j = 1; j <= J; j++) {
    const want = j * step;
    if (j === J && Math.abs(top - want) < 1e-6 * step) {
      out.push(L.neck0);
      break;
    }
    while (i < phi.length - 2 && phi[i + 1]! < want) i++;
    const t = (want - phi[i]!) / (phi[i + 1]! - phi[i]! || 1);
    const s = L.S[i]! + clamp(t, 0, 1) * (L.S[i + 1]! - L.S[i]!);
    if (s >= L.neck0 - 1e-9) {
      out.push(L.neck0);
      break;
    }
    if (s > out[out.length - 1]! + 1e-6) out.push(s);
  }
  if (out[out.length - 1]! < L.neck0 - 1e-6) out.push(L.neck0);
  return out;
}

/**
 * Arc lengths to put rings at along the whole outline: every `ds`, closer at a convex bend so no
 * chord strays more than `tol` from it, and at every one of `must` (merged, none closer than
 * 0.05 mm to another).
 */
function stations(outline: BodyOutline, L: Layout, ds: number, tol: number, must: number[] = []): number[] {
  const n = L.S.length;
  const h = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const k = Math.abs(L.k[i]!);
    h[i] = k > 1e-9 ? Math.min(ds, Math.sqrt((8 * tol) / k)) : ds;
  }
  const out = [0];
  let s = 0;
  let i = 0;
  for (;;) {
    while (i < n - 1 && L.S[i + 1]! <= s) i++;
    let step = ds;
    for (let j = i; j < n && L.S[j]! <= s + step; j++) step = Math.min(step, h[j]!);
    step = Math.max(step, 0.05);
    if (s + step >= L.total - 1e-9) break;
    s += step;
    out.push(s);
  }
  out.push(L.total);
  // The outline's own points where it turns sharply (the neck's foot), so the corner is a ring.
  const turns: number[] = [];
  for (let j = 1; j < n - 1; j++) if (Math.abs(L.k[j]!) > 1 && Math.abs(L.k[j]!) >= Math.abs(L.k[j - 1]!) && Math.abs(L.k[j]!) >= Math.abs(L.k[j + 1]!)) turns.push(L.S[j]!);
  const all = [...out, ...must.filter((v) => v > 0 && v < L.total), ...turns, L.neck0].sort((a, b) => a - b);
  const merged: number[] = [];
  const pinned = new Set([...must, L.neck0, 0, L.total]);
  for (const v of all) {
    const last = merged[merged.length - 1];
    if (last !== undefined && v - last < 0.05) {
      // Keep the one that has to be there.
      if (pinned.has(v) && !pinned.has(last)) merged[merged.length - 1] = v;
      continue;
    }
    merged.push(v);
  }
  merged[0] = 0;
  merged[merged.length - 1] = L.total;
  void outline;
  return merged;
}

/* ------------------------------------------------------------------ the plan */

/**
 * What the relief will be on this body: the depth, count and twist after the limits, why any of
 * them changed, how far it reaches, how much of it the words cover, and where the cavity goes.
 * Pure and cheap.
 */
export function reliefPlan(outline: BodyOutline, o: ReliefOptions): ReliefPlan {
  const pattern = o.pattern;
  if (!RELIEF_PATTERNS.includes(pattern)) throw new Error(`turned relief: no pattern "${pattern}"`);
  const L = layout(outline);
  const span: [number, number] = [L.foot0, L.neck0];
  const notes: string[] = [];
  const warnings: string[] = [];
  const R = outline.maxR;
  if (pattern === 'smooth') return { pattern, depth: 0, count: 0, twist: 0, notes, warnings, maskedShare: 0, span, reach: { out: 0, in: 0 }, cavity: cavityAt(outline, 0) };
  if (pattern === 'cage') {
    // The outside is the outline and the wall the strong one: the cavity sits the thick wall in,
    // whatever the body's own. The twist as asked; `cagePlan` holds it to what the body allows.
    const own = RELIEF_CONTROLS.cage;
    const width = clamp(o.depth ?? RELIEF_DEFAULTS.cage.depth, own.depth![0], own.depth![1]);
    const blades = Math.round(clamp(o.count ?? RELIEF_DEFAULTS.cage.count, own.count![0], own.count![1]));
    const turn = clamp(o.twist ?? RELIEF_DEFAULTS.cage.twist, own.twist![0], own.twist![1]);
    const thicken = Math.max(0, BODY.wallThick - outline.wall);
    return { pattern, depth: width, count: blades, twist: turn, notes, warnings, maskedShare: 0, span, reach: { out: 0, in: thicken }, cavity: cavityAt(outline, thicken) };
  }
  const def = RELIEF_DEFAULTS[pattern];
  const ctl = RELIEF_CONTROLS[pattern];
  const family = FAMILY[pattern];

  // Count: the widest point keeps the whole pattern, at a repeat the nozzle can draw.
  const [cLo, cHi] = ctl.count ?? [RELIEF.countMin, RELIEF.countMax];
  let count = Math.round(clamp(o.count ?? def.count, cLo, cHi));
  const widest = family === 'ribs' ? 4 : family === 'knit' ? 5 : pattern === 'facets' ? 6 : 7;
  const most = Math.floor((TAU * R) / widest);
  if (count > most) {
    count = Math.max(cLo, most);
    notes.push('Fewer repeats to print');
  }

  // Twist: degrees over the patterned height, as a loxodrome: lean = twist / the integral of
  // ds / r. Leaning past `leanMax` would lay a rib's side flatter than 45 degrees.
  let twist = 0;
  if (ctl.twist) {
    twist = clamp(o.twist ?? def.twist, -RELIEF.twistMax, RELIEF.twistMax);
    const I = inverseRadius(outline, L);
    const turnAtMax = (RELIEF.leanMax * I[I.length - 1]!) * (180 / Math.PI);
    if (Math.abs(twist) > turnAtMax) {
      twist = Math.sign(twist) * Math.floor(turnAtMax);
      notes.push('Twist reduced to print');
    }
  }

  // Depth at the widest point.
  let depth: number;
  if (pattern === 'facets') depth = Math.round(latticeDepth(outline, L, count, LATTICE.facets.lean, () => 0) * 100) / 100;
  else {
    const [dLo, dHi] = ctl.depth ?? [RELIEF.depthMin, RELIEF.depthMax];
    depth = clamp(o.depth ?? def.depth, dLo, dHi);
    const repeat = (TAU * R) / count;
    const aspect = family === 'ribs' ? RIBS[pattern as RibPattern].aspect : LATTICE_ASPECT[pattern as Exclude<LatticePattern, 'facets'> | 'knit'];
    const most2 = Math.min(aspect * repeat, RELIEF.depthOfRadius * R);
    if (depth > most2 + 1e-9) {
      depth = Math.floor(most2 * 100) / 100;
      notes.push('Pattern made shallower to print');
    }
  }
  if (pattern === 'custom' && o.profile) {
    const p = drawn(o.profile);
    let deepest = 0;
    for (let i = 0; i <= 64; i++) deepest = Math.max(deepest, p.at(i / 64));
    if (deepest < 0.05) warnings.push('The drawn rib is flat: draw it deeper');
  }

  if (o.fade === false) warnings.push('The print check is off: the pattern may overhang and not print without supports');
  const planes = pattern === 'facets' ? latticeDepth(outline, L, count, LATTICE.facets.lean, () => 0) : 0;
  let reachIn = Math.round((pattern === 'facets' ? Math.min(RELIEF.depthMax, planes * 1.03 + 0.03) : depth) * 1000) / 1000;
  // The cavity must stay open where the body is narrowest (a snowman's waist): a shallower
  // pattern where it would not.
  const open = cavityOpenTo(outline);
  if (reachIn > open) {
    const k = open / reachIn;
    reachIn = Math.round(open * 1000) / 1000;
    depth = Math.floor(depth * k * 100) / 100;
    if (!notes.includes('Pattern made shallower to print')) notes.push('Pattern made shallower to print');
  }
  const maskedShare = o.mask?.length ? masked(outline, L, o.mask, maskUp(depth), depth) : 0;
  if (maskedShare > RELIEF.maskedNote) notes.push('Most of the pattern is under the words');
  return { pattern, depth, count, twist, notes, warnings, maskedShare, span, reach: { out: 0, in: reachIn }, cavity: cavityAt(outline, reachIn) };
}

/** The cavity of a body whose relief cuts `cut` mm deep: the outline moved in by wall + cut. */
function cavityAt(outline: BodyOutline, cut: number): ReliefPlan['cavity'] {
  const inset = outline.wall + cut;
  const tanA = Math.tan(rad(outline.alpha));
  const boreBottom = outline.neckStart + (outline.neckR - outline.boreR) * tanA - inset / Math.cos(rad(outline.alpha));
  // As the body's own: the thread's flat end lies under the ceiling cone, in the air.
  const threadFrom = outline.threadFrom - (outline.boreBottom - boreBottom);
  return { inset, boreBottom, threadFrom };
}

/**
 * The plan with its cavity moved in as for a cut at least `cut` mm deep: the wall under a smooth
 * patch is then the wall plus `cut`, room for something sunk into the patch (glue-in slots) with
 * the whole wall still under it. The cavity, its ceiling, the thread's start and `reach.in` follow;
 * the pattern itself is the plan's as it was. Null when the inside would no longer stay open.
 */
export function reliefWithCut(outline: BodyOutline, plan: ReliefPlan, cut: number): ReliefPlan | null {
  if (plan.reach.in >= cut) return plan;
  if (cut > cavityOpenTo(outline) + 1e-9) return null;
  return { ...plan, reach: { ...plan.reach, in: cut }, cavity: cavityAt(outline, cut) };
}

/** The deepest cut that leaves the cavity at least `BODY.minCavity` across everywhere below the
 *  ceiling, mm. */
function cavityOpenTo(outline: BodyOutline): number {
  let lo = 0;
  let hi: number = RELIEF.depthMax;
  const ok = (cut: number) => {
    const path = cavityPath(outline, cut);
    if (!path) return false;
    // The floor's edge and the ceiling's top excepted: the narrowest ring of the inside proper. A
    // point's closing cone comes out from the axis: its apex and first ring are not the inside.
    const below = outline.neckStart - 2 * (outline.wall + cut);
    const skip = outline.base === 'point' ? 2 : 0;
    for (let i = skip; i < path.length; i++) if (path[i]!.z < below && path[i]!.r < BODY.minCavity / 2) return false;
    return true;
  };
  if (ok(hi)) return hi;
  for (let it = 0; it < 14; it++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * The deepest a lattice of planes cuts, mm: every big triangle of one column of cells (the
 * pattern repeats round the body), its corners on the surface dipped by `corner`, and the plane
 * through them sampled across the triangle for how far it lies under the surface (a gem facet's
 * corners sit on the surface, `corner` gives 0).
 */
function latticeDepth(outline: BodyOutline, L: Layout, count: number, lean: number, corner: (ca: number, cb: number, up: boolean, c: number) => number): number {
  const phi = latticeTurn(outline, L, lean, Math.PI / count);
  const rows = latticeStations(L, phi, Math.PI / count);
  const pt = (s: number, th: number, h = 0) => {
    const p = pointAt(outline, L, s);
    const r = p.r + h * p.nr;
    return { x: r * Math.cos(th), y: r * Math.sin(th), z: p.z + h * p.nz, nx: p.nr * Math.cos(th), ny: p.nr * Math.sin(th), nz: p.nz };
  };
  let deepest = 0;
  const cell = TAU / count;
  for (let j = 0; j + 1 < rows.length; j++) {
    const s0 = rows[j]!;
    const s1 = rows[j + 1]!;
    // Only where the pattern is in full: the ramps take the planes down with them.
    if (envAt(L, 0.5 * (s0 + s1)) < 0.999) continue;
    const f0 = at(L, phi, s0);
    const f1 = at(L, phi, s1);
    const tris: [boolean, number, [number, number][]][] = [
      [true, j, [[s0, f0], [s0, f0 + cell], [s1, f1]]],
      [false, j + 1, [[s1, f1], [s0, f0 + cell], [s1, f1 + cell]]],
    ];
    for (const [up, cb0, C] of tris)
      for (const ca of [0, 1]) {
        const [a, b, c] = C.map(([s, th], k) => pt(s, th, corner(ca, cb0 + ca, up, k)));
        const ux = b!.x - a!.x, uy = b!.y - a!.y, uz = b!.z - a!.z;
        const vx = c!.x - a!.x, vy = c!.y - a!.y, vz = c!.z - a!.z;
        const mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx;
        for (let iu = 0; iu <= 12; iu++)
          for (let iv = 0; iv <= 12 - iu; iv++) {
            const u = iu / 12;
            const v = iv / 12;
            const s = C[0]![0] + u * (C[1]![0] - C[0]![0]) + v * (C[2]![0] - C[0]![0]);
            const th = C[0]![1] + u * (C[1]![1] - C[0]![1]) + v * (C[2]![1] - C[0]![1]);
            const p = pt(s, th);
            const dn = mx * p.nx + my * p.ny + mz * p.nz;
            if (Math.abs(dn) < 1e-12) continue;
            deepest = Math.max(deepest, -(mx * (a!.x - p.x) + my * (a!.y - p.y) + mz * (a!.z - p.z)) / dn);
          }
      }
  }
  return deepest;
}

/** How far up and down a masked plate's edge ramps the pattern back in, mm. */
const maskUp = (depth: number) => Math.max(RELIEF.maskBlend, 1.2 * depth);

/** 0 inside any mask grown by maskGrow, back to 1 over maskBlend round the ring and over `up`
 *  mm up and down it: a plate with a clean edge. */
function maskAt(masks: readonly ReliefMask[], s: number, theta: number, r: number, up: number): number {
  let m = 1;
  for (const k of masks) {
    const s0 = Math.min(k.s0, k.s1);
    const s1 = Math.max(k.s0, k.s1);
    const ds = s < s0 ? s0 - s : s > s1 ? s - s1 : 0;
    let w = k.theta1 - k.theta0;
    let dt = 0;
    if (w < TAU) {
      if (w < 0) w = mod(w, TAU);
      const x = mod(theta - k.theta0, TAU);
      if (x > w) dt = Math.min(x - w, TAU - x);
    }
    const out = Math.hypot(Math.max(0, ds - RELIEF.maskGrow) / up, Math.max(0, dt * r - RELIEF.maskGrow) / RELIEF.maskBlend);
    m = Math.min(m, clamp(out, 0, 1));
    if (m === 0) return 0;
  }
  return m;
}

/** The share of the patterned area under the masks, area-weighted. */
function masked(outline: BodyOutline, L: Layout, masks: readonly ReliefMask[], up: number, depth: number): number {
  const boxes = masks.filter((m) => !m.patch);
  const patches = masks.filter((m) => m.patch);
  const blend = patchBlendOf(depth);
  const nT = 180;
  let all = 0;
  let kept = 0;
  for (let s = L.foot0 + 0.25; s < L.neck0; s += 0.5) {
    const r = pointAt(outline, L, s).r;
    const w = envAt(L, s) * r;
    if (w <= 0) continue;
    for (let j = 0; j < nT; j++) {
      const th = ((j + 0.5) * TAU) / nT;
      const x = Math.min(boxes.length ? maskAt(boxes, s, th, r, up) : 1, patches.length ? clamp(patchDistance(patches, s, th) / blend, 0, 1) : 1);
      all += w;
      kept += w * (1 - x);
    }
  }
  return all > 0 ? kept / all : 0;
}

/** How far a patch's edge ramps the pattern back in, round it and above it, mm. */
const patchBlendOf = (depth: number) => Math.max(RELIEF.patchBlend, RELIEF.patchBlendOfDepth * depth);

/** An angle into (-pi, pi]. */
const wrapPi = (a: number) => {
  const t = a - TAU * Math.floor((a + Math.PI) / TAU);
  return t <= -Math.PI ? t + TAU : t;
};

/** How far (s, theta) lies outside the nearest patch's edge, mm, negative inside; Infinity where
 *  no patch's field reaches. */
export function patchDistance(patches: readonly ReliefMask[], s: number, theta: number): number {
  let best = Infinity;
  for (const m of patches) {
    if (s < m.s0 || s > m.s1) continue;
    const p = m.patch!;
    const fx = (wrapPi(theta - p.theta) * p.rho - p.x0) / p.step;
    const fy = (s - p.s - p.y0) / p.step;
    if (!(fx >= 0 && fy >= 0 && fx <= p.nx - 1 && fy <= p.ny - 1)) continue;
    const i = Math.min(p.nx - 2, Math.floor(fx));
    const j = Math.min(p.ny - 2, Math.floor(fy));
    const u = fx - i;
    const v = fy - j;
    const row = j * p.nx + i;
    const d = (p.d[row]! * (1 - u) + p.d[row + 1]! * u) * (1 - v) + (p.d[row + p.nx]! * (1 - u) + p.d[row + p.nx + 1]! * u) * v;
    if (d < best) best = d;
  }
  return best;
}

interface PatchLimit {
  /** The patch, and the cut its edge comes back over: its field times `rise`. */
  patch: ReliefPatch;
  rise: number;
  /** The raster, in the patch's frame (its x0 and step; rows from y0). */
  y0: number;
  ny: number;
  V: Float32Array;
  /** The s range the raster covers. */
  s0: number;
  s1: number;
}

/** Larger than any cut: where nothing holds the cut back (kept finite for the interpolation). */
const NO_LIMIT = 1e3;
/** The ramp under a patch leans out this share of what the print rule allows (`chamfer` keeps
 *  0.92): its faces are split to follow it, and a split face is not quite the surface. */
const RAMP_SHARE = 0.7;

/**
 * How deep the cut may be round each patch, mm: 0 inside it; round it and above it back to the
 * full depth over `patchBlendOf(depth)` from its edge, read straight from the patch's field; below
 * it (as it prints), down each meridian no faster than the print rule lets a face lean out (the
 * chamfer's own rule), so the ramp under a patch never overhangs.
 *
 * The rule's part is a raster on the field's grid, run on past the field down the body for as long
 * as it holds anything back; a column of it is one angle round the body, a meridian. It is kept
 * signed, running on below 0 inside the patch as the field does (the field times how fast the ramp
 * rises there), and is 0 where it is read below 0: so where the ramp starts is where the field
 * says the edge is, between the raster's points, never a step of its cells. Inside the patch each
 * point is its own field's value, never carried down from the rows above: the rule's slope changes
 * with the height, and carried down through a tall patch it left the ramp starting a few tenths of
 * a millimetre below the edge, a ledge the faces could only draw as steps.
 */
function patchLimits(g: Grid, patches: readonly ReliefMask[], depth: number): PatchLimit[] {
  const rise = depth / patchBlendOf(depth);
  const lim = rad(RELIEF.slopeMin) + 0.004;
  const total = g.s[g.n - 1]!;
  /** How much deeper the cut may get a mm further down as it prints, at s, as `chamfer` (m); and
   *  how fast the cut direction turns there, radians a mm: the cut surface c deep is shorter
   *  than the outline by c times that (on a 70 mm ball, 5 mm down, a seventh), so a step down it
   *  may deepen only m (1 - c turning). */
  const fallAt = (s: number): { m: number; turning: number } => {
    const i = Math.min(g.n - 2, indexAt(g.s, s));
    const ds = g.s[i + 1]! - g.s[i]! || 1;
    const t = clamp((s - g.s[i]!) / ds, 0, 1);
    const cr = g.cr[i]! + (g.cr[i + 1]! - g.cr[i]!) * t;
    const cz = g.cz[i]! + (g.cz[i + 1]! - g.cz[i]!) * t;
    const room = Math.atan2(cr, -g.up * cz) - lim;
    const turning = (Math.atan2(g.cr[i + 1]!, -g.cz[i + 1]!) - Math.atan2(g.cr[i]!, -g.cz[i]!)) / ds;
    return { m: room >= Math.PI / 2 - 1e-6 ? NO_LIMIT : room <= 0 ? 0 : RAMP_SHARE * Math.tan(room), turning };
  };
  const out: PatchLimit[] = [];
  for (const m of patches) {
    const p = m.patch!;
    const { nx, step } = p;
    // Row by row down the body as it prints: down the rows on a body standing on its foot, up
    // them on one printed on its neck; past the field until nothing is held back.
    const dir = g.up > 0 ? -1 : 1;
    const rows: Float32Array[] = [];
    let prev: Float32Array | null = null;
    for (let j = dir < 0 ? p.ny - 1 : 0, it = 0; it < 4000; j += dir, it++) {
      const inField = j >= 0 && j < p.ny;
      const sj = p.s + p.y0 + j * step;
      if (!inField && (!prev || sj < 0 || sj > total || prev.every((v) => v >= RELIEF.depthMax))) break;
      const { m: fall, turning } = fallAt(sj);
      const row = new Float32Array(nx);
      for (let i = 0; i < nx; i++) {
        const d = inField ? p.d[j * nx + i]! : Infinity;
        // Inside, the field run on at the slower of the two ramps, so the edge reads true from
        // whichever side it is approached, and only the field: nothing is carried through.
        const side = d <= 0 ? d * Math.min(rise, fall) : Math.min(NO_LIMIT, d * rise);
        if (!prev || d <= 0) {
          row[i] = side;
          continue;
        }
        // The cut surface's shortening taken at the deeper end of the step.
        const c = prev[i]!;
        const deeper = c + fall * step * clamp(1 - c * turning, 0.3, 1);
        row[i] = Math.min(side, c + fall * step * clamp(1 - deeper * turning, 0.3, 1));
      }
      rows.push(row);
      prev = row;
    }
    const ny = rows.length;
    const first = dir < 0 ? p.ny - ny : 0;
    if (dir < 0) rows.reverse();
    const V = new Float32Array(nx * ny);
    rows.forEach((r, i) => V.set(r, i * nx));
    const y0 = p.y0 + first * step;
    out.push({ patch: p, rise, y0, ny, V, s0: p.s + y0, s1: p.s + y0 + (ny - 1) * step });
  }
  return out;
}

/** Raster r (nx wide, ny tall, from x0, y0 every step) read bilinear at (x, y); NaN off it. */
function bilinear(r: Float32Array, nx: number, ny: number, x0: number, y0: number, step: number, x: number, y: number): number {
  const fx = (x - x0) / step;
  const fy = (y - y0) / step;
  if (!(fx >= 0 && fy >= 0 && fx <= nx - 1 && fy <= ny - 1)) return NaN;
  const i = Math.min(nx - 2, Math.floor(fx));
  const j = Math.min(ny - 2, Math.floor(fy));
  const u = fx - i;
  const v = fy - j;
  const k = j * nx + i;
  return (r[k]! * (1 - u) + r[k + 1]! * u) * (1 - v) + (r[k + nx]! * (1 - u) + r[k + nx + 1]! * u) * v;
}

/** The deepest the patches let the cut be at (s, theta), mm; Infinity where none reaches. */
function limitAt(lims: readonly PatchLimit[], s: number, theta: number): number {
  let best = Infinity;
  for (const P of lims) {
    if (s < P.s0 || s > P.s1) continue;
    const p = P.patch;
    const x = wrapPi(theta - p.theta) * p.rho;
    const y = s - p.s;
    const v = bilinear(P.V, p.nx, P.ny, p.x0, P.y0, p.step, x, y);
    if (Number.isNaN(v)) continue;
    const d = bilinear(p.d, p.nx, p.ny, p.x0, p.y0, p.step, x, y);
    const val = Math.min(Math.max(0, v), Number.isNaN(d) ? Infinity : Math.max(0, d) * P.rise);
    if (val < best) best = val;
  }
  return best >= NO_LIMIT ? Infinity : best;
}

/**
 * The patches carved into the finished pattern. The pattern is built and held to the print rule
 * first, as if there were no patch, so nothing beyond a patch's ramp differs from the body without
 * it; then each vertex is cut no deeper than `patchLimits` lets it be. A grid laid out for the
 * pattern has its vertices 0.4 to 3 mm apart, and the patch's edge, where the smooth patch turns
 * into its steep ramp, would fall between them and be drawn as a staircase of grid cells. So the
 * triangles round the patch are split wherever the surface bends between their corners: at the
 * patch's edge, where the ramp runs into the pattern, and round its curves (where two ramps meet,
 * where the ramp bends), until no edge of the mesh strays more than `tol` from the surface, nor a
 * crease more than a quarter of that. Every split point lies on an edge or a face of the
 * pattern's own mesh, where the pattern is what that face draws, so the pattern does not move;
 * only the ramp is added, and the edge is a curve as the field draws it. A face the splits leave
 * past the print rule gives up depth at the carved corner that takes the least (`hold`).
 *
 * The grid's vertices keep their numbers; new ones come after them, and the new triangles after
 * the body's sides, before the neck's top. Returns the cut at each new vertex, mm.
 */
function carvePatches(mesh: ReliefShell, g: Grid, X: Float64Array, patches: readonly ReliefMask[], depth: number, full: boolean, hold: boolean): Float64Array {
  const { n, S } = g;
  const N = n * S;
  const lims = patchLimits(g, patches, depth);
  const vp0 = mesh.vertProperties;
  const tv0 = mesh.triVerts;
  const sOf = (e: number) => g.s[(e / S) | 0]! + (g.dsh ? g.dsh[e]! : 0);
  const thOf = (e: number) => g.theta[e % S]! + g.turn[(e / S) | 0]! + (g.dth ? g.dth[e]! : 0);
  // Each grid vertex's cut as the pattern made it, and the deepest the patches let it be.
  const cut = new Float64Array(N);
  const lv = new Float64Array(N);
  for (let e = 0; e < N; e++) {
    cut[e] = Math.max(0, -X[e]! * g.A[e]!);
    lv[e] = limitAt(lims, sOf(e), thOf(e));
  }
  // Cuts shallower than this are as good as none, mm.
  const tol = full ? 0.04 : 0.1;
  // A crease (the patch's edge, the ramp running into the pattern) is followed closer than that:
  // the faces either side of it turn sharply, so a crease missed by even a little shows as a bead
  // on the line where a smooth curve missed by as much does not.
  const crease = tol / 4;
  // How steeply the limit can rise between two vertices, mm a mm (its ramp, or the print rule's).
  const lip = Math.max(2, (1.2 * depth) / patchBlendOf(depth));
  const dist = (a: number, b: number) => {
    const x = vp0[3 * a + 3]! - vp0[3 * b + 3]!, y = vp0[3 * a + 4]! - vp0[3 * b + 4]!, z = vp0[3 * a + 5]! - vp0[3 * b + 5]!;
    return Math.sqrt(x * x + y * y + z * z);
  };

  // The quads the patches change between their corners, and the ring of quads round them (which
  // split only along an edge they share with one of those). Never the rings at the ends.
  const Q = (n - 1) * S;
  const cand = new Uint8Array(Q);
  for (let k = 1; k < n - 2; k++)
    for (let q = 0; q < S; q++) {
      const a = k * S + q, b = k * S + ((q + 1) % S), c = a + S, d = b + S;
      const lo = Math.min(lv[a]!, lv[b]!, lv[c]!, lv[d]!);
      if (lo === Infinity) continue;
      const diag = Math.max(dist(a, d), dist(b, c));
      // Every point of the quad is within half its diagonal of a corner.
      if (lo >= Math.max(cut[a]!, cut[b]!, cut[c]!, cut[d]!) + tol + 0.5 * lip * diag) continue;
      // Wholly inside a patch: the outline itself, nothing to split.
      if (Math.max(lv[a]!, lv[b]!, lv[c]!, lv[d]!) <= 0 && Math.max(patchDistance(patches, sOf(a), thOf(a)), patchDistance(patches, sOf(b), thOf(b)), patchDistance(patches, sOf(c), thOf(c)), patchDistance(patches, sOf(d), thOf(d))) < -diag) continue;
      cand[k * S + q] = 1;
    }
  const zone = new Uint8Array(Q);
  for (let k = 1; k < n - 2; k++)
    for (let q = 0; q < S; q++) {
      if (!cand[k * S + q]) continue;
      for (let dk = -1; dk <= 1; dk++) for (let dq = -1; dq <= 1; dq++) zone[(k + dk) * S + ((q + dq + S) % S)] = 1;
    }
  // The grid's vertices every one of whose faces is here: the print rule may move them.
  const inner = new Uint8Array(N + 2);
  for (let k = 1; k < n - 1; k++)
    for (let q = 0; q < S; q++) {
      const qm = (q + S - 1) % S;
      if (zone[(k - 1) * S + qm] && zone[(k - 1) * S + q] && zone[k * S + qm] && zone[k * S + q]) inner[k * S + q + 1] = 1;
    }

  // The local copy of every vertex the splits touch: where it is on the outline (s, theta), its cut
  // as the pattern made it and as carved, where the pattern put it, and the way it is cut (unit).
  const loc = new Int32Array(N + 2).fill(-1);
  // Also the limit there (L) and how far outside the nearest patch it is (d).
  const at = { s: [] as number[], th: [] as number[], cP: [] as number[], cF: [] as number[], L: [] as number[], d: [] as number[], P: [] as number[], D: [] as number[], id: [] as number[] };
  const add = (id: number, s: number, th: number, cP: number, L: number, px: number, py: number, pz: number, dx: number, dy: number, dz: number) => {
    at.id.push(id);
    at.L.push(L);
    at.d.push(patchDistance(patches, s, th));
    at.s.push(s);
    at.th.push(th);
    at.cP.push(cP);
    at.cF.push(Math.min(cP, L));
    at.P.push(px, py, pz);
    at.D.push(dx, dy, dz);
    return at.id.length - 1;
  };
  const localOf = (v: number) => {
    let l = loc[v]!;
    if (l >= 0) return l;
    const e = v - 1;
    const k = (e / S) | 0;
    const th = thOf(e);
    l = add(v, sOf(e), th, cut[e]!, lv[e]!, vp0[3 * v]!, vp0[3 * v + 1]!, vp0[3 * v + 2]!, g.cr[k]! * Math.cos(th), g.cr[k]! * Math.sin(th), g.cz[k]!);
    loc[v] = l;
    return l;
  };
  type Tri = [number, number, number, number];
  let tris: Tri[] = [];
  for (let qd = 0; qd < Q; qd++) {
    if (!zone[qd]) continue;
    const k = (qd / S) | 0;
    const q = qd - k * S;
    for (let h = 0; h < 2; h++) {
      const t = S + 2 * S * k + 2 * q + h;
      tris.push([localOf(tv0[3 * t]!), localOf(tv0[3 * t + 1]!), localOf(tv0[3 * t + 2]!), cand[qd]!]);
    }
  }
  // Carve the grid's own vertices.
  const carved: number[] = [];
  for (let e = 0; e < N; e++)
    if (lv[e]! < cut[e]! - 1e-12 && g.A[e]! < 0) {
      X[e] = lv[e]! / -g.A[e]!;
      carved.push(e);
    }
  place(mesh, g, X, carved);

  // Split where the surface bends between two corners. The surface along an edge is the pattern's
  // own cut (straight along it) or the limit there, the shallower.
  const length = (u: number, v: number) => {
    const x = at.P[3 * u]! - at.P[3 * v]!, y = at.P[3 * u + 1]! - at.P[3 * v + 1]!, z = at.P[3 * u + 2]! - at.P[3 * v + 2]!;
    return Math.sqrt(x * x + y * y + z * z);
  };
  let next = N + 2;
  /** A new vertex t of the way along edge u-v, on the pattern's own face there, cut as the
   *  surface is there. */
  const vertexAt = (u: number, v: number, t: number): number => {
    const dth = wrapPi(at.th[v]! - at.th[u]!);
    const cP = at.cP[u]! + t * (at.cP[v]! - at.cP[u]!);
    const s = at.s[u]! + t * (at.s[v]! - at.s[u]!);
    const th = at.th[u]! + t * dth;
    let dx = at.D[3 * u]! + t * (at.D[3 * v]! - at.D[3 * u]!);
    let dy = at.D[3 * u + 1]! + t * (at.D[3 * v + 1]! - at.D[3 * u + 1]!);
    let dz = at.D[3 * u + 2]! + t * (at.D[3 * v + 2]! - at.D[3 * u + 2]!);
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl;
    dy /= dl;
    dz /= dl;
    const P = at.P;
    return add(next++, s, th, cP, limitAt(lims, s, th), P[3 * u]! + t * (P[3 * v]! - P[3 * u]!), P[3 * u + 1]! + t * (P[3 * v + 1]! - P[3 * u + 1]!), P[3 * u + 2]! + t * (P[3 * v + 2]! - P[3 * u + 2]!), dx, dy, dz);
  };
  /** Where edge u-v crosses a bend of the surface, as a new vertex there, or -1 when the edge
   *  follows the surface within `tol`: the patch's edge (the field's 0), where the ramp runs into
   *  the pattern (the limit equal to the pattern's cut), or else wherever the surface strays
   *  furthest from the edge between its corners (where two ramps meet, round a curve). A bend
   *  between two corners would be drawn as a step. */
  const splitAt = (u: number, v: number): number => {
    const len = length(u, v);
    if (len < 0.06) return -1;
    // Nothing can bend along an edge the limit stays above the pattern all the way (it rises no
    // faster than `lip`, a quarter more for the frame), nor along one deep inside the patch: the
    // corners already lie on the surface there.
    const reach = 1.25 * len;
    if (Math.min(at.L[u]!, at.L[v]!) - 0.5 * lip * reach > Math.max(at.cP[u]!, at.cP[v]!) && at.cF[u] === at.cP[u] && at.cF[v] === at.cP[v]) return -1;
    if (at.d[u]! < -reach && at.d[v]! < -reach && at.cF[u] === 0 && at.cF[v] === 0) return -1;
    const dth = wrapPi(at.th[v]! - at.th[u]!);
    const sAt = (t: number) => at.s[u]! + t * (at.s[v]! - at.s[u]!);
    const thAt = (t: number) => at.th[u]! + t * dth;
    // How far the surface lies from the edge t of the way along it, mm of cut.
    const off = (t: number) => Math.abs(Math.min(at.cP[u]! + t * (at.cP[v]! - at.cP[u]!), limitAt(lims, sAt(t), thAt(t))) - (at.cF[u]! + t * (at.cF[v]! - at.cF[u]!)));
    // The root of f between the ends, f(0) = f0 and f(1) = f1 of opposite signs: false position,
    // halving where f is not finite.
    const root = (f: (t: number) => number, f0: number, f1: number) => {
      let lo = 0, hi = 1, flo = f0, fhi = f1;
      for (let it = 0; it < 8; it++) {
        const t = Number.isFinite(flo) && Number.isFinite(fhi) ? lo + (hi - lo) * (flo / (flo - fhi)) : (lo + hi) / 2;
        const ft = f(t);
        if (Math.abs(ft) < 1e-5) return t;
        if ((ft > 0) === (flo > 0)) {
          lo = t;
          flo = ft;
        } else {
          hi = t;
          fhi = ft;
        }
      }
      return (lo + hi) / 2;
    };
    // A corner on a bend (the bend found to a hundred-thousandth) is on it: no crossing.
    const sign = (x: number) => (Math.abs(x) < 1e-4 ? 0 : x);
    let t = -1;
    // A crossing the edge already follows closely enough (it crosses near a corner, or nothing
    // bends there) is passed over for the next.
    const du = sign(at.d[u]!), dv = sign(at.d[v]!);
    if (du * dv < 0) {
      const r = root((x) => patchDistance(patches, sAt(x), thAt(x)), du, dv);
      if (off(r) >= crease) t = r;
    }
    if (t < 0) {
      const gu = sign(at.cP[u]! - at.L[u]!), gv = sign(at.cP[v]! - at.L[v]!);
      if (gu * gv < 0) {
        const r = root((x) => at.cP[u]! + x * (at.cP[v]! - at.cP[u]!) - limitAt(lims, sAt(x), thAt(x)), gu, gv);
        if (off(r) >= crease) t = r;
      }
    }
    if (t < 0) {
      // Where the surface strays furthest: the edge looked at in eighths, then closed in on round
      // the worst (golden section), so a bend is split where it is, not near it.
      const K = 8;
      let most = tol;
      let at_ = -1;
      for (let i = 1; i < K; i++) {
        const o = off(i / K);
        if (o > most) {
          most = o;
          at_ = i;
        }
      }
      if (at_ < 0) return -1;
      let lo = (at_ - 1) / K, hi = (at_ + 1) / K;
      const g = 0.381966;
      let m1 = lo + g * (hi - lo), m2 = hi - g * (hi - lo);
      let o1 = off(m1), o2 = off(m2);
      for (let it = 0; it < 12; it++) {
        if (o1 < o2) {
          lo = m1;
          m1 = m2;
          o1 = o2;
          m2 = hi - g * (hi - lo);
          o2 = off(m2);
        } else {
          hi = m2;
          m2 = m1;
          o2 = o1;
          m1 = lo + g * (hi - lo);
          o1 = off(m1);
        }
      }
      t = (lo + hi) / 2;
    }
    if (t < 0) return -1;
    // Never so near an end that the faces either side become slivers, whose planes lean any way.
    return vertexAt(u, v, Math.min(0.85, Math.max(0.15, t)));
  };
  const posOf = (l: number, i: number) => at.P[3 * l + i]! + (at.cP[l]! - at.cF[l]!) * at.D[3 * l + i]!;
  const span = (a: number, b: number) => Math.hypot(posOf(a, 0) - posOf(b, 0), posOf(a, 1) - posOf(b, 1), posOf(a, 2) - posOf(b, 2));
  // Each edge, kept with its lower end as [other end, state, face, face]: the state -2 not looked
  // at, -1 it holds, -3 never split (below), else the vertex where it is split; the faces either
  // side of it this round (-1 none).
  const edges: number[][] = [];
  const entry = (a: number, b: number): [number[], number] => {
    const lo = a < b ? a : b;
    const o = a < b ? b : a;
    const list = (edges[lo] ??= []);
    for (let i = 0; i < list.length; i += 4) if (list[i] === o) return [list, i];
    list.push(o, -2, -1, -1);
    return [list, list.length - 4];
  };
  const stateOf = (a: number, b: number) => {
    const list = edges[a < b ? a : b];
    const o = a < b ? b : a;
    if (list) for (let i = 0; i < list.length; i += 4) if (list[i] === o) return list[i + 1]!;
    return -2;
  };
  const setState = (a: number, b: number, v: number) => {
    const [list, i] = entry(a, b);
    list[i + 1] = v;
  };
  /** Each face split along its edges that are split: one edge in two, two in three (the quad
   *  left on its shorter diagonal), three in four. A face with no split edge goes to `whole`. */
  const retile = (list: Tri[], whole: (t: Tri, settled: boolean) => void): Tri[] => {
    const out: Tri[] = [];
    for (const t of list) {
      const m0 = stateOf(t[0], t[1]), m1 = stateOf(t[1], t[2]), m2 = stateOf(t[2], t[0]);
      const m = [Math.max(-1, m0), Math.max(-1, m1), Math.max(-1, m2)];
      const count = (m0 >= 0 ? 1 : 0) + (m1 >= 0 ? 1 : 0) + (m2 >= 0 ? 1 : 0);
      const f = t[3];
      if (!count) {
        whole(t, m0 === -1 && m1 === -1 && m2 === -1);
        continue;
      }
      if (count === 3) {
        const [P, Q2, R] = m as [number, number, number];
        out.push([t[0], P, R, f], [P, t[1], Q2, f], [R, Q2, t[2], f], [P, Q2, R, f]);
        continue;
      }
      // Turned so the split edges come first: one split on edge 0 (a-b), two on edges 0 and 1.
      const r = count === 1 ? (m[0]! >= 0 ? 0 : m[1]! >= 0 ? 1 : 2) : m[2]! < 0 ? 0 : m[0]! < 0 ? 1 : 2;
      const a = t[r]!, b = t[(r + 1) % 3]!, c = t[(r + 2) % 3]!;
      const P = m[r]!;
      if (count === 1) {
        out.push([a, P, c, f], [P, b, c, f]);
        continue;
      }
      const Q2 = m[(r + 1) % 3]!;
      out.push([P, b, Q2, f]);
      if (span(a, Q2) <= span(P, c)) out.push([a, P, Q2, f], [a, Q2, c, f]);
      else out.push([a, P, c, f], [P, Q2, c, f]);
    }
    return out;
  };
  // The zone's own edge is never split: the faces beyond it are the grid's (-3).
  const FROZEN = -3;
  for (let qd = 0; qd < Q; qd++) {
    if (!zone[qd]) continue;
    const k = (qd / S) | 0;
    const q = qd - k * S;
    const q1 = (q + 1) % S;
    const V = (kk: number, qq: number) => localOf(1 + kk * S + qq);
    if (!zone[qd - S]) setState(V(k, q), V(k, q1), FROZEN);
    if (!zone[qd + S]) setState(V(k + 1, q), V(k + 1, q1), FROZEN);
    if (!zone[k * S + ((q + S - 1) % S)]) setState(V(k, q), V(k + 1, q), FROZEN);
    if (!zone[k * S + q1]) setState(V(k, q1), V(k + 1, q1), FROZEN);
  }
  for (let round = 0; round < (full ? 8 : 4); round++) {
    let splits = 0;
    for (const t of tris) {
      if (!t[3]) continue;
      for (let i = 0; i < 3; i++) {
        const a = t[i]!, b = t[(i + 1) % 3]!;
        if (stateOf(a, b) !== -2) continue;
        const w = splitAt(a, b);
        setState(a, b, w);
        if (w >= 0) splits++;
      }
    }
    if (!splits) break;
    // A face split on any edge is split on its longest too (as Rivara's refinement does), and so
    // on across that edge: the faces keep their shape. Splitting only where the surface bends
    // would cut thinner and thinner slivers off a face along a crease that runs close by one of
    // its edges, and a sliver's face leans any way at all.
    const longest = new Int8Array(tris.length);
    const queue: number[] = [];
    tris.forEach((t, ti) => {
      let ll = -1;
      let marked = false;
      for (let i = 0; i < 3; i++) {
        const a = t[i]!, b = t[(i + 1) % 3]!;
        const l = length(a, b);
        if (l > ll) {
          ll = l;
          longest[ti] = i;
        }
        const [list, j] = entry(a, b);
        if (list[j + 2] === -1 || list[j + 2] === ti) list[j + 2] = ti;
        else list[j + 3] = ti;
        if (list[j + 1]! >= 0) marked = true;
      }
      if (marked) queue.push(ti);
    });
    while (queue.length) {
      const ti = queue.pop()!;
      const t = tris[ti]!;
      const li = longest[ti]!;
      const a = t[li]!, b = t[(li + 1) % 3]!;
      const [list, j] = entry(a, b);
      const st = list[j + 1]!;
      if (st >= 0 || st === FROZEN) continue;
      list[j + 1] = vertexAt(a, b, 0.5);
      const other = list[j + 2] === ti ? list[j + 3]! : list[j + 2]!;
      if (other >= 0) queue.push(other);
    }
    const kept: Tri[] = [];
    tris = retile(tris, (t) => kept.push(t)).concat(kept);
    // The edges split this round are gone; the faces either side are found again next round.
    for (const list of edges) {
      if (!list) continue;
      let w = 0;
      for (let i = 0; i < list.length; i += 4) {
        if (list[i + 1]! >= 0) continue;
        list[w] = list[i]!;
        list[w + 1] = list[i + 1]!;
        list[w + 2] = -1;
        list[w + 3] = -1;
        w += 4;
      }
      list.length = w;
    }
  }

  // The print rule, on the faces as split. The limit leans out no more than the rule allows, with
  // room to spare (`RAMP_SHARE`), but a face is a plane through three points of it, and a few
  // lean a little further: one past the rule gives up depth at one corner, of those whose every
  // face is here, as little as it takes. The corner is the one that takes the least: on a long thin
  // face the deepest corner may have to come up a long way where the one across from the long side
  // needs a hundredth, and a corner brought up far tips the faces round it past the rule in turn.
  // A twentieth of a degree to spare: the mesh is kept in single precision.
  const limz = -Math.cos(rad(RELIEF.slopeMin + 0.05));
  const faceUp = (t: Tri) => {
    const ax = posOf(t[0], 0), ay = posOf(t[0], 1), az = posOf(t[0], 2);
    const ux = posOf(t[1], 0) - ax, uy = posOf(t[1], 1) - ay, uz = posOf(t[1], 2) - az;
    const wx = posOf(t[2], 0) - ax, wy = posOf(t[2], 1) - ay, wz = posOf(t[2], 2) - az;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz);
    return l > 1e-12 ? (g.up * nz) / l : 0;
  };
  const free = (l: number) => at.id[l]! > N + 1 || inner[at.id[l]!] === 1;
  if (hold) {
    const touching: number[][] = at.id.map(() => []);
    tris.forEach((t, i) => {
      touching[t[0]]!.push(i);
      touching[t[1]]!.push(i);
      touching[t[2]]!.push(i);
    });
    let check = tris.map((_, i) => i);
    for (let pass = 0; pass < 40 && check.length; pass++) {
      const again = new Set<number>();
      for (const i of check) {
        const t = tris[i]!;
        if (faceUp(t) >= limz) continue;
        // Each corner that can give: how far it must come up to hold the face (by bisection; a
        // corner that cannot hold it even at the surface is passed over). The least is taken.
        let best = -1;
        let lift = Infinity;
        let to = 0;
        for (const l of [t[0], t[1], t[2]]) {
          if (!free(l) || at.cF[l]! <= 1e-9) continue;
          const was = at.cF[l]!;
          at.cF[l] = 0;
          if (faceUp(t) >= limz) {
            let lo = 0;
            let hi = was;
            for (let it = 0; it < 12; it++) {
              const mid = (lo + hi) / 2;
              at.cF[l] = mid;
              if (faceUp(t) >= limz) lo = mid;
              else hi = mid;
            }
            if (was - lo < lift) {
              lift = was - lo;
              best = l;
              to = lo;
            }
          }
          at.cF[l] = was;
        }
        if (best < 0) continue;
        at.cF[best] = to;
        for (const j of touching[best]!) again.add(j);
      }
      check = [...again];
    }
  }

  // The mesh: the grid's vertices (the ones the splits touch where they are now), then the new.
  const vp = new Float32Array(3 * next);
  vp.set(vp0.subarray(0, 3 * (N + 2)));
  const extra = new Float64Array(next - N - 2);
  for (let l = 0; l < at.id.length; l++) {
    const v = at.id[l]!;
    for (let i = 0; i < 3; i++) vp[3 * v + i] = posOf(l, i);
    if (v > N + 1) extra[v - N - 2] = at.cF[l]!;
    else if (at.cF[l]! < at.cP[l]! - 1e-12 && g.A[v - 1]! < 0) X[v - 1] = at.cF[l]! / -g.A[v - 1]!;
  }
  // The foot, the sides the patches leave alone, the patches' triangles, the neck's top.
  let inZone = 0;
  for (let qd = 0; qd < Q; qd++) inZone += zone[qd]!;
  const tv = new Uint32Array(3 * (2 * S + 2 * (Q - inZone) + tris.length));
  tv.set(tv0.subarray(0, 3 * S));
  let w = 3 * S;
  for (let qd = 0; qd < Q; qd++) {
    if (zone[qd]) continue;
    const k = (qd / S) | 0;
    const t = 3 * (S + 2 * S * k + 2 * (qd - k * S));
    for (let i = 0; i < 6; i++) tv[w++] = tv0[t + i]!;
  }
  for (const t of tris) {
    tv[w++] = at.id[t[0]]!;
    tv[w++] = at.id[t[1]]!;
    tv[w++] = at.id[t[2]]!;
  }
  tv.set(tv0.subarray(tv0.length - 3 * S), w);
  mesh.vertProperties = vp;
  mesh.triVerts = tv;
  return extra;
}

/* ------------------------------------------------------------------ the mesh */

/** The grid a pattern is cut into: rings up the outline, columns round it, each ring turned. */
interface Grid {
  n: number;
  S: number;
  s: Float64Array;
  r: Float64Array;
  z: Float64Array;
  nr: Float64Array;
  nz: Float64Array;
  /** Each ring's cut direction (unit, outward) and the deepest it may be cut, mm. */
  cr: Float64Array;
  cz: Float64Array;
  cap: Float64Array;
  /** Each ring's turn, radians. */
  turn: Float64Array;
  /** Each column's angle before the turn, radians, and its place across its repeat (0..1). */
  theta: Float64Array;
  u: Float64Array;
  /** Lattice: each ring's row (phi / step), or -1 outside the lattice. */
  row: Int32Array;
  /** Per vertex: how deep the pattern cuts at full share (0 or less, mm along the normal). */
  A: Float64Array;
  /** Split each quad along whichever diagonal joins the two corners cut most alike, so an edge
   *  that runs across the grid at a slant is followed by the mesh instead of stepping. */
  adaptive?: boolean;
  /** Its columns run straight up the body (no turn): `chamfer` can hold the print rule on them. */
  columnsUp?: boolean;
  /** Per vertex: how far it is moved round off its column onto a crease, radians, and whether it
   *  is on one (`tileGrid`'s `region`). */
  dth?: Float64Array;
  crease?: Uint8Array;
  /** Per vertex: how far it is moved up (+) or down the outline onto a crease, mm. */
  dsh?: Float64Array;
  /** Which way is up as it prints, along the outline's z: 1, or -1 on a body printed on its neck
   *  (`BodyBase` 'point'), where every print rule is judged the other way up. */
  up: 1 | -1;
}

function gridOf(outline: BodyOutline, L: Layout, at_: number[], turnOf: (s: number) => number, theta: number[], u: number[]): Grid {
  const n = at_.length;
  const S = theta.length;
  const g: Grid = {
    n,
    S,
    s: Float64Array.from(at_),
    r: new Float64Array(n),
    z: new Float64Array(n),
    nr: new Float64Array(n),
    nz: new Float64Array(n),
    cr: new Float64Array(n),
    cz: new Float64Array(n),
    cap: new Float64Array(n).fill(RELIEF.depthMax),
    turn: new Float64Array(n),
    theta: Float64Array.from(theta),
    u: Float64Array.from(u),
    row: new Int32Array(n).fill(-1),
    A: new Float64Array(n * S),
    up: outline.base === 'point' ? -1 : 1,
  };
  for (let k = 0; k < n; k++) {
    const p = pointAt(outline, L, at_[k]!);
    g.r[k] = p.r;
    g.z[k] = p.z;
    g.nr[k] = p.nr;
    g.nz[k] = p.nz;
    g.cr[k] = p.nr;
    g.cz[k] = p.nz;
    if (L.cut) {
      const c = L.cut;
      const i = indexAt(L.S, at_[k]!);
      const j = Math.min(i + 1, L.S.length - 1);
      const t = clamp((at_[k]! - L.S[i]!) / (L.S[j]! - L.S[i]! || 1), 0, 1);
      const x = c.cr[i]! + (c.cr[j]! - c.cr[i]!) * t;
      const y = c.cz[i]! + (c.cz[j]! - c.cz[i]!) * t;
      const l = Math.hypot(x, y) || 1;
      g.cr[k] = x / l;
      g.cz[k] = y / l;
      g.cap[k] = c.cap[i]! + (c.cap[j]! - c.cap[i]!) * t;
    }
    g.turn[k] = turnOf(at_[k]!);
  }
  // The two ends sit exactly on the outline's ends: the foot's edge on the bed, the neck's top.
  const P = outline.outer;
  g.r[0] = P[0]!.r;
  g.z[0] = 0;
  g.r[n - 1] = P[P.length - 1]!.r;
  g.z[n - 1] = P[P.length - 1]!.z;
  return g;
}

/** Ribs: columns from the profile, rings every ds, turned along the twist or the zigzag. */
function ribGrid(outline: BodyOutline, L: Layout, plan: ReliefPlan, o: ReliefOptions, full: boolean): Grid {
  const pattern = plan.pattern as RibPattern;
  const N = plan.count;
  const R = outline.maxR;
  const prof = profileOf(pattern, o);
  const tol = RELIEF.profileTol[full ? 0 : 1];
  let cols = columnsOf(prof, (TAU * R) / N, plan.depth, tol);
  const ds0 = RELIEF.ds[full ? 0 : 1];
  const budget = full ? RELIEF.trianglesFull : RELIEF.trianglesCoarse;
  const I = inverseRadius(outline, L);
  const Itop = I[I.length - 1]!;

  // The turn and the rings the turn needs.
  let turnOf: (s: number) => number;
  let must: number[] = [];
  if (RIBS[pattern].zigzag) {
    // Legs of equal arc length, each a loxodrome leaning zigzagLean, the other way each leg.
    const legs = Math.max(2, Math.round(L.span / 16));
    const len = L.span / legs;
    must = Array.from({ length: legs + 1 }, (_, i) => L.foot0 + i * len);
    const lean = RELIEF.zigzagLean;
    // phi at each kink, then within a leg along the loxodrome.
    const kinkPhi = [0];
    for (let i = 0; i < legs; i++) kinkPhi.push(kinkPhi[i]! + (i % 2 ? -1 : 1) * lean * (at(L, I, must[i + 1]!) - at(L, I, must[i]!)));
    turnOf = (s) => {
      const c = clamp(s, L.foot0, L.neck0);
      const i = Math.min(legs - 1, Math.floor((c - L.foot0) / len));
      return kinkPhi[i]! + (i % 2 ? -1 : 1) * lean * (at(L, I, c) - at(L, I, must[i]!));
    };
  } else {
    const lean = Itop > 0 ? rad(plan.twist) / Itop : 0;
    turnOf = (s) => lean * at(L, I, clamp(s, L.foot0, L.neck0));
  }
  let ds = ds0;
  let at_ = stations(outline, L, ds, RELIEF.tol[full ? 0 : 1], must);
  // Over budget: rings further apart first (the ribs run along the columns), then a looser fit.
  for (let it = 0; it < 30 && 2 * at_.length * N * cols.u.length > budget; it++) {
    if (ds < 2.2 * ds0) ds *= 1.15;
    else cols = columnsOf(prof, (TAU * R) / N, plan.depth, (tol * 1.4 ** (it + 1)));
    at_ = stations(outline, L, ds, RELIEF.tol[full ? 0 : 1], must);
  }
  const theta: number[] = [];
  const u: number[] = [];
  for (let rep = 0; rep < N; rep++)
    for (const c of cols.u) {
      theta.push((TAU * (rep + c)) / N);
      u.push(c);
    }
  const g = gridOf(outline, L, at_, turnOf, theta, u);
  // The cut: the profile at the column, the ring's share of the depth.
  const pitchR = (TAU * R) / N;
  const ends = narrowEnds(outline, L);
  for (let k = 0; k < g.n; k++) {
    const env = envAt(L, g.s[k]!) * ends(g.s[k]!);
    if (env <= 0) continue;
    const pitch = (TAU * g.r[k]!) / N;
    const fit = Math.min(1, pitch / (RELIEF.pitchFull * pitchR)) * smooth((pitch - RELIEF.pitchMin) / RELIEF.pitchBlend);
    const D = plan.depth * env * fit;
    if (D <= 0) continue;
    for (let q = 0; q < g.S; q++) g.A[k * g.S + q] = -D * cols.d[q % cols.u.length]!;
  }
  return g;
}

/** Knit: a row is this share of a stitch's width tall. */
const KNIT_ROW = 0.82;

/**
 * How raised a knit stitch is at (x, y), 0 (the floor between) to 1, and which leaf it is (-1 the
 * floor): x across the stitch from its crease (-0.5..0.5 of its width), y up from the row's lower
 * edge (in stitch widths). A stitch is two leaves leaning out from a point at the bottom middle, a
 * V; the leaves of the row above hang a little over its top, as knitting does. Each leaf is a
 * pillow whose shoulder has a finite slope, so its outline is a curve the mesh can follow.
 */
function knitLeaf(x: number, y: number): { h: number; id: number } {
  let best = 0;
  let id = -1;
  const lean = 0.36; // the leaves' tilt from upright, radians
  const cs = Math.cos(lean), sn = Math.sin(lean);
  for (const row of [-1, 0, 1]) {
    const yy = y - row * KNIT_ROW;
    for (const side of [-1, 1]) {
      // Each leaf stays on its own side of the crease.
      if (side * x < 0) continue;
      // The leaf's centre, its long axis tilted out at the top.
      const dx = x - side * 0.25;
      const dy = yy - 0.47;
      const along = dy * cs - side * dx * sn;
      const across = dx * cs + side * dy * sn;
      // A fat oval, round over its top, its lower end drawn out into a long gentle point (that
      // end faces down on the lower half of the ball).
      const ax = 0.27;
      const ay = along >= 0 ? 0.5 : 0.62;
      const rho2 = (across / ax) ** 2 + (along / ay) ** 2;
      if (rho2 >= 1) continue;
      const t = Math.min(1, (1 - Math.sqrt(rho2)) / KNIT_SHOULDER);
      let lift = Math.sin((Math.PI / 2) * t) * (1 - 0.18 * rho2);
      if (along < 0) lift *= 1 - 0.35 * Math.min(1, -along / ay);
      if (lift > best) {
        best = lift;
        id = 2 * (row + 1) + (side > 0 ? 1 : 0);
      }
    }
  }
  return { h: best, id };
}

/** Knit: the outer share of a leaf's radius its shoulder falls over. */
const KNIT_SHOULDER = 0.3;

/**
 * A tiled pattern: `N` tiles round the body, rows of tiles `aspect` times as tall as they are wide,
 * so they shrink with the body into both ends; whole rows between the span's ends. `at(u, v)` is
 * the cut at (u across a tile, v up it, both 0..1), 0 the crest to 1 the floor. A ring at every
 * row's edge, `per` columns a tile.
 *
 * `region(u, v)`, when given, names the part of the tile a point is in (a leaf, the floor). Where
 * a ring crosses from one part into another, the nearest point of the ring moves round onto the
 * crossing, so every crease between parts is a line of the mesh, and each quad is split along it.
 */
function tileGrid(outline: BodyOutline, L: Layout, plan: ReliefPlan, full: boolean, at01: (u: number, v: number) => number, aspect: number, per: number, ds0: number, region?: (u: number, v: number) => number): Grid {
  const N = plan.count;
  const R = outline.maxR;
  const I = inverseRadius(outline, L);
  const Itop = I[I.length - 1]!;
  // A row is `aspect` tile widths tall, a tile 2 pi r / N wide: dW = N ds / (2 pi aspect r).
  const rows = Math.max(2, Math.round((N / (TAU * aspect)) * Itop));
  const Wof = (s: number) => (at(L, I, clamp(s, L.foot0, L.neck0)) / Itop) * rows;
  const edges: number[] = [];
  for (let j = 0, i = 0; j <= rows; j++) {
    const want = (j / rows) * Itop;
    while (i < I.length - 2 && I[i + 1]! < want) i++;
    const t = (want - I[i]!) / (I[i + 1]! - I[i]! || 1);
    edges.push(clamp(L.S[i]! + clamp(t, 0, 1) * (L.S[i + 1]! - L.S[i]!), L.foot0, L.neck0));
  }
  let ds = ds0;
  let at_ = stations(outline, L, ds, RELIEF.tol[full ? 0 : 1], edges);
  const budget = full ? RELIEF.trianglesFull : RELIEF.trianglesCoarse;
  for (let it = 0; it < 20 && 2 * at_.length * N * per > budget; it++) {
    ds *= 1.12;
    at_ = stations(outline, L, ds, RELIEF.tol[full ? 0 : 1], edges);
  }
  const theta: number[] = [];
  const u: number[] = [];
  for (let q = 0; q < N * per; q++) {
    theta.push((TAU * q) / (N * per));
    u.push((q % per) / per);
  }
  const g = gridOf(outline, L, at_, () => 0, theta, u);
  const ends = narrowEnds(outline, L);
  const dth = region ? new Float64Array(g.n * g.S) : null;
  const crease = region ? new Uint8Array(g.n * g.S) : null;
  const fine = per * 12;
  const moved = new Float64Array(per + 1);
  for (let k = 0; k < g.n; k++) {
    const share = envAt(L, g.s[k]!) * ends(g.s[k]!) * Math.min(1, g.r[k]! / R);
    if (share <= 0) continue;
    const w = Wof(g.s[k]!);
    const v = w - Math.floor(w);
    const D = plan.depth * share;
    for (let q = 0; q < g.S; q++) g.A[k * g.S + q] = -D * clamp(at01(g.u[q]!, v), 0, 1);
    if (!region || !dth || !crease) continue;
    // Where this ring crosses a crease, once for a tile: every tile is the same.
    moved.fill(NaN);
    let was = region(0, v);
    for (let i = 1; i <= fine; i++) {
      const id = region(i / fine, v);
      if (id === was) continue;
      let lo = (i - 1) / fine;
      let hi = i / fine;
      for (let it = 0; it < 14; it++) {
        const mid = (lo + hi) / 2;
        if (region(mid, v) === was) lo = mid;
        else hi = mid;
      }
      was = id;
      const x = (lo + hi) / 2;
      const j = Math.round(x * per);
      const du = x - j / per;
      // A column already on the line, one already moved, or one that would come too near its
      // moved neighbour.
      if (Math.abs(du) < 1e-4 / per || !Number.isNaN(moved[j]!)) continue;
      const left = j > 0 ? moved[j - 1]! : NaN;
      const right = j < per ? moved[j + 1]! : NaN;
      if ((!Number.isNaN(left) && 1 / per + du - left < 0.2 / per) || (!Number.isNaN(right) && 1 / per + right - du < 0.2 / per)) continue;
      moved[j] = du;
    }
    for (let j = 0; j <= per; j++) {
      const du = moved[j]!;
      if (Number.isNaN(du)) continue;
      for (let rep = 0; rep < N; rep++) {
        const e = k * g.S + mod(rep * per + j, g.S);
        dth[e] = (du * TAU) / N;
        crease[e] = 1;
        g.A[e] = -D * clamp(at01(j / per + du, v), 0, 1);
      }
    }
  }
  if (region && dth && crease) {
    // Then up each column: where it crosses a crease between two rings, the nearer of the two
    // points moves up or down the outline onto it (if neither is moved already), for the creases
    // that run round more than up.
    const dsh = new Float64Array(g.n * g.S);
    const shareOf = (k: number) => envAt(L, g.s[k]!) * ends(g.s[k]!) * Math.min(1, g.r[k]! / R);
    for (let k = 0; k + 1 < g.n; k++) {
      const s0 = g.s[k]!, s1 = g.s[k + 1]!;
      if (shareOf(k) <= 0 || shareOf(k + 1) <= 0 || s1 - s0 < 1e-6) continue;
      // A point moves along its ring's tangent: where the outline turns between two rings (a
      // waist, a tier's crease) that leaves it, and a face round it can turn inside out.
      // Nor between two rings closer than a quarter of a millimetre: a point moved there leaves a
      // sliver that the cut can turn over, for nothing a print would show.
      if (Math.abs(Math.atan2(g.nr[k + 1]!, -g.nz[k + 1]!) - Math.atan2(g.nr[k]!, -g.nz[k]!)) > 0.05 || s1 - s0 < 0.25) continue;
      for (let j = 0; j < per; j++) {
        const e0 = k * g.S + j, e1 = e0 + g.S;
        if (crease[e0] && crease[e1]) continue;
        const uj = j / per;
        const regionAt = (s: number) => {
          const w = Wof(s);
          return region(uj, w - Math.floor(w));
        };
        const a = regionAt(s0);
        if (regionAt(s1) === a) continue;
        let lo = s0, hi = s1;
        for (let it = 0; it < 14; it++) {
          const mid = (lo + hi) / 2;
          if (regionAt(mid) === a) lo = mid;
          else hi = mid;
        }
        const x = (lo + hi) / 2;
        const near = x - s0 <= s1 - x ? k : k + 1;
        const e = near * g.S + j;
        const d = x - g.s[near]!;
        if (crease[e] || Math.abs(d) > 0.45 * (s1 - s0) || Math.abs(d) < 1e-6) continue;
        // Nor where it would turn a face round it over: each quad round the point stays convex,
        // with the points already moved where they are.
        const th0 = g.theta[j]!;
        const corner = (kk: number, qq: number): [number, number] => {
          const qm = mod(qq, g.S);
          const f = kk * g.S + qm;
          return [wrapPi(g.theta[qm]! + dth[f]! - th0) * g.r[near]!, g.s[kk]! + (f === e ? d : dsh[f]!)];
        };
        let convex = true;
        for (let kk = Math.max(0, near - 1); kk <= Math.min(g.n - 2, near) && convex; kk++)
          for (let qq = j - 1; qq <= j && convex; qq++) {
            const quad = [corner(kk, qq), corner(kk, qq + 1), corner(kk + 1, qq + 1), corner(kk + 1, qq)];
            for (let i = 0; i < 4; i++) {
              const a = quad[i]!, b = quad[(i + 1) % 4]!, c = quad[(i + 2) % 4]!;
              if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) <= 1e-9) convex = false;
            }
          }
        if (!convex) continue;
        const w = Wof(x);
        const cut = clamp(at01(uj, w - Math.floor(w)), 0, 1);
        const D = plan.depth * shareOf(near);
        for (let rep = 0; rep < N; rep++) {
          const f = near * g.S + rep * per + j;
          dsh[f] = d;
          crease[f] = 1;
          g.A[f] = -D * cut;
        }
      }
    }
    g.dth = dth;
    g.dsh = dsh;
    g.crease = crease;
  }
  return g;
}

/** Knit: columns of V stitches. */
function knitGrid(outline: BodyOutline, L: Layout, plan: ReliefPlan, full: boolean): Grid {
  const g = tileGrid(outline, L, plan, full, (u, v) => 1 - knitLeaf(u - 0.5, v * KNIT_ROW).h, KNIT_ROW, full ? 24 : 10, full ? 0.4 : 1, (u, v) => knitLeaf(u - 0.5, v * KNIT_ROW).id);
  g.adaptive = true;
  g.columnsUp = true;
  return g;
}

/** Diamonds: how tall a diamond is against its width, and the mesh's columns (and rings) across
 *  one, full / coarse (even, so the point and the corners are mesh points). */
const DIAMOND = { aspect: 1.2, per: [16, 8] as const };

/** A diamond's cut at (u, v) across a tile (0..1 each): a four-sided pyramid with its point at the
 *  crest in the tile's middle, and the quarter pyramids of the next rows at its corners. 0 at a
 *  point, 1 down in the grooves between. */
const pyramid = (u: number, v: number) => clamp(2 * Math.min(Math.abs(u - 0.5) + Math.abs(v - 0.5), Math.min(u, 1 - u) + Math.min(v, 1 - v)), 0, 1);

/**
 * Diamonds: deep four-sided pyramids in staggered rows, a diamond `DIAMOND.aspect` times as tall
 * as it is wide, so they shrink with the body into both ends and keep their shape. The columns
 * run straight up and a ring is laid at every `1 / per` of a row, so a pyramid's ridges (across
 * and up the middle) are mesh lines and its grooves run exactly along the quads' diagonals, each
 * quad split along the one in the groove: every edge is crisp. Where the pattern has gone out
 * (round a sharp bend) the outline's own rings are kept too, for its shape.
 */
function diamondGrid(outline: BodyOutline, L: Layout, plan: ReliefPlan, full: boolean): Grid {
  const N = plan.count;
  const R = outline.maxR;
  const per = DIAMOND.per[full ? 0 : 1];
  const I = inverseRadius(outline, L);
  const Itop = I[I.length - 1]!;
  const rows = Math.max(2, Math.round((N / (TAU * DIAMOND.aspect)) * Itop));
  const steps = rows * per;
  const aligned: number[] = [];
  for (let j = 0, i = 0; j <= steps; j++) {
    const want = (j / steps) * Itop;
    while (i < I.length - 2 && I[i + 1]! < want) i++;
    const t = (want - I[i]!) / (I[i + 1]! - I[i]! || 1);
    aligned.push(clamp(L.S[i]! + clamp(t, 0, 1) * (L.S[i + 1]! - L.S[i]!), L.foot0, L.neck0));
  }
  const own = stations(outline, L, RELIEF.ds[full ? 0 : 1], RELIEF.tol[full ? 0 : 1]).filter((s) => s > L.neck0 + 1e-6 || envAt(L, s) < 0.02);
  const pinned = new Set(aligned);
  const at_: number[] = [];
  for (const v of [...aligned, ...own].sort((a, b) => a - b)) {
    const last = at_[at_.length - 1];
    if (last !== undefined && v - last < 0.05) {
      if (pinned.has(v) && !pinned.has(last)) at_[at_.length - 1] = v;
      continue;
    }
    at_.push(v);
  }
  if (at_[0]! > 0) at_.unshift(0);
  if (at_[at_.length - 1]! < L.total) at_.push(L.total);
  const theta: number[] = [];
  const u: number[] = [];
  for (let q = 0; q < N * per; q++) {
    theta.push((TAU * q) / (N * per));
    u.push((q % per) / per);
  }
  const g = gridOf(outline, L, at_, () => 0, theta, u);
  const crease = new Uint8Array(g.n * g.S);
  for (let k = 0; k < g.n; k++) {
    const share = envAt(L, g.s[k]!) * Math.min(1, g.r[k]! / R);
    if (share <= 0) continue;
    const w = (at(L, I, clamp(g.s[k]!, L.foot0, L.neck0)) / Itop) * rows;
    // On an aligned ring, exactly a step of the row.
    const f = w - Math.floor(w);
    const v = pinned.has(g.s[k]!) ? Math.round(f * per) / per : f;
    const D = plan.depth * share;
    for (let q = 0; q < g.S; q++) {
      const c = pyramid(g.u[q]!, v);
      g.A[k * g.S + q] = -D * c;
      // Down in a groove: the quads either side split along it (`shellOf`), whichever way it runs.
      if (c > 1 - 1e-9) crease[k * g.S + q] = 1;
    }
  }
  g.crease = crease;
  g.adaptive = true;
  return g;
}

/** Lattice: the staggered loxodrome lattice inside the span, the outline's own rings outside. */
function latticeGrid(outline: BodyOutline, L: Layout, plan: ReliefPlan, full: boolean): Grid {
  const pattern = plan.pattern as Exclude<LatticePattern, 'diamonds'>;
  const D = LATTICE[pattern];
  const budget = full ? RELIEF.trianglesFull : RELIEF.trianglesCoarse;
  const N = plan.count;
  let per = D.per[full ? 0 : 1];
  for (;;) {
    const S = N * per;
    const step = Math.PI / S;
    const phi = latticeTurn(outline, L, D.lean, D.rows ? per * step : step);
    const rows = latticeStations(L, phi, step);
    const top = rows[rows.length - 1]!;
    const own = stations(outline, L, RELIEF.ds[full ? 0 : 1], RELIEF.tol[full ? 0 : 1]);
    const lo = rows[0]!;
    const gapLo = Math.max(0.05, 0.5 * (rows[1]! - lo));
    const gapHi = Math.max(0.05, 0.5 * (top - rows[rows.length - 2]!));
    const at_ = [...own.filter((s) => s < lo - gapLo), ...rows, ...own.filter((s) => s > top + gapHi)];
    if (at_[0] !== 0) at_.unshift(0);
    if (2 * at_.length * S > budget && per > 4) {
      per -= 2;
      continue;
    }
    const theta: number[] = [];
    const u: number[] = [];
    for (let q = 0; q < S; q++) {
      theta.push((TAU * q) / S);
      u.push((q % per) / per);
    }
    const g = gridOf(outline, L, at_, (s) => at(L, phi, clamp(s, L.foot0, L.neck0)), theta, u);
    for (let k = 0; k < g.n; k++) {
      const s = g.s[k]!;
      if (s < L.foot0 - 1e-9 || s > L.neck0 + 1e-9) continue;
      const v = at(L, phi, s) / step;
      const j = Math.round(v);
      if (Math.abs(v - j) < 1e-6) g.row[k] = j;
    }
    latticeCut(g, outline, L, plan, per);
    return g;
  }
}

/** The lattice patterns' cut, at full share, into g.A. */
function latticeCut(g: Grid, outline: BodyOutline, L: Layout, plan: ReliefPlan, per: number): void {
  const pattern = plan.pattern as Exclude<LatticePattern, 'diamonds'>;
  const { n, S } = g;
  const R = outline.maxR;
  let J = -1;
  for (let k = 0; k < n; k++) J = Math.max(J, g.row[k]!);
  const ringOfJ = new Int32Array(J + 1).fill(-1);
  for (let k = 0; k < n; k++) if (g.row[k]! >= 0) ringOfJ[g.row[k]!] = k;
  const share = (k: number) => envAt(L, g.s[k]!) * Math.min(1, g.r[k]! / R);

  // A vertex's place in its cell, in lattice steps along each helix family: q % per across one,
  // (q + j) % per across the other. The cells' edges are lattice lines, so they stay sharp.
  const tiled = (cut: (a: number, b: number) => number) => {
    for (let k = 0; k < n; k++) {
      const j = g.row[k]!;
      if (j < 0) continue;
      const Dk = plan.depth * share(k);
      for (let q = 0; q < S; q++) g.A[k * S + q] = -Dk * cut(q % per, mod(q + j, per));
    }
  };
  const steps = (x: number) => Math.max(1, Math.round((x * per) / LATTICE[pattern].per[0]));
  if (pattern === 'quilted') {
    // Two families of channels along the lattice's helices, a flat floor between walls one step wide.
    const fl = steps(CHANNEL_FLOOR);
    const chan = (x: number) => (x >= 1 && x <= 1 + fl ? 1 : 0);
    tiled((a, b) => Math.max(chan(a), chan(b)));
    return;
  }
  if (pattern === 'honeycomb') {
    // Ridges at the crest along both families, a pocket in every cell between them, walls one step,
    // and a low pyramid standing in each pocket.
    const top = steps(RIDGE_TOP);
    const half = (per + top + 1) / 2;
    tiled((a, b) => {
      if (a <= top || b <= top) return 0;
      const m = Math.max(Math.abs(a - half), Math.abs(b - half)) / Math.max(1, half - top - 1);
      return 1 - 0.42 * Math.max(0, 1 - m);
    });
    return;
  }
  // Facets: planes on the big lattice, a cell `per` columns wide and `per` rings tall.
  // A big triangle's corner (a, b), in cells along the two helix families, is lattice row
  // per (b - a) and column per a.
  type P3 = { x: number; y: number; z: number };
  const pos = (j: number, q: number, h: number, out: P3) => {
    const k = ringOfJ[j]!;
    const th = g.theta[mod(q, S)]! + g.turn[k]!;
    const r = g.r[k]! + h * g.nr[k]!;
    out.x = r * Math.cos(th);
    out.y = r * Math.sin(th);
    out.z = g.z[k]! + h * g.nz[k]!;
  };
  const a3: P3 = { x: 0, y: 0, z: 0 };
  const b3: P3 = { x: 0, y: 0, z: 0 };
  const c3: P3 = { x: 0, y: 0, z: 0 };
  const pl = { mx: 0, my: 0, mz: 0, px: 0, py: 0, pz: 0 };
  const planeOf = (ca: number, cb: number, up: boolean): boolean => {
    const corners: [number, number][] = up ? [[ca, cb], [ca + 1, cb + 1], [ca, cb + 1]] : [[ca, cb], [ca + 1, cb], [ca + 1, cb + 1]];
    const P = [a3, b3, c3];
    for (let c = 0; c < 3; c++) {
      const [A0, B0] = corners[c]!;
      const j = per * (B0 - A0);
      if (j < 0 || j > J || ringOfJ[j]! < 0) return false;
      pos(j, per * A0, 0, P[c]!);
    }
    const ux = b3.x - a3.x, uy = b3.y - a3.y, uz = b3.z - a3.z;
    const vx = c3.x - a3.x, vy = c3.y - a3.y, vz = c3.z - a3.z;
    pl.mx = uy * vz - uz * vy;
    pl.my = uz * vx - ux * vz;
    pl.mz = ux * vy - uy * vx;
    pl.px = a3.x;
    pl.py = a3.y;
    pl.pz = a3.z;
    return true;
  };
  for (let k = 0; k < n; k++) {
    const j = g.row[k]!;
    if (j < 0) continue;
    const env = envAt(L, g.s[k]!);
    if (env <= 0) continue;
    for (let q = 0; q < S; q++) {
      const th = g.theta[q]! + g.turn[k]!;
      const c = Math.cos(th), s = Math.sin(th);
      const px = g.r[k]! * c, py = g.r[k]! * s, pz = g.z[k]!;
      const nx = g.cr[k]! * c, ny = g.cr[k]! * s, nz = g.cz[k]!;
      const a = q / per;
      const b = (q + j) / per;
      const ia = Math.floor(a);
      const ib = Math.floor(b);
      const fa = q - ia * per;
      const fb = q + j - ib * per;
      // Every big triangle the vertex is in: the highest wins, so a step's wall lies in the lower
      // triangle's first lattice step.
      let best = -Infinity;
      for (const da of fa === 0 ? [0, -1] : [0])
        for (const db of fb === 0 ? [0, -1] : [0])
          for (const up of [true, false]) {
            const ua = fa - da * per;
            const ub = fb - db * per;
            if (up ? ub < ua : ua < ub) continue;
            if (!planeOf(ia + da, ib + db, up)) continue;
            const dn = pl.mx * nx + pl.my * ny + pl.mz * nz;
            if (Math.abs(dn) < 1e-12) continue;
            const d = (pl.mx * (pl.px - px) + pl.my * (pl.py - py) + pl.mz * (pl.pz - pz)) / dn;
            if (d > best) best = d;
          }
      g.A[k * S + q] = Number.isFinite(best) ? env * Math.min(0, Math.max(best, -RELIEF.depthMax)) : 0;
    }
  }
}

/**
 * The body's outside with the relief cut into it, as one closed mesh (`solidFromMesh` makes the
 * solid; subtract `reliefCavity` for the body). For `smooth`, the plain turned outside.
 */
export function reliefMesh(outline: BodyOutline, o: ReliefOptions, resolution: 'coarse' | 'full' = 'full'): { mesh: ReliefShell; plan: ReliefPlan; report: ReliefReport } {
  // The cage's outside is the turned outline: `cageCutter` cuts its openings through the wall.
  if (o.pattern === 'cage') return { ...reliefMesh(outline, { pattern: 'smooth' }, resolution), plan: reliefPlan(outline, o) };
  const t0 = performance.now();
  const plan = reliefPlan(outline, o);
  const L = layout(outline, plan.depth);
  if (plan.reach.in > 0) L.cut = cutDirections(L, plan.reach.in);
  const full = resolution === 'full';
  let g: Grid;
  if (plan.pattern === 'smooth' || plan.depth <= 0) {
    // A turned outside, as finely as the body's own.
    const at_ = stations(outline, L, full ? 0.5 : 1.2, RELIEF.tol[full ? 0 : 1]);
    const S = full ? 160 : 64;
    g = gridOf(outline, L, at_, () => 0, Array.from({ length: S }, (_, q) => (TAU * q) / S), new Array(S).fill(0));
  } else if (FAMILY[plan.pattern] === 'ribs') g = ribGrid(outline, L, plan, o, full);
  else if (FAMILY[plan.pattern] === 'knit') g = knitGrid(outline, L, plan, full);
  else if (plan.pattern === 'diamonds') g = diamondGrid(outline, L, plan, full);
  else g = latticeGrid(outline, L, plan, full);
  capRings(g);
  const mesh = shellOf(g, outline);
  const X = new Float64Array(g.n * g.S).fill(1);
  place(mesh, g, X);
  if (volumeOf(mesh.vertProperties, mesh.triVerts) < 0) flip(mesh.triVerts);
  const boxes = o.mask?.filter((m) => !m.patch) ?? [];
  const patches = o.mask?.filter((m) => m.patch) ?? [];
  if (boxes.length) {
    const up = maskUp(plan.depth);
    for (let k = 0; k < g.n; k++)
      for (let q = 0; q < g.S; q++) X[k * g.S + q] = maskAt(boxes, g.s[k]!, g.theta[q]! + g.turn[k]!, g.r[k]!, up);
  }
  if (o.fade !== false && plan.pattern !== 'smooth') {
    if (g.columnsUp) chamfer(g, X);
    downFade(g, X);
  }
  place(mesh, g, X);
  if (o.fade !== false && plan.pattern !== 'smooth') {
    holdByRing(mesh, g, X);
    holdUnfolded(mesh, g, X);
    holdTheRule(mesh, g, X);
  }
  // The smooth patches last, into the pattern as it is held, so beyond their ramps the body is
  // the one without them.
  const extra = patches.length && plan.depth > 0 ? carvePatches(mesh, g, X, patches, plan.depth, full, o.fade !== false) : undefined;
  const report = reportOf(mesh, g, X, extra);
  report.ms = performance.now() - t0;
  return { mesh, plan, report };
}

/** Each ring no deeper than its cap (`cutDirections`): the whole ring's cut scaled, so the
 *  pattern keeps its shape, only shallower where the outline bends. */
function capRings(g: Grid): void {
  const { n, S } = g;
  for (let k = 0; k < n; k++) {
    let deep = 0;
    for (let q = 0; q < S; q++) deep = Math.max(deep, -g.A[k * S + q]!);
    if (deep <= g.cap[k]! + 1e-9) continue;
    const f = g.cap[k]! / deep;
    for (let q = 0; q < S; q++) g.A[k * S + q] = g.A[k * S + q]! * f;
  }
}

/** The closed mesh of a grid: the foot's centre, the rings, the neck top's centre. */
function shellOf(g: Grid, outline: BodyOutline): ReliefShell {
  const { n, S } = g;
  const vp = new Float32Array((n * S + 2) * 3);
  const last = 1 + n * S;
  vp[last * 3 + 2] = outline.height;
  const tri = new Uint32Array((2 * (n - 1) * S + 2 * S) * 3);
  let t = 0;
  const put = (a: number, b: number, c: number) => {
    tri[t++] = a;
    tri[t++] = b;
    tri[t++] = c;
  };
  const V = (k: number, q: number) => 1 + k * S + (q % S);
  // Wound outward: the foot looks down, the sides out, the top up (theta rises counter-clockwise).
  for (let q = 0; q < S; q++) put(0, V(0, q + 1), V(0, q));
  for (let k = 0; k < n - 1; k++) {
    // Turning up: ring k + 1's vertex q sits past ring k's, so the short diagonal of each quad is
    // (k, q + 1)-(k + 1, q).
    const lean = g.turn[k + 1]! - g.turn[k]! > 1e-12;
    for (let q = 0; q < S; q++) {
      const a = k * S + q, b = k * S + ((q + 1) % S), c = (k + 1) * S + ((q + 1) % S), d = (k + 1) * S + q;
      const cr = g.crease;
      const bd = cr && cr[a]! && cr[c]! ? false : cr && cr[b]! && cr[d]! ? true : g.adaptive ? Math.abs(g.A[b]! - g.A[d]!) < Math.abs(g.A[a]! - g.A[c]!) - 1e-9 : lean;
      if (bd) {
        put(V(k, q), V(k, q + 1), V(k + 1, q));
        put(V(k, q + 1), V(k + 1, q + 1), V(k + 1, q));
      } else {
        put(V(k, q), V(k, q + 1), V(k + 1, q + 1));
        put(V(k, q), V(k + 1, q + 1), V(k + 1, q));
      }
    }
  }
  for (let q = 0; q < S; q++) put(V(n - 1, q), V(n - 1, q + 1), last);
  return { numProp: 3, vertProperties: vp, triVerts: tri, rings: n, columns: S, s: g.s };
}

/** The signed volume of a closed mesh; negative when it is wound inward. */
function volumeOf(vp: Float32Array, tri: Uint32Array): number {
  let v = 0;
  for (let i = 0; i < tri.length; i += 3) {
    const a = tri[i]! * 3, b = tri[i + 1]! * 3, c = tri[i + 2]! * 3;
    v += vp[a]! * (vp[b + 1]! * vp[c + 2]! - vp[b + 2]! * vp[c + 1]!) - vp[a + 1]! * (vp[b]! * vp[c + 2]! - vp[b + 2]! * vp[c]!) + vp[a + 2]! * (vp[b]! * vp[c + 1]! - vp[b + 1]! * vp[c]!);
  }
  return v / 6;
}

/** Turn every face over. */
function flip(tri: Uint32Array): void {
  for (let i = 0; i < tri.length; i += 3) {
    const x = tri[i + 1]!;
    tri[i + 1] = tri[i + 2]!;
    tri[i + 2] = x;
  }
}

/** Every vertex where its share X of the cut puts it. */
function place(mesh: ReliefShell, g: Grid, X: Float64Array, only?: Iterable<number>): void {
  const vp = mesh.vertProperties;
  const S = g.S;
  const one = (e: number) => {
    const k = (e / S) | 0;
    const q = e - k * S;
    const d = X[e]! * g.A[e]!;
    const th = g.theta[q]! + g.turn[k]! + (g.dth ? g.dth[e]! : 0);
    // Moved along the outline: along its tangent (up the outline is (-nz, nr)).
    const sh = g.dsh ? g.dsh[e]! : 0;
    const ro = g.r[k]! - sh * g.nz[k]! + d * g.cr[k]!;
    const v = (1 + e) * 3;
    vp[v] = ro * Math.cos(th);
    vp[v + 1] = ro * Math.sin(th);
    vp[v + 2] = g.z[k]! + sh * g.nr[k]! + d * g.cz[k]!;
  };
  if (only) for (const e of only) one(e);
  else for (let e = 0; e < g.n * S; e++) one(e);
}

/** A face's unit normal's z, from the mesh as placed. */
function faceZ(vp: Float32Array, tv: Uint32Array, t: number): { nz: number; area: number } {
  const a = tv[3 * t]! * 3, b = tv[3 * t + 1]! * 3, c = tv[3 * t + 2]! * 3;
  const ux = vp[b]! - vp[a]!, uy = vp[b + 1]! - vp[a + 1]!, uz = vp[b + 2]! - vp[a + 2]!;
  const vx = vp[c]! - vp[a]!, vy = vp[c + 1]! - vp[a + 1]!, vz = vp[c + 2]! - vp[a + 2]!;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  return { nz: l > 1e-12 ? nz / l : 0, area: 0.5 * l };
}

/**
 * A designed fade where the body faces down: on each ring, how far the pattern steps out going up
 * (its steepest rise towards the crest per mm of arc, at full share) against how far a face may
 * lean out there and still be steeper than the print rule, given the outline's own slope. The
 * ring keeps that share of the pattern, changing by at most 1 over `fadeRun` mm, so the pattern
 * gives way in a smooth band over the foot rather than ring by ring. Ribs that run up the body
 * step nowhere and keep everything. `holdTheRule` then catches what a ring's share cannot see.
 */
function downFade(g: Grid, X: Float64Array): void {
  const { n, S } = g;
  const c = Math.cos(rad(RELIEF.slopeMin));
  const share = new Float64Array(n).fill(1);
  for (let k = 0; k < n - 1; k++) {
    // As it prints: on a body printed on its neck, up is down the outline.
    const nz = g.up * g.nz[k]!;
    if (nz >= -1e-6) continue;
    const ds = g.s[k + 1]! - g.s[k]!;
    if (ds <= 1e-9) continue;
    let rise = 0;
    for (let q = 0; q < S; q++) rise = Math.max(rise, (g.up * (g.A[(k + 1) * S + q]! - g.A[k * S + q]!)) / ds);
    if (rise <= 1e-9) continue;
    // The steepest lean out (as a slope against the outline) that keeps (nz - t nr) / |.| >= -c.
    const nr = g.nr[k]!;
    let lo = 0;
    let hi = 20;
    for (let it = 0; it < 40; it++) {
      const t = (lo + hi) / 2;
      if ((nz - t * nr) / Math.sqrt(1 + t * t) >= -c) lo = t;
      else hi = t;
    }
    share[k] = share[k + 1] = Math.min(share[k]!, clamp(lo / rise, 0, 1));
  }
  // At most 1 over fadeRun mm either way.
  const run = 6;
  for (let k = 1; k < n; k++) share[k] = Math.min(share[k]!, share[k - 1]! + (g.s[k]! - g.s[k - 1]!) / run);
  for (let k = n - 2; k >= 0; k--) share[k] = Math.min(share[k]!, share[k + 1]! + (g.s[k + 1]! - g.s[k]!) / run);
  for (let k = 0; k < n; k++) if (share[k]! < 1) for (let q = 0; q < S; q++) X[k * S + q] = X[k * S + q]! * share[k]!;
}

/**
 * Undercuts filled with a chamfer, column by column from the top down: going up a column the cut
 * may get shallower (the surface stepping out, a face looking down) only as fast as keeps that
 * face at `slopeMin` or steeper, given the outline's own slope there. Where the drawn pattern
 * steps out faster, the cut below the step is made shallower in a straight ramp, as a printer
 * would chamfer an overhang: never a ring at a time, never a vertex at a time. Only for grids
 * whose columns run straight up the body (no turn), where a column is the steepest way up.
 */
function chamfer(g: Grid, X: Float64Array): void {
  const { n, S } = g;
  const lim = rad(RELIEF.slopeMin) + 0.004;
  // Per ring: how fast the cut may get shallower going up, mm a mm of outline.
  const m = new Float64Array(n).fill(Infinity);
  for (let k = 0; k < n - (g.up > 0 ? 1 : 0); k++) {
    // The outline's normal from straight down (0) through out (pi/2); a face leaning out by beta
    // looks down at tau - beta from straight down, and must stay at lim or more. Down as it
    // prints: on a body printed on its neck, the outline's up.
    const tau = Math.atan2(g.cr[k]!, -g.up * g.cz[k]!);
    const room = tau - lim;
    m[k] = room <= 0 ? 0 : room >= Math.PI / 2 - 1e-6 ? Infinity : 0.92 * Math.tan(room);
  }
  // Each column from the top down as it prints, each vertex held by the one over it.
  for (let q = 0; q < S; q++)
    for (let i = n - 2; i >= 0; i--) {
      const k = g.up > 0 ? i : n - 1 - i;
      const e = k * S + q;
      const o = g.up > 0 ? e + S : e - S;
      if (!(g.A[e]! < 0) || !Number.isFinite(m[k]!)) continue;
      const above = -X[o]! * g.A[o]!;
      const here = -X[e]! * g.A[e]!;
      const most = above + m[k]! * Math.abs(g.s[g.up > 0 ? k + 1 : k - 1]! - g.s[k]!);
      if (here > most) X[e] = most / -g.A[e]!;
    }
}

/**
 * Every outer face to the print rule, a ring at a time: every ring of the grid is the same all the
 * way round (the count repeats it), so a face past the rule is past it in every repeat. Its
 * deepest corner's ring gives up a fifth of its depth, the change is eased along the outline at
 * no more than all of it over `fadeRun` mm, and the rings round it are looked at again, until no
 * face is past the rule. The pattern gives way in a smooth band, never a vertex at a time (that
 * left saw teeth along the grooves). `holdTheRule` then catches what is left.
 */
function holdByRing(mesh: ReliefShell, g: Grid, X: Float64Array): void {
  const { S, n } = g;
  const vp = mesh.vertProperties;
  const tv = mesh.triVerts;
  const lim = -Math.cos(rad(RELIEF.slopeMin)) - 1e-9;
  const base = Float64Array.from(X);
  const share = new Float64Array(n).fill(1);
  const run = 6;
  let check = new Uint8Array(n).fill(1);
  for (let pass = 0; pass < 60; pass++) {
    const want = Float64Array.from(share);
    let bad = 0;
    for (let k = 0; k < n - 1; k++) {
      if (!check[k] && !check[k + 1]) continue;
      for (let t = S + 2 * S * k; t < S + 2 * S * (k + 1); t++) {
        if (g.up * faceZ(vp, tv, t).nz >= lim) continue;
        let ring = -1;
        let deep = 1e-9;
        for (let c = 0; c < 3; c++) {
          const v = tv[3 * t + c]! - 1;
          if (v < 0 || v >= n * S) continue;
          const d = -X[v]! * g.A[v]!;
          if (d > deep) {
            deep = d;
            ring = (v / S) | 0;
          }
        }
        if (ring < 0) continue;
        bad++;
        want[ring] = Math.min(want[ring]!, 0.8 * share[ring]!);
      }
    }
    if (!bad) return;
    // Eased along the outline, both ways.
    for (let k = 1; k < n; k++) want[k] = Math.min(want[k]!, want[k - 1]! + (g.s[k]! - g.s[k - 1]!) / run);
    for (let k = n - 2; k >= 0; k--) want[k] = Math.min(want[k]!, want[k + 1]! + (g.s[k + 1]! - g.s[k]!) / run);
    const next = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      if (want[k]! >= share[k]! - 1e-12) continue;
      share[k] = want[k]!;
      const idx: number[] = [];
      for (let q = 0; q < S; q++) {
        const e = k * S + q;
        X[e] = base[e]! * share[k]!;
        idx.push(e);
      }
      place(mesh, g, X, idx);
      next[k] = 1;
      if (k > 0) next[k - 1] = 1;
      if (k + 1 < n) next[k + 1] = 1;
    }
    check = next;
  }
}

/**
 * No outer face turned inside out: a face whose normal points into the body (against the
 * outline's own, outward) is the cut surface folding over itself, where the cut's direction turns
 * between rings faster than a deep, twisted groove can follow (by a sharp bend, a waist, a bell's
 * shoulder). As `holdByRing`, a ring at a time: the deepest corner's ring gives up a fifth of its
 * share, eased along the outline, until none is, so the pattern keeps its shape, only shallower
 * there.
 */
function holdUnfolded(mesh: ReliefShell, g: Grid, X: Float64Array): void {
  const { S, n } = g;
  const vp = mesh.vertProperties;
  const tv = mesh.triVerts;
  const base = Float64Array.from(X);
  const share = new Float64Array(n).fill(1);
  const run = 6;
  const inward = (t: number, k: number) => {
    const a = tv[3 * t]! * 3, b = tv[3 * t + 1]! * 3, c = tv[3 * t + 2]! * 3;
    const ux = vp[b]! - vp[a]!, uy = vp[b + 1]! - vp[a + 1]!, uz = vp[b + 2]! - vp[a + 2]!;
    const wx = vp[c]! - vp[a]!, wy = vp[c + 1]! - vp[a + 1]!, wz = vp[c + 2]! - vp[a + 2]!;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    // Outward there: the outline's normal turned to the face's middle.
    const cx = vp[a]! + vp[b]! + vp[c]!, cy = vp[a + 1]! + vp[b + 1]! + vp[c + 1]!;
    const rho = Math.sqrt(cx * cx + cy * cy) || 1;
    const nr = (0.5 * (g.nr[k]! + g.nr[k + 1]!)) / rho, nzo = 0.5 * (g.nz[k]! + g.nz[k + 1]!);
    return nx * nr * cx + ny * nr * cy + nz * nzo < 0;
  };
  let check = new Uint8Array(n).fill(1);
  for (let pass = 0; pass < 60; pass++) {
    const want = Float64Array.from(share);
    let bad = 0;
    for (let k = 0; k < n - 1; k++) {
      if (!check[k] && !check[k + 1]) continue;
      for (let t = S + 2 * S * k; t < S + 2 * S * (k + 1); t++) {
        // A face with no corner cut lies on the outline: it cannot be turned over.
        let ring = -1;
        let deep = 1e-9;
        for (let c = 0; c < 3; c++) {
          const v = tv[3 * t + c]! - 1;
          if (v < 0 || v >= n * S) continue;
          const d = -X[v]! * g.A[v]!;
          if (d > deep) {
            deep = d;
            ring = (v / S) | 0;
          }
        }
        if (ring < 0 || !inward(t, k)) continue;
        bad++;
        want[ring] = Math.min(want[ring]!, 0.8 * share[ring]!);
      }
    }
    if (!bad) return;
    for (let k = 1; k < n; k++) want[k] = Math.min(want[k]!, want[k - 1]! + (g.s[k]! - g.s[k - 1]!) / run);
    for (let k = n - 2; k >= 0; k--) want[k] = Math.min(want[k]!, want[k + 1]! + (g.s[k + 1]! - g.s[k]!) / run);
    const next = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      if (want[k]! >= share[k]! - 1e-12) continue;
      share[k] = want[k]!;
      const idx: number[] = [];
      for (let q = 0; q < S; q++) {
        const e = k * S + q;
        X[e] = base[e]! * share[k]!;
        idx.push(e);
      }
      place(mesh, g, X, idx);
      next[k] = 1;
      if (k > 0) next[k - 1] = 1;
      if (k + 1 < n) next[k + 1] = 1;
    }
    check = next;
  }
}

/**
 * Every outer face to the print rule: a face facing down flatter than slopeMin gives up depth at
 * its deepest corner (halved until it holds, by bisection), and its neighbours are looked at
 * again, until none is past the rule. Only cut faces can be past it: the outline is at 40.
 */
function holdTheRule(mesh: ReliefShell, g: Grid, X: Float64Array): void {
  const { S, n } = g;
  const vp = mesh.vertProperties;
  const tv = mesh.triVerts;
  const lim = -Math.cos(rad(RELIEF.slopeMin)) - 1e-9;
  // Faces of band k (between ring k and k + 1) are S + 2 S k .. S + 2 S (k + 1) - 1.
  const bandFaces = (k: number) => [S + 2 * S * k, S + 2 * S * (k + 1)] as const;
  let check = new Uint8Array(n).fill(1);
  for (let pass = 0; pass < 80; pass++) {
    const next = new Uint8Array(n);
    let bad = 0;
    for (let k = 0; k < n - 1; k++) {
      if (!check[k] && !check[k + 1]) continue;
      const [t0, t1] = bandFaces(k);
      for (let t = t0; t < t1; t++) {
        if (g.up * faceZ(vp, tv, t).nz >= lim) continue;
        bad++;
        // The deepest corner that can still give.
        let e = -1;
        let deep = 0;
        for (let c = 0; c < 3; c++) {
          const v = tv[3 * t + c]! - 1;
          if (v < 0 || v >= n * S) continue;
          const d = -X[v]! * g.A[v]!;
          if (d > deep + 1e-9) {
            deep = d;
            e = v;
          }
        }
        if (e < 0) continue;
        const x0 = X[e]!;
        let lo = 0;
        let hi = x0;
        X[e] = 0;
        place(mesh, g, X, [e]);
        if (g.up * faceZ(vp, tv, t).nz < lim) {
          // Even at the crest it fails: another corner must give. Leave it at the crest.
          lo = 0;
        } else {
          for (let it = 0; it < 10; it++) {
            const mid = (lo + hi) / 2;
            X[e] = mid;
            place(mesh, g, X, [e]);
            if (g.up * faceZ(vp, tv, t).nz >= lim) lo = mid;
            else hi = mid;
          }
        }
        X[e] = lo;
        place(mesh, g, X, [e]);
        const k0 = ((e / S) | 0);
        for (let j = Math.max(0, k0 - 1); j <= Math.min(n - 1, k0 + 1); j++) next[j] = 1;
      }
    }
    if (!bad) return;
    check = next;
  }
}

/** `extra`: the cut at each vertex `carvePatches` added, after the grid's. */
function reportOf(mesh: ReliefShell, g: Grid, X: Float64Array, extra?: Float64Array): ReliefReport {
  const tv = mesh.triVerts;
  const vp = mesh.vertProperties;
  const c40 = -Math.cos(rad(40)) - 1e-6;
  const c30 = -Math.cos(rad(RELIEF.slopeMin)) - 1e-6;
  let down40 = 0;
  let down30 = 0;
  const S = g.S;
  for (let t = S; t < tv.length / 3 - S; t++) {
    const f = faceZ(vp, tv, t);
    // As it prints: on a body printed on its neck, the outline's up is down.
    const nz = g.up * f.nz;
    if (nz < c30) down30 += f.area;
    else if (nz < c40) {
      // The outline's own faces at 40 are not the relief's: count only faces with a cut corner.
      let cut = false;
      for (let c = 0; c < 3; c++) {
        const v = tv[3 * t + c]! - 1;
        if (v >= 0 && v < g.n * S && X[v]! * g.A[v]! < -1e-6) cut = true;
        else if (extra && v > g.n * S && extra[v - g.n * S - 1]! > 1e-6) cut = true;
      }
      if (cut) down40 += f.area;
    }
  }
  let deepest = 0;
  for (let e = 0; e < g.n * S; e++) deepest = Math.max(deepest, -X[e]! * g.A[e]!);
  return { triangles: tv.length / 3, down40: Math.round(down40), down30: Math.round(down30 * 10) / 10, deepest: Math.round(deepest * 1000) / 1000, ms: 0 };
}

/* ------------------------------------------------------------------ the cavity */

/**
 * The inside's profile for a cut `cut` mm deep: the outline moved in by wall + cut along its
 * normal, with any loop where it folds (inside a bend tighter than the offset) cut out, from the
 * floor (z = foot disc) up to where it meets the ceiling cone; then the cone's top and the bore.
 * Null when it does not fit between the foot and the neck.
 */
function cavityPath(outline: BodyOutline, cut: number): { r: number; z: number }[] | null {
  const W = outline.wall + cut;
  const c = cavityAt(outline, cut);
  const tanA = Math.tan(rad(outline.alpha));
  const cone = (r: number) => c.boreBottom - (r - outline.boreR) * tanA;
  const P = outline.outer;
  // The offset, loops cut: walking up, a new segment that crosses one already laid ends the loop.
  const q: { r: number; z: number }[] = [];
  const cross = (a: { r: number; z: number }, b: { r: number; z: number }, p: { r: number; z: number }, d: { r: number; z: number }) => {
    const r1 = b.r - a.r, z1 = b.z - a.z, r2 = d.r - p.r, z2 = d.z - p.z;
    const den = r1 * z2 - z1 * r2;
    if (Math.abs(den) < 1e-15) return -1;
    const t = ((p.r - a.r) * z2 - (p.z - a.z) * r2) / den;
    const u = ((p.r - a.r) * z1 - (p.z - a.z) * r1) / den;
    return t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9 ? t : -1;
  };
  const window = Math.ceil((8 * W) / 0.04) + 8;
  for (let i = 0; i < P.length; i++) {
    const p = { r: P[i]!.r - W * P[i]!.nr, z: P[i]!.z - W * P[i]!.nz };
    const m = q.length;
    if (m >= 2) {
      const a = q[m - 1]!;
      for (let j = m - 3; j >= Math.max(0, m - window); j--) {
        const t = cross(q[j]!, q[j + 1]!, a, p);
        if (t > 0) {
          const x = { r: q[j]!.r + t * (q[j + 1]!.r - q[j]!.r), z: q[j]!.z + t * (q[j + 1]!.z - q[j]!.z) };
          q.length = j + 1;
          q.push(x);
          break;
        }
      }
    }
    const last = q[q.length - 1];
    if (!last || Math.hypot(p.r - last.r, p.z - last.z) > 1e-4) q.push(p);
  }
  // The floor: the foot disc's top, or the foot's underside moved in by the inset if that is
  // higher (a deep cut thickens the foot too). A point's cavity closes in a cone over its solid
  // tip instead, its apex first (r = 0); an open mouth's runs from under the plate up the rim.
  const floor = Math.max(BODY.footThickness, W);
  const under = outline.base === 'foot' ? null : cavityBase(outline.base, outline.outer, q, cut, -1);
  if (outline.base !== 'foot' && !under) return null;
  let k0 = under ? under.from : q.findIndex((p) => p.z >= floor);
  let k1 = -1;
  for (let k = q.length - 1; k >= 0; k--)
    if (q[k]!.z <= cone(q[k]!.r) + 1e-6) {
      k1 = k;
      break;
    }
  if (k0 < (under ? 0 : 1) || k1 < k0 || k1 >= q.length - 1) return null;
  // Where the path crosses the floor and the cone, between samples.
  const lerp = (a: { r: number; z: number }, b: { r: number; z: number }, t: number) => ({ r: a.r + t * (b.r - a.r), z: a.z + t * (b.z - a.z) });
  let lead: { r: number; z: number }[];
  if (under) lead = under.pole === null ? under.lead : [{ r: 0, z: under.pole }, ...under.lead];
  else {
    const A0 = q[k0 - 1]!, A1 = q[k0]!;
    const B = lerp(A0, A1, (floor - A0.z) / (A1.z - A0.z || 1));
    B.z = floor;
    lead = [B];
  }
  // f = z - cone(r) changes sign between k1 and k1 + 1.
  const C0 = q[k1]!, C1 = q[k1 + 1]!;
  const f0 = C0.z - cone(C0.r), f1 = C1.z - cone(C1.r);
  const C = lerp(C0, C1, clamp(f0 / (f0 - f1 || 1), 0, 1));
  C.z = cone(C.r);
  const out = [...lead, ...q.slice(k0, k1 + 1), C, { r: outline.boreR, z: c.boreBottom }];
  if (out.some((p, i) => !(p.r > 0) && !(i === 0 && outline.base === 'point'))) return null;
  return out;
}

/**
 * The air inside a relief body, with the bore, as one closed mesh: the floor, the inside up to
 * the ceiling cone, the bore through the neck and 1 mm past its top. Subtract it from the
 * `reliefMesh` solid for the body. `past` draws it that many mm further in towards the axis
 * (for trimming a part to it without two faces on one surface). `segments` round it, default 144.
 */
export function reliefCavity(outline: BodyOutline, plan: ReliefPlan, o: { segments?: number; past?: number } = {}): { numProp: 3; vertProperties: Float32Array; triVerts: Uint32Array } {
  const path = cavityPath(outline, plan.reach.in);
  if (!path) throw new Error('turned relief: the inside does not fit between the foot and the neck');
  // A point's cavity starts at its cone's apex, on the axis: the bottom pole, not a ring.
  const apex = path[0]!.r === 0 ? path.shift()!.z : null;
  const S = o.segments ?? 144;
  const past = o.past ?? 0;
  // The outline's fine samples thinned to the fewest rings that hold the curve to 0.01 mm
  // (Douglas-Peucker), the floor's edge, the cone's corner and the bore kept.
  const keep = new Uint8Array(path.length);
  keep[0] = keep[path.length - 1] = keep[path.length - 2] = 1;
  const simplify = (a: number, b: number) => {
    let worst = -1;
    let at = -1;
    const A = path[a]!, B = path[b]!;
    const dr = B.r - A.r, dz = B.z - A.z;
    const l = Math.hypot(dr, dz) || 1;
    for (let i = a + 1; i < b; i++) {
      const e = Math.abs((path[i]!.r - A.r) * dz - (path[i]!.z - A.z) * dr) / l;
      if (e > worst) {
        worst = e;
        at = i;
      }
    }
    if (worst > 0.01) {
      keep[at] = 1;
      simplify(a, at);
      simplify(at, b);
    }
  };
  simplify(0, path.length - 2);
  const rings = path.filter((_, i) => keep[i]);
  rings.push({ r: outline.boreR, z: outline.height + 1 });
  const m = rings.length;
  const vp = new Float32Array((m * S + 2) * 3);
  vp[2] = apex ?? rings[0]!.z;
  for (let k = 0; k < m; k++) {
    const r = Math.max(0.01, rings[k]!.r - past);
    for (let q = 0; q < S; q++) {
      const th = (TAU * q) / S;
      const v = (1 + k * S + q) * 3;
      vp[v] = r * Math.cos(th);
      vp[v + 1] = r * Math.sin(th);
      vp[v + 2] = rings[k]!.z;
    }
  }
  const top = 1 + m * S;
  vp[top * 3 + 2] = outline.height + 1;
  const tri = new Uint32Array((2 * (m - 1) * S + 2 * S) * 3);
  let t = 0;
  const put = (a: number, b: number, c: number) => {
    tri[t++] = a;
    tri[t++] = b;
    tri[t++] = c;
  };
  const V = (k: number, q: number) => 1 + k * S + (q % S);
  for (let q = 0; q < S; q++) put(0, V(0, q + 1), V(0, q));
  for (let k = 0; k < m - 1; k++)
    for (let q = 0; q < S; q++) {
      put(V(k, q), V(k, q + 1), V(k + 1, q + 1));
      put(V(k, q), V(k + 1, q + 1), V(k + 1, q));
    }
  for (let q = 0; q < S; q++) put(V(m - 1, q), V(m - 1, q + 1), top);
  if (volumeOf(vp, tri) < 0) flip(tri);
  return { numProp: 3, vertProperties: vp, triVerts: tri };
}
