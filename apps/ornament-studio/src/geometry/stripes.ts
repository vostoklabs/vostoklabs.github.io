// A body in two colours: stripes that spiral from the foot to the shoulder, like a candy cane.
//
// The stripes are a region of space, not a shape of their own: `count` sectors of a ring round the
// axis, half the circle in all, extruded up the body with a twist. The body is split by it into
// two closed parts, each printed in its own filament: what lies outside the region keeps the body
// colour, what lies inside takes the stripes'. The split is the last cut, so the relief, the
// cavity, the bore and the words' pockets are in both parts as they were in one.
//
// The cost is in the printing, not the geometry: every layer the stripes cross holds both colours,
// so the printer changes filament on every layer, about 350 times on a 70 mm ball. The estimate
// under Download counts it from the two parts' heights (`estimatePrint`).
import { csOf, extrude, withScope } from '@vostok/manifold';

export interface StripeOptions {
  /** Stripes of the second colour round the body; as many of the body colour lie between. */
  count: number;
  /** Degrees the stripes turn from the foot to `height`. 0: straight up. */
  twist: number;
  /** Where the stripes stop, mm above the foot: the shoulder, so the neck under the hanger's cap
   *  stays the body's colour. */
  height: number;
  /** Past the widest point of the body, mm from the axis. */
  radius: number;
}

/** mm round the axis the stripes leave alone: a sector cannot come to a point there, and the
 *  middle of the foot is out of sight. */
const AXIS = 0.5;

/** The stripe region as one solid (the caller owns it). Its sectors start on the +x side, so the
 *  front of the ball (−y, as the stage shows it) meets a stripe's edge, not its middle. */
export function stripeRegion(wasm: any, o: StripeOptions): any {
  const n = Math.max(1, Math.round(o.count));
  const R = o.radius;
  const width = Math.PI / n;
  // An arc point every 3°, at least four a sector.
  const per = Math.max(4, Math.ceil(width / ((3 * Math.PI) / 180)));
  const rings: [number, number][][] = [];
  for (let k = 0; k < n; k++) {
    const a0 = (2 * Math.PI * k) / n;
    const ring: [number, number][] = [];
    for (let i = 0; i <= per; i++) {
      const a = a0 + (width * i) / per;
      ring.push([R * Math.cos(a), R * Math.sin(a)]);
    }
    for (let i = per; i >= 0; i--) {
      const a = a0 + (width * i) / per;
      ring.push([AXIS * Math.cos(a), AXIS * Math.sin(a)]);
    }
    rings.push(ring);
  }
  // A division every 2° of twist keeps the edges smooth; at least one.
  const divisions = Math.max(1, Math.ceil(Math.abs(o.twist) / 2));
  return withScope((keep) => {
    const cs = keep(csOf(wasm, rings));
    // The glue twists clockwise looking down for a positive angle; the stripes lean the other way,
    // up and to the right as the stage shows them.
    return extrude(wasm, cs, o.height, divisions, -o.twist);
  });
}

/** The body split by the region: `plain` keeps the body colour, `stripes` the second. Both are
 *  the caller's; `body` and `region` are left as they were. */
export function splitStripes(body: any, region: any): { plain: any; stripes: any } {
  return { plain: body.subtract(region), stripes: body.intersect(region) };
}

/** The settings the app offers, mm and degrees: a stripe about this wide at the widest point, and
 *  this much twist from the foot to the shoulder. */
export const STRIPES = {
  /** Stripes of the second colour: as many as make each about `widthAtWaist` mm across. */
  widthAtWaist: 9,
  countMin: 3,
  countMax: 16,
  twist: 180,
} as const;

/** How many stripes a body of widest radius `maxR` gets: each about `STRIPES.widthAtWaist` mm
 *  wide at its widest point (two stripes, one of each colour, a period). */
export function stripeCount(maxR: number): number {
  const n = Math.round((2 * Math.PI * maxR) / (2 * STRIPES.widthAtWaist));
  return Math.max(STRIPES.countMin, Math.min(STRIPES.countMax, n));
}
