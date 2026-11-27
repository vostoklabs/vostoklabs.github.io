// The framed two-layer system: a constant-width rim cut OUT of a silhouette, the band a name
// sits in, and where the frame's hanging loop rests.
//
// `buildRim` is the
// only part that needs manifold: a TRUE offset is the only construction that keeps a rim the
// same width all the way round a concave outline (a bone's waist, a house's eaves, a cat's ear
// cleft), and a scaled-down copy of the outline is not one — it moves far-from-centroid edges
// more in millimetres than near ones. So the rim is a `Blank` kind the worker cuts
// (`engine/build.ts`, `{ kind: 'rim' }`), never a helper a template calls. Everything else here
// is trig with no manifold in it, and runs on the main thread inside a template's `build()`.
import { buildBlank, type BlankDef, type BlankParams } from '@vostok/laser/blanks';
import { offsetShapes, subtractShapes, unionShapes } from '@vostok/laser/csg2d';
import { edgePoint } from '@vostok/laser/keyring';
import type { Pt, Shapes } from '@vostok/shapes';

/** What `buildRim` found: the ring, and whether the rim swallowed the shape and fell back to
 *  the solid silhouette — the one thing the worker has to warn about. */
export interface RimResult {
  shapes: Shapes;
  collapsed: boolean;
}

/**
 * The frame ring: the silhouette minus itself inset by `rimWidth`. `smoothing` rounds the rim's
 * INNER corner only — the outer edge stays exactly whatever the silhouette drew — by eroding a
 * little further and growing back, the same trick the `hug` blank already uses.
 *
 * A rim wider than the shape has room for (`rimWidth` ≥ half the local feature width) erodes to
 * nothing. That is a setting to fix, not a crash: the piece falls back to the solid silhouette
 * and `collapsed` says so.
 */
export function buildRimResult(wasm: any, outer: Shapes, rimWidth: number, smoothing = 0): RimResult {
  const solid = outer.length ? unionShapes(wasm, outer) : [];
  if (!solid.length) return { shapes: solid, collapsed: false };
  if (!(rimWidth > 0)) return { shapes: solid, collapsed: true };
  const s = Math.max(0, smoothing);
  let inner = offsetShapes(wasm, solid, -rimWidth);
  if (s > 0.05 && inner.length) {
    // Rounding the inner corners costs an erosion of `rimWidth + s` before the grow-back, and
    // that extra bite is not free on a narrow shape: a bone's waist corridor pinches shut at
    // 6.75 mm where it survives 5, and the one window comes back as five beads. The design's
    // guard is on `rimWidth` (§1.3), so the smoothing may not spend it — the rounded inset is
    // taken only when it leaves the window in as many pieces as the plain one.
    const bitten = offsetShapes(wasm, solid, -(rimWidth + s));
    const rounded = bitten.length ? offsetShapes(wasm, bitten, s) : [];
    if (rounded.length === inner.length) inner = rounded;
  }
  if (!inner.length) return { shapes: solid, collapsed: true };
  const ring = subtractShapes(wasm, solid, inner);
  if (!ring.length) return { shapes: solid, collapsed: true };
  return { shapes: ring, collapsed: false };
}

/** The frame ring alone — `buildRimResult` for callers with nothing to warn about. */
export function buildRim(wasm: any, outer: Shapes, rimWidth: number, smoothing = 0): Shapes {
  return buildRimResult(wasm, outer, rimWidth, smoothing).shapes;
}

/** Rim width from the silhouette's diameter (its longest span on anything not round):
 *  7 % of it, never under 5 mm (the rim disappears) nor over 14 (it swallows the face). */
export function rimWidthFor(diameter: number): number {
  return Math.min(14, Math.max(5, 0.07 * diameter));
}

/** The band a name sits in — a circle's segment below a chord, a strip along a rectangle's edge,
 *  and the chord's width at a height — is the shelf's ("Frame bands"). */
export { bandChordWidth, circleBandRing, stripBandRing } from '@vostok/shapes';

/** Where a frame's loop rests: the blank's own hole point when it names one (a tree's apex, a
 *  house's roof peak), else the top-centre point of its real outline — the ear, not the bbox. */
export function rimLoopAnchor(def: BlankDef, p: BlankParams): Pt {
  return def.holeAt?.(p) ?? edgePoint(buildBlank(def, p), 'top', 0.5);
}
