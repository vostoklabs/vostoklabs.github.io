/*
  A screw thread that prints upright with no supports: the stub on one part, the bore in the
  other, and one thread for every size, so any stub fits any bore.

  The thread is a symmetric trapezoid with 45° flanks. Printed with its axis vertical, every flank
  is a 45° overhang, which a 0.2 mm layer prints cleanly; the usual 29° trapezoid would be a
  14.5° near-flat ledge. Major Ø 10.5, depth 1.0, pitch 3.0: crest 0.6 + root 0.4 + two flanks
  1.0 wide = 3.0. Right-hand, single start.

  The helix is fixed in space: the thread's radius at height z and angle θ is the tooth profile
  at axial phase z − pitch·θ/2π. So a stub and a bore made from the same numbers mate wherever
  they are cut, and a part made in two pieces (the stub, then a tighter ridge above it) joins
  without a step in phase. Each solid is a cross-section extruded with a twist: exact, and one
  solid, not a stack of slices.

  Clearance lives on the stub: the bore is the nominal thread and the stub is the nominal thread
  shrunk by `clearance`, normal to the flanks and radially at the crest and root. A looser stub
  can be reprinted for a body that is already printed.
*/
import { csOf, extrude, revolve, withScope } from '@vostok/manifold';

/** The one thread, mm. */
export const THREAD = {
  /** Outside diameter of the stub's teeth (nominal, no clearance). */
  major: 10.5,
  /** Rise per turn. */
  pitch: 3.0,
  /** Tooth height, radial. */
  depth: 1.0,
  /** Flat at the top of a tooth, axial. */
  crest: 0.6,
  /** Flat at the bottom of a groove, axial. */
  root: 0.4,
  /** Chamfer on the stub's tip, 45°: no elephant's foot in the first turn. */
  tipChamfer: 0.6,
  /** Lead-in at the bore's mouth, 45°. */
  boreLeadIn: 0.8,
  /** How much tighter the ridge on the last part of the stub is, mm a side. */
  ridge: 0.12,
  /** How long the ridge is, mm, measured down from the stub's top. */
  ridgeLength: 3.0,
} as const;

const R_MAJ = THREAD.major / 2;
/** Points round a cross-section (4° apart: the crest's chord error is 0.003 mm). */
const SEGMENTS = 90;
const R_MIN = R_MAJ - THREAD.depth;
/** The flank is r = R_MAJ + HALF_CREST − |phase|, 45°. */
const HALF_CREST = THREAD.crest / 2;

/**
 * The stub's radius at axial phase `u` (mm along the axis from a crest's middle), shrunk by
 * `clearance` (negative grows it). Shrinking a 45° flank by c along its normal moves it c·√2
 * along the radius; the crest and root move c. The root corners stay sharp, which leaves at
 * least `clearance` everywhere (a true offset would round them, leaving a hair more plastic).
 */
export function threadRadius(u: number, clearance = 0, major: number = THREAD.major): number {
  const p = THREAD.pitch;
  const rMaj = major / 2;
  const w = Math.abs(((((u + p / 2) % p) + p) % p) - p / 2); // |phase| from the crest's middle, 0..p/2
  const flank = rMaj + HALF_CREST - w - clearance * Math.SQRT2;
  return Math.min(rMaj - clearance, Math.max(rMaj - THREAD.depth - clearance, flank));
}

/** The stub's cross-section at height `z`, as one ring, counter-clockwise. */
export function threadRing(z: number, clearance = 0, segments = SEGMENTS, major: number = THREAD.major): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * 2 * Math.PI;
    const r = threadRadius(z - (THREAD.pitch * a) / (2 * Math.PI), clearance, major);
    out.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return out;
}

export interface ThreadOptions {
  /** Bottom and top, mm. The helix is fixed in space, so any span mates with any other. */
  from: number;
  to: number;
  /** mm a side, removed from the nominal thread; negative adds. Default 0, the bore's size. */
  clearance?: number;
  /** Points round one cross-section, and slices per turn. Default 90. */
  segments?: number;
  /** Outside diameter of the teeth, nominal, mm. Default `THREAD.major`, the one thread every
   *  hanger screws into; larger for two parts of a body screwed together: the same profile and
   *  pitch round a wider circle. */
  major?: number;
}

/** The threaded rod between `from` and `to`. The caller owns the solid. */
export function threadSolid(wasm: any, o: ThreadOptions): any {
  const h = o.to - o.from;
  if (!(h > 0)) throw new Error(`threadSolid: to (${o.to}) must be above from (${o.from})`);
  const twist = (360 * h) / THREAD.pitch;
  const seg = o.segments ?? SEGMENTS;
  // One slice per point turned: each slice's points land on the angles of the one below, so the
  // flanks are made of true 45° facets. Any other step tilts the facets at the crest's edge (to
  // 40° at a 4° step over 2° points).
  const steps = Math.max(1, Math.round((twist / 360) * seg));
  return withScope((keep) => {
    const cs = keep(csOf(wasm, threadRing(o.from, o.clearance ?? 0, seg, o.major)));
    // A positive twist turns the top counter-clockwise: the right-hand helix the ring describes.
    const rod = keep(extrude(wasm, cs, h, steps, twist));
    return rod.translate([0, 0, o.from]);
  });
}

/** A solid of revolution from an (r, z) outline, r ≥ 0. The caller owns it. */
function turned(wasm: any, rz: [number, number][], segments: number): any {
  return withScope((keep) => revolve(wasm, keep(csOf(wasm, rz)), segments));
}

export interface StubOptions {
  /** mm a side between the stub and the bore: the Fit. */
  clearance: number;
  /** Length from the tip (z = 0) to the stub's top, mm. Default 5.5: 1.5 turns plus the tip. */
  length?: number;
  /** A last stretch, `THREAD.ridgeLength` below the top, `THREAD.ridge` tighter: it clicks to
   *  a stop and does not unscrew when the ornament spins. Default true. */
  ridge?: boolean;
  segments?: number;
  /** `ThreadOptions.major`. */
  major?: number;
}

/**
 * The male stub, tip on z = 0 and pointing down, its top at z = `length` where the part it
 * belongs to carries on. The tip's teeth are chamfered 45°; the core is whole to the tip. With
 * `ridge`, the top `THREAD.ridgeLength` is the thread `THREAD.ridge` tighter, coming in at 45° so
 * it prints and so the screw meets it gradually. The caller owns the solid.
 */
export function threadStub(wasm: any, o: StubOptions): any {
  const L = o.length ?? 5.5;
  const c = o.clearance;
  const seg = o.segments ?? SEGMENTS;
  const rMaj = (o.major ?? THREAD.major) / 2;
  const rodOpts = { from: 0, to: L, segments: seg, ...(o.major === undefined ? {} : { major: o.major }) };
  return withScope((keep) => {
    const rod = keep(threadSolid(wasm, { ...rodOpts, clearance: c }));
    // Tip chamfer: no tooth outside a 45° cone that starts THREAD.tipChamfer inside the crest.
    const r0 = rMaj - c - THREAD.tipChamfer;
    const tip = keep(turned(wasm, [[0, -1], [r0 - 1, -1], [r0 + L + 2, L + 2], [0, L + 2]], seg));
    if (!(o.ridge ?? true)) return rod.intersect(tip);
    const stub = keep(rod.intersect(tip));
    const tight = keep(threadSolid(wasm, { ...rodOpts, clearance: c - THREAD.ridge }));
    // Allowed only above a 45° cone that crosses the core at the ridge's start. It starts inside
    // the core, so no face of it lies on one of the stub's (coincident faces leave slivers).
    const z0 = L - THREAD.ridgeLength;
    const rc = rMaj - THREAD.depth - c;
    const zone = keep(turned(wasm, [[0, z0 - 1], [rc - 1, z0 - 1], [rc + L + 2, z0 + L + 2], [0, z0 + L + 2]], seg));
    return stub.add(keep(tight.intersect(zone)));
  });
}

export interface BoreOptions {
  /** Where the threaded hole starts and ends, mm. `to` is the mouth, where the stub goes in. */
  from: number;
  to: number;
  segments?: number;
  /** `ThreadOptions.major`. */
  major?: number;
}

/**
 * What to subtract from a part to make the bore: the nominal thread from `from` to `to`, a little
 * past both, and a 45° lead-in `THREAD.boreLeadIn` deep at the mouth, which is also the seat a
 * 45° collar settles on. The caller owns the solid.
 */
export function threadBore(wasm: any, o: BoreOptions): any {
  const seg = o.segments ?? SEGMENTS;
  return withScope((keep) => {
    const rMaj = (o.major ?? THREAD.major) / 2;
    const rod = keep(threadSolid(wasm, { from: o.from - 0.5, to: o.to + 0.5, segments: seg, ...(o.major === undefined ? {} : { major: o.major }) }));
    // The cone starts well inside the rod's core, so it shares no face with it.
    const z = o.to - THREAD.boreLeadIn;
    const mouth = keep(turned(wasm, [[0, z - 2], [rMaj - 2, z - 2], [rMaj + 2, z + 2], [0, z + 2]], seg));
    return rod.add(mouth);
  });
}

/** Radii a part that holds a bore or a stub needs to know, mm. */
export const THREAD_RADII = {
  /** Outside of a stub's teeth, nominal. */
  major: R_MAJ,
  /** The stub's core; the bore's teeth reach in this far. */
  minor: R_MIN,
} as const;
