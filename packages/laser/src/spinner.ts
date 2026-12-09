// A flat ornament that spins inside a ring, printed in place: the ornament and its ring lie flat
// on the plate side by side, joined only by two pivots, and come off the printer already caught.
//
// The ornament turns about its vertical centre line. Every number that makes it print is here:
//
//  - The gap is measured on the SWEPT outline, not the flat one. Turning, a point x from the axis
//    in an ornament T thick reaches sqrt(x² + (T/2)²) from it, so a narrow tip near the axis
//    sweeps much wider than it is: at x = 1, T = 3, by 0.8 mm. A ring cut 0.4 mm off the flat
//    outline binds on any pointed design. The ring's inner edge is the convex hull of the swept
//    outline grown by the gap, so the gap is the gap everywhere the ornament can turn.
//  - The pivots are cones with a 45° half-angle (base Ø 6, flat tip Ø 0.8) on the axis, at the top
//    and the bottom, sitting in conical sockets in the ring: the same cone grown by the gap. A cone
//    lying on its side has no face flatter than 45° whichever way it points, so it prints without
//    support where a round pin's underside would sag. Both cones in their sockets hold the ornament
//    captive.
//  - Where a pivot meets the ornament, the ornament is solid at least 7 mm wide, a pad added at each
//    pole: a snowflake whose arm ends on the axis gets a web there.
//  - The first layer squashes out and can close a 0.4 mm gap, so the facing edges of both parts are
//    chamfered at 45° for their bottom `chamfer` mm, opening the first layer to about 1 mm.
//  - The ring is at least 3 mm wide, thicker over each socket, and the hanging eye is on the ring.
//
// Units are millimetres. The ornament lies in the XY plane, Y up the axis it spins on, and stands
// on z = 0 `thickness` mm thick. The solids are built through manifold (`wasm`) and handed back
// as plain meshes, so nothing made here is left in the WASM heap.
import type { Pt, Ring, Shapes } from '@vostok/shapes';
import { bboxOf, mapShapes, circleRing, signedArea, convexHull } from '@vostok/shapes';
import { extrude, withScope, type Keep } from '@vostok/manifold';
import { toCS, fromCS } from './csg2d';

export interface SpinnerOptions {
  /** The ornament's and the ring's thickness, mm. */
  thickness: number;
  /** Clearance between ornament and ring, on the swept outline and in the sockets, mm. */
  gap: number;
  /** The ring's width in the plane, mm. Never below 3. */
  ringWidth: number;
  /** Height of the 45° chamfer on the facing bottom edges, mm. 0: none. */
  chamfer: number;
  /** The hanging eye's diameter on top of the ring, mm (at least 4). 0: no eye. */
  eye: number;
  /** Material round the eye, mm (at least 3). */
  eyeBar: number;
}

export const DEFAULT_SPINNER: SpinnerOptions = {
  thickness: 3,
  gap: 0.4,
  ringWidth: 3,
  chamfer: 0.3,
  eye: 4,
  eyeBar: 3,
};

/** The pivot cone: base and flat tip diameters, mm. The half-angle is 45°, so its height follows. */
export const PIVOT_BASE = 6;
export const PIVOT_TIP = 0.8;
export const PIVOT_HEIGHT = (PIVOT_BASE - PIVOT_TIP) / 2;
/** How wide the solid pad under each pivot is, mm: the base plus half a millimetre a side. */
export const POLE_PAD = PIVOT_BASE + 1;
/** How far the pad reaches down into the ornament from where the axis enters it, mm. */
const PAD_GRIP = 3;
/** The narrowest ring the core will draw, mm. */
export const MIN_RING_WIDTH = 3;
/** Sampling step of the swept outline, mm. */
const SWEEP_STEP = 0.1;
/** Height of each step of the chamfer, mm: fine enough that a slicer sees a slope. */
const CHAMFER_STEP = 0.05;

export interface SpinnerMesh {
  numProp: number;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
}

export interface Spinner {
  ornament: SpinnerMesh;
  ring: SpinnerMesh;
  /** How far the input was moved in x to put its centre line on the axis (x = 0). */
  shiftX: number;
  /** The ornament's outline with its pole pads, on the axis. */
  body: Shapes;
  /** The swept outline (its convex hull) and the ring's inner edge. */
  swept: Ring;
  inner: Ring;
  /** The ring's footprint before the sockets. */
  ring2d: Shapes;
  /** Where the pivots' bases sit: the top and bottom of the body. */
  poles: { top: number; bottom: number };
}

/** The axis crossings of a shape's outline: the heights where x = 0 enters or leaves it. */
function axisCrossings(shapes: Shapes): number[] {
  const ys: number[] = [];
  for (const island of shapes) {
    for (const ring of island) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[j]!;
        const [x2, y2] = ring[i]!;
        if ((x1 < 0) !== (x2 < 0)) ys.push(y1 + ((0 - x1) / (x2 - x1)) * (y2 - y1));
      }
    }
  }
  return ys.sort((a, b) => a - b);
}

/**
 * The ornament on its axis, with a solid pad at each pole wide enough for a pivot. The pad runs
 * from the ornament's very top (or bottom) to `PAD_GRIP` mm inside where the axis first meets it,
 * so a heart's notch or a snowflake's arm tip is webbed over.
 */
export function spinnerBody(wasm: any, shapes: Shapes): { body: Shapes; shiftX: number; poles: { top: number; bottom: number } } {
  const b0 = bboxOf(shapes);
  const shiftX = -(b0.minX + b0.maxX) / 2;
  const on = mapShapes(shapes, ([x, y]) => [x + shiftX, y]);
  const ys = axisCrossings(on);
  if (ys.length < 2) throw new Error('spinner: the ornament does not cross its own centre line');
  const top = b0.maxY;
  const bottom = b0.minY;
  const h = POLE_PAD / 2;
  const rect = (y0: number, y1: number): Ring => [[-h, y0], [h, y0], [h, y1], [-h, y1]];
  const pads: Shapes = [[rect(ys[ys.length - 1]! - PAD_GRIP, top)], [rect(bottom, ys[0]! + PAD_GRIP)]];
  const body = withScope((keep) => fromCS(toCS(wasm, [...on, ...pads], keep), keep));
  return { body, shiftX, poles: { top, bottom } };
}

/**
 * The swept outline of a flat shape `thickness` thick turning about x = 0: at each height the
 * farthest any of it reaches, sqrt(x² + (T/2)²), on both sides. Sampled in bands `step` tall, each
 * band taking the most of the shape anywhere inside it, so the result never undercuts; then the
 * convex hull, which is the ring's inside.
 */
export function sweptHull(shapes: Shapes, thickness: number, step = SWEEP_STEP): Ring {
  const b = bboxOf(shapes);
  const half = thickness / 2;
  const reach = new Map<number, number>();
  const n = Math.max(1, Math.ceil((b.maxY - b.minY) / step));
  const bandOf = (y: number) => Math.max(0, Math.min(n - 1, Math.floor((y - b.minY) / step)));
  const note = (band: number, x: number) => {
    const ax = Math.abs(x);
    if (ax > (reach.get(band) ?? -1)) reach.set(band, ax);
  };
  for (const island of shapes) {
    for (const ring of island) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x1, y1] = ring[j]!;
        const [x2, y2] = ring[i]!;
        note(bandOf(y2), x2);
        // Where the edge crosses each band boundary, and its ends, are the most of it per band.
        const lo = Math.min(y1, y2);
        const hi = Math.max(y1, y2);
        for (let k = Math.ceil((lo - b.minY) / step); k * step + b.minY <= hi && k <= n; k++) {
          const y = b.minY + k * step;
          const x = y2 === y1 ? Math.max(Math.abs(x1), Math.abs(x2)) : x1 + ((y - y1) / (y2 - y1)) * (x2 - x1);
          note(Math.min(n - 1, k), x);
          if (k > 0) note(k - 1, x);
        }
      }
    }
  }
  const pts: Pt[] = [];
  for (const [band, x] of reach) {
    const r = Math.sqrt(x * x + half * half);
    const y0 = b.minY + band * step;
    const y1 = Math.min(b.maxY, y0 + step);
    pts.push([r, y0], [r, y1], [-r, y0], [-r, y1]);
  }
  return convexHull(pts);
}

/** Ring maths that does not need the pivots: the inner edge and the footprint with its eye. */
export function spinnerRing2d(wasm: any, body: Shapes, poles: { top: number; bottom: number }, options: Partial<SpinnerOptions> = {}): { swept: Ring; inner: Ring; ring2d: Shapes } {
  const o = { ...DEFAULT_SPINNER, ...options };
  const w = Math.max(MIN_RING_WIDTH, o.ringWidth);
  const swept = sweptHull(body, o.thickness);
  return withScope((keep) => {
    const sweptCs = toCS(wasm, [[swept]], keep);
    // Fine arcs: the gap is a fraction of a millimetre, and at the quality settings' usual dozen
    // segments a round join's chords cut 0.01 mm into it.
    const innerCs = keep(sweptCs.offset(o.gap, 'Round', 2, 96));
    const outerBand = keep(innerCs.offset(w, 'Round'));
    // Over each socket the ring has to hold the cone's depth beyond the gap plus its own width.
    const boss = PIVOT_HEIGHT + w;
    const bosses = [
      [circleRing(0, poles.top + o.gap, boss, 48)],
      [circleRing(0, poles.bottom - o.gap, boss, 48)],
    ];
    let outer = keep(outerBand.add(toCS(wasm, bosses, keep)));
    let eyeHole: any = null;
    if (o.eye > 0) {
      const r = Math.max(4, o.eye) / 2;
      const bar = Math.max(3, o.eyeBar);
      // The eye sits a full bar clear of the socket's tip.
      const cy = poles.top + PIVOT_HEIGHT + o.gap + bar + r;
      outer = keep(outer.add(toCS(wasm, [[circleRing(0, cy, r + bar, 48)]], keep)));
      eyeHole = toCS(wasm, [[circleRing(0, cy, r, 32)]], keep);
    }
    let ring = keep(outer.subtract(innerCs));
    if (eyeHole) ring = keep(ring.subtract(eyeHole));
    const innerRings = fromCS(innerCs, keep);
    return { swept, inner: innerRings[0]![0]!, ring2d: fromCS(ring, keep) };
  });
}

/** An island's outline: its largest ring (manifold hands rings back in no fixed order). */
function outerOf(island: Ring[]): Ring {
  let best = island[0]!;
  for (const r of island) if (Math.abs(signedArea(r)) > Math.abs(signedArea(best))) best = r;
  return best;
}

/**
 * A cone on the axis at `y`, pointing up (dir 1) or down (dir -1): radius `r0` at `y`, shrinking
 * 1 mm per mm (45°) to `r1`. Its axis is the ornament's mid-plane, z = T/2.
 */
function cone(wasm: any, keep: Keep, y: number, dir: 1 | -1, r0: number, r1: number, T: number): any {
  const h = r0 - r1;
  const c = keep(wasm.Manifold.cylinder(h, r0, r1, 64));
  const turned = keep(c.rotate([dir === 1 ? -90 : 90, 0, 0]));
  return keep(turned.translate([0, y, T / 2]));
}

/** Build the spinner round `shapes`. See the file header for what each number is for. */
export function buildSpinner(wasm: any, shapes: Shapes, options: Partial<SpinnerOptions> = {}): Spinner {
  const o = { ...DEFAULT_SPINNER, ...options };
  const T = o.thickness;
  const { body, shiftX, poles } = spinnerBody(wasm, shapes);
  const { swept, inner, ring2d } = spinnerRing2d(wasm, body, poles, o);
  const meshes = withScope((keep) => {
    const slab = keep(keep(wasm.Manifold.cube([1e4, 1e4, T], true)).translate([0, 0, T / 2]));
    // The pivots start half a millimetre inside the body so they weld to it without a shared face.
    const R = PIVOT_BASE / 2;
    const r = PIVOT_TIP / 2;
    const into = 0.5;
    const pivots = keep(
      cone(wasm, keep, poles.top - into, 1, R + into, r, T).add(cone(wasm, keep, poles.bottom + into, -1, R + into, r, T)),
    );
    // The socket is the pivot grown by the gap square to its faces: on a 45° cone that is gap·√2
    // on the radius, and the flat tip moves out by the gap.
    const grow = o.gap * Math.SQRT2;
    const tipGrow = o.gap;
    const sockets = keep(
      cone(wasm, keep, poles.top - into, 1, R + into + grow, r + grow - tipGrow, T).add(
        cone(wasm, keep, poles.bottom + into, -1, R + into + grow, r + grow - tipGrow, T),
      ),
    );
    let orn = keep(keep(extrude(wasm, toCS(wasm, body, keep), T)).add(keep(pivots.intersect(slab))));
    let ring = keep(keep(extrude(wasm, toCS(wasm, ring2d, keep), T)).subtract(sockets));

    if (o.chamfer > 0) {
      // The clearance at the first layer: inside the ring's outline, neither part. Grown into
      // both parts by less at each step up, it cuts a 45° slope off every facing edge.
      const footO = keep(orn.slice(0.001));
      const footR = keep(ring.slice(0.001));
      const fill = toCS(wasm, ring2d.map((island) => [outerOf(island)]), keep);
      const clear = keep(keep(fill.subtract(footO)).subtract(footR));
      const steps = Math.max(1, Math.round(o.chamfer / CHAMFER_STEP));
      const dz = o.chamfer / steps;
      let cut: any = null;
      for (let k = 0; k < steps; k++) {
        const grow = o.chamfer - k * dz;
        const band = keep(clear.offset(grow, 'Round'));
        // Each slab of the cutter reaches a hair below the plate so the bottom face is cut clean.
        const z0 = k === 0 ? -0.01 : k * dz;
        const solid = keep(keep(extrude(wasm, band, (k + 1) * dz - z0)).translate([0, 0, z0]));
        cut = cut ? keep(cut.add(solid)) : solid;
      }
      orn = keep(orn.subtract(cut));
      ring = keep(ring.subtract(cut));
    }
    const meshOf = (m: any): SpinnerMesh => {
      const mesh = m.getMesh();
      return { numProp: mesh.numProp, vertProperties: mesh.vertProperties, triVerts: mesh.triVerts };
    };
    return { ornament: meshOf(orn), ring: meshOf(ring) };
  });
  return { ...meshes, shiftX, body, swept, inner, ring2d, poles };
}
