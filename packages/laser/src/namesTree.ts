// The names tree's parts: the topper that crowns it and the test that says whether two stacked
// names really hold each other up.
//
// A names tree is a stack of names, each one a rung, welded into one flat piece, with a topper on
// the apex that the ribbon hole goes through. The topper is one of three parametric shapes — a
// five-point star, a snowflake crystal, an angel whose halo is the hanging loop — drawn at any
// width, and never smaller than its hole and its thinnest feature allow. `welded` reads two
// bodies on scanlines, so a pair whose boxes overlap but whose ink does not is caught.
//
// Units are millimetres, Y up. Pure: no fonts, no booleans.
import { bboxOf, circleRing, placeShapes, type Pt, type Shapes } from '@vostok/shapes';
import { blankById, snowflakeArms, snowflakeHubRing, starRing, type BlankParams } from './blanks';

/** The toppers, by id. Any other id draws the star. */
export type TreeTopper = 'star' | 'snowflake' | 'angel';

/** How fat the star's waist is. 0.5 rather than the golden 0.382 because the hole lives in the
 *  star's core: at 0.382 a five-point star has to be 34 mm across before a 3 mm hole keeps its
 *  wall, and at 0.5 it is 22 — still unmistakably a star, and in proportion to the tree. */
const STAR_INNER = 0.5;
/** The snowflake's spines are 5.5 % of its width; below 1.8 mm they are hairs, not a crystal. */
const FLAKE_MIN = 1.8 / 0.055;

const clampTo = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

// ------------------------------------------------------------------ the weld test --

/** The x-intervals where `shapes` has material on the horizontal line `y`, each grown by `grow`
 *  at both ends.
 *
 *  Even–odd WITHIN an island, so the hole in an "A" is a hole; unioned ACROSS islands, so two
 *  glyphs that overlap read as one run rather than cancelling each other out. That second half is
 *  the whole reason this is not one even-odd pass over everything: after a weld walk the letters
 *  of a row DO overlap, and an even-odd pass would report a gap at every junction. */
export function inkSpans(shapes: Shapes, y: number, grow = 0): [number, number][] {
  const runs: [number, number][] = [];
  for (const island of shapes) {
    const xs: number[] = [];
    for (const ring of island) {
      for (let i = 0; i < ring.length; i++) {
        const [x1, y1] = ring[i]!;
        const [x2, y2] = ring[(i + 1) % ring.length]!;
        if (y1 === y2 || (y1 <= y) === (y2 <= y)) continue;
        xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) runs.push([xs[i]! - grow, xs[i + 1]! + grow]);
  }
  runs.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push([r[0], r[1]]);
  }
  return out;
}

/**
 * Whether these two bodies actually share material — not whether their boxes overlap.
 *
 * `a` sits above `b`; the band they share is `[aBottom, bTop]`, and on five scanlines across it
 * the two have to have ink at the same x. A pair that fails this is not welded, whatever their
 * bounding boxes say: "AVA" over "ALEXANDER" can overlap by 2 mm of box and still only have the
 * point of a V above the gap between two letters. `aGrow` and `bGrow` are what each body will
 * still be thickened by.
 */
export function welded(a: Shapes, aGrow: number, aBottom: number, b: Shapes, bGrow: number, bTop: number): boolean {
  if (bTop <= aBottom) return false;
  for (let i = 1; i <= 5; i++) {
    const y = aBottom + ((bTop - aBottom) * i) / 6;
    const sa = inkSpans(a, y, aGrow);
    const sb = inkSpans(b, y, bGrow);
    for (const [a0, a1] of sa) {
      for (const [b0, b1] of sb) {
        if (Math.min(a1, b1) - Math.max(a0, b0) > 0.05) return true;
      }
    }
  }
  return false;
}

// ------------------------------------------------------------------ the topper --

/** The closest this ring comes to a point — how much solid material a hole there would keep. */
function ringClearance(ring: Pt[], [cx, cy]: Pt): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    const dx = x2 - x1, dy = y2 - y1;
    const t = clampTo(((cx - x1) * dx + (cy - y1) * dy) / Math.max(1e-9, dx * dx + dy * dy), 0, 1);
    best = Math.min(best, Math.hypot(cx - (x1 + t * dx), cy - (y1 + t * dy)));
  }
  return best;
}

/** The finished width of the topper: what the piece's own width asks for (`want`), held up to
 *  what a ribbon hole of radius `holeR` and the thinnest feature need. A topper is never allowed
 *  to be the part that breaks. */
export function topperWidth(kind: string, want: number, holeR: number): number {
  if (kind === 'snowflake') return Math.max(want * 1.25, FLAKE_MIN);
  if (kind === 'angel') return Math.max(want * 1.15, 30);
  // The largest circle that fits in the star's core, as a fraction of its width — measured off
  // the ring the build actually uses, so the two cannot drift apart.
  const core = ringClearance(starRing(1, 1, 5, STAR_INNER), [0, 0]);
  return Math.max(want, holeR / core + 0.3);
}

/**
 * The topper `w` mm wide, drawn centred on x = 0 with its lowest point on y = 0, and the point
 * its ribbon hole (radius `holeR`) goes through. Three parametric shapes — nothing here is
 * traced from anyone's drawing.
 */
export function topperAt(kind: string, w: number, holeR: number): { shapes: Shapes; hole: Pt } {
  if (kind === 'snowflake') {
    // The library's crystal (six spines, two pairs of branches each) with a round boss on the
    // top spine: a hole in the hub would leave the ribbon inside the flake, and the hub of a
    // stellar plate is only a quarter of its diameter anyway.
    const def = blankById('snowflake')!;
    const p: BlankParams = { ...def.defaults, width: w, height: w };
    const tip = 0.92 * (w / 2);
    const rings: Pt[][] = [snowflakeHubRing(w, w), ...snowflakeArms(p), circleRing(0, tip - holeR, holeR, 40)];
    return place(rings.map((r) => [r]), [0, tip - holeR]);
  }
  if (kind === 'angel') {
    // Hem, shoulders, head, two swept wings and the halo — and the halo is also the hanging loop,
    // which is why it is a disc the size of the hole's own collar rather than a bead: punched, it
    // comes out as the ring the angel hangs from.
    //
    // The body is drawn in a unit frame and scaled to the wingspan, because the halo is the one
    // part that CANNOT scale — it is whatever the ribbon hole needs plus its wall — and a design
    // where one part is fixed and the rest is not has to be built in that order.
    const WING_A = 0.4, WING_B = 0.095, WING_X = 0.2, WING_DEG = 35;
    const span = 2 * (WING_X + WING_A * Math.cos((WING_DEG * Math.PI) / 180));
    const k = w / span;
    const hem = 0.21 * k, neck = 0.075 * k, shoulder = 0.5 * k;
    const headR = 0.125 * k;
    const headY = shoulder + 0.7 * headR;
    const wing = vesicaRing(WING_A * k, WING_B * k);
    // 1 mm of bite into the head, so the loop is welded rather than balanced on it.
    const halo: Pt = [0, headY + headR + holeR - 1];
    return place([
      [[[-hem, 0], [hem, 0], [neck, shoulder], [-neck, shoulder]] as Pt[]],
      [circleRing(0, headY, headR, 40)],
      ...placeShapes([[wing]], WING_X * k, 0.38 * k, WING_DEG),
      ...placeShapes([[wing]], -WING_X * k, 0.38 * k, -WING_DEG),
      [circleRing(halo[0], halo[1], holeR, 40)],
    ], halo);
  }
  // A five-point star, point up, hole in the middle of its core.
  return place([[starRing(w, w, 5, STAR_INNER)]], [0, 0]);
}

/** Shift a topper so it is centred on x = 0 with its lowest point on y = 0, taking its hole with
 *  it. Every topper is drawn in whatever frame suits its own maths; this is the one they share. */
function place(shapes: Shapes, hole: Pt): { shapes: Shapes; hole: Pt } {
  const b = bboxOf(shapes);
  const dx = -(b.minX + b.maxX) / 2;
  const dy = -b.minY;
  return { shapes: placeShapes(shapes, dx, dy, 0), hole: [hole[0] + dx, hole[1] + dy] };
}

/** A leaf: two circular arcs of equal radius meeting at the tips. Half-length `a`, half-width `b`.
 *  The angel's wings, and the one shape in the set that is not in the blank library. */
function vesicaRing(a: number, b: number, seg = 18): Pt[] {
  const r = (a * a + b * b) / (2 * b);
  const cy = b - r;
  const from = Math.atan2(-cy, a);
  const to = Math.PI - from;
  const upper: Pt[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = from + ((to - from) * i) / seg;
    upper.push([r * Math.cos(t), cy + r * Math.sin(t)]);
  }
  return [...upper, ...upper.slice(1, -1).reverse().map(([x, y]) => [x, -y] as Pt)];
}
