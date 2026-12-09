// The hanger types printed in one piece with the bauble, so there is no thread, no Fit and no
// second plate. The body ends in a finial in place of its neck (`@vostok/turned`'s `BodyFinial`):
// the shoulder sweeps on into a stem, and what the string goes through grows out of that. The
// finial is solid: the bore the cavity carries up through it is filled (`neckPlug`).
//
//   loop     the Built-in loop: the body narrows into a Ø 8.6 stem with a flat top, the seam; on
//            it a bail, the hull of the seam and the ring under its hole, turns round into flat
//            and carries the ring (the screw-in Ring's: Ø 12, a Ø 7 hole, 3.6 thick). From the seam
//            up it is its own part in the hanger's colour (one colour change), or the body's.
//   hole     the Hole: the body ends in a knob, a ball on the stem, closed and round on top, a
//            Ø 4 teardrop through its middle from left to right (as the words face you), so a
//            ribbon loop hangs the words to the room.
//
// Every surface is at least 40° from horizontal but the crown of the loop's hole, which bridges
// (as the screw-in Ring's does); the knob's hole is a teardrop, its roof 45°.
import { csOf, extrude, revolve, withScope } from '@vostok/manifold';
import type { BodyFinial, BodyOutline } from '@vostok/turned';
import { teardrop } from './hanger';

/** The tops printed with the body as a part of their own (the Hole is the body's knob). */
export type HangerTop = 'loop';
export const HANGER_TOPS: readonly HangerTop[] = ['loop'];
export const isHangerTop = (v: unknown): v is HangerTop => HANGER_TOPS.includes(v as HangerTop);
/** What a body that ends in a finial hangs by. A style that prints standing on its neck
 *  (`printsOnNeck`, @vostok/turned) has no finial: it takes the screw-in only (`hangerTypesOf`). */
export type FinialKind = HangerTop | 'hole';
export const isFinial = (v: unknown): v is FinialKind => v === 'hole' || isHangerTop(v);

/** The finials' sizes, mm. */
export const TOPS = {
  /** The body's colour: the bail starts this far down the stem, a hair inside it, so the two
   *  never meet on one face. */
  sink: 0.1,
  /** How the shoulder sweeps into the stem: on inward at its own slope (at least `lean`), the
   *  valley rounded to `sweep`. */
  sweep: { lean: 0.4, radius: 4 },
  /** The loop's stem: Ø 8.6, `straight` up from the sweep to the seam, the seam no lower than
   *  `seam` over where the finial starts (where a neck's top was: 1.4 mm over the top of the filled
   *  bore's cone, so the stem's top is whole). The ring (`HANGER.ring`) stands with its centre
   *  `rise` over the seam, its foot just above it; the bail rises from the seam to `under` below the
   *  ring's hole, its faces 45° from round to flat. */
  loop: { waist: 4.3, straight: 1, seam: 7, outer: 6, inner: 3.5, thickness: 3.6, rise: 6.3, under: 0.3 },
  /** The knob: a ball Ø 11 over a Ø 7.6 stem, standing on a 45° cone where the ball is 45°;
   *  `straight` of stem under it; the teardrop Ø 4 through its centre. */
  knob: { waist: 3.8, straight: 0.6, radius: 5.5, hole: 2 },
} as const;

type Pt = [number, number];

/** The knob's centre over the head's start (h = 0): the stem `straight`, then the 45° cone from
 *  the waist out to the ball's 45° point. */
function knobCentre(): number {
  const { waist, straight, radius: R } = TOPS.knob;
  return straight + 2 * R * Math.SQRT1_2 - waist;
}

/** The body's finial for a hanger type: the stem the shoulder sweeps into and its head. */
export function finialOf(kind: FinialKind): BodyFinial {
  const { lean, radius: sweep } = TOPS.sweep;
  if (kind === 'loop') {
    const { waist, straight, seam } = TOPS.loop;
    return { waist, lean, sweep, rise: seam - straight, head: [[waist, 0], [waist, straight]] };
  }
  const { waist, straight, radius: R } = TOPS.knob;
  const c = knobCentre();
  const head: Pt[] = [[waist, 0], [waist, straight]];
  // Over the 45° point the ball, every 5°, to a point Ø 0.6 on its top (a pole of nothing
  // would leave a ring of zero size in the mesh).
  for (let a = -45; a < 90; a += 5) {
    const t = (a * Math.PI) / 180;
    head.push([R * Math.cos(t), c + R * Math.sin(t)]);
  }
  const top = 0.3;
  head.push([top, c + Math.sqrt(R * R - top * top)]);
  return { waist, lean, sweep, head };
}

/** The `bodyOutline` options a hanger adds: a finial for the tops printed with the body. */
export function finialFor(hanger: unknown): { finial: BodyFinial } | Record<string, never> {
  return isFinial(hanger) ? { finial: finialOf(hanger) } : {};
}

/**
 * Where the string goes through a body ending in a finial, its top at `H` (`BodyOutline.height`):
 * the axis, the height of the hole's middle, and its round part's radius. The loop's runs front to
 * back, the knob's left to right.
 */
export function topHole(kind: FinialKind, outline: Pick<BodyOutline, 'height' | 'finial'>): { axis: 'x' | 'y'; z: number; r: number } {
  if (kind === 'loop') return { axis: 'y', z: outline.height + TOPS.loop.rise, r: TOPS.loop.inner };
  const head = outline.finial?.head;
  if (head === undefined) throw new Error('topHole: the body has no finial');
  return { axis: 'x', z: head + knobCentre(), r: TOPS.knob.hole };
}

/**
 * The plain bore the cavity carries up through the neck, filled from over the top down to where
 * it opens into the cavity. Its underside is a 45° cone to a point, steeper than the cavity's own
 * ceiling (the body's slope rule), and starts a hair above where that ceiling meets the bore; its
 * edge reaches 0.3 mm into the wall so no two faces lie on one another there. It reaches 2 mm over
 * the top, so nothing of the bore is left over it. The caller owns it.
 */
export function neckPlug(wasm: any, outline: Pick<BodyOutline, 'height' | 'boreR' | 'boreBottom'>): any {
  const { height: H, boreR: r, boreBottom: z0 } = outline;
  const out = r + 0.3;
  // At `out` the ceiling (40° or steeper) is at most 0.25 under z0; the plug's edge, 0.3 − lift
  // under z0, stays above it, inside the wall.
  const lift = 0.06;
  const profile: Pt[] = [[0, z0 + lift + r], [out, z0 + lift - (out - r)], [out, H + 2], [0, H + 2]];
  return withScope((keep) => revolve(wasm, keep(csOf(wasm, profile)), 72));
}

/** A circle round (0, 0), counter-clockwise. */
function circle(r: number, n: number): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    return [r * Math.cos(a), r * Math.sin(a)] as Pt;
  });
}

/** A 2D outline in (x, height) given thickness `t`, stood up in the XZ plane, centred on y = 0,
 *  its height 0 at z = `z`. */
function stoodUp(wasm: any, rings: Pt[][], t: number, z: number): any {
  return withScope((keep) => {
    const slab = keep(extrude(wasm, keep(csOf(wasm, rings)), t));
    // (u, v, w) → (u, −w, v): a quarter turn about x.
    return keep(keep(slab.translate([0, 0, -t / 2])).rotate([90, 0, 0])).translate([0, 0, z]);
  });
}

/**
 * The Built-in loop on the stem's flat top at `H`: the ring, and under it the bail, the hull of
 * the stem's top (a disc of the waist's radius) and the ring's part under its hole. The bail's
 * front and back rise from round at 45° to the ring's faces; at its sides it climbs to the ring
 * steeper than 80°, and the ring leaves it at 50°. `sink` > 0: the bail starts that far down the
 * stem and a hair narrower than it (added to the body).
 */
function loopTop(wasm: any, H: number, sink: number): any {
  const { waist, outer: R, inner: r, thickness: T, rise, under } = TOPS.loop;
  const cz = H + rise;
  return withScope((keep) => {
    const ring = keep(stoodUp(wasm, [circle(R, 72)], T, cz));
    const seat = keep(keep(wasm.Manifold.cylinder(0.02, sink > 0 ? waist - 0.02 : waist, sink > 0 ? waist - 0.02 : waist, 72)).translate([0, 0, H - sink]));
    const low = keep(keep(wasm.Manifold.cube([4 * R, 4 * R, cz - r - under - (H - 1)])).translate([-2 * R, -2 * R, H - 1]));
    const foot = keep(ring.intersect(low));
    const bail = keep(wasm.Manifold.hull([seat, foot]));
    const hole = keep(stoodUp(wasm, [circle(r, 60)], T + 2, cz));
    return keep(ring.add(bail)).subtract(hole);
  });
}

/**
 * A top standing on the stem's flat top at `H` (`BodyOutline.height`): everything above `H`, and
 * `sink` mm under it. The caller owns it.
 */
export function buildTop(wasm: any, top: HangerTop, H: number, sink: number): any {
  switch (top) {
    case 'loop': return loopTop(wasm, H, sink);
    default: throw new Error(`buildTop: no top "${String(top)}"`);
  }
}

/** The Hole: the teardrop through the knob, left to right, to subtract from the body. The caller
 *  owns it. */
export function knobHole(wasm: any, outline: Pick<BodyOutline, 'height' | 'finial'>): any {
  const { z, r } = topHole('hole', outline);
  const length = 2 * TOPS.knob.radius + 4;
  return withScope((keep) => {
    const prism = keep(extrude(wasm, keep(csOf(wasm, teardrop(r))), length));
    // (section x, section y, length) → world (y, z, x).
    return keep(keep(prism.translate([0, 0, -length / 2])).rotate([90, 0, 90])).translate([0, 0, z]);
  });
}
