// Things shown with a gift and never printed.
import type { Prop } from '../gift';
import type { Kit } from './kit';
import { SPLIT, type Ring } from './ring';

export const STEEL = '#b9bdc4';
export const GOLD = '#d9a441';

/** The view that shows a gift with its key ring, and the one its card's picture is taken in. */
export const WITH_RING = 'card';

/** Half as thick as the wire of a split ring, and from one of its two turns to the next, mm. */
const WIRE = 0.5;
const COIL_STEP = 1;

/**
 * A split key ring in the hole `ring` of a part `thick` mm thick there, its middle at height `z`. It
 * goes down through the hole and round the edge, standing on edge as a ring does when the gift hangs
 * from it, and leans as far as the hole lets it, so one sees that it is round. It reaches below the
 * gift, so it is shown only where the gift is not lying on something.
 */
export function keyRing(k: Kit, ring: Ring | null, thick: number, z = thick / 2, R = SPLIT): Prop[] {
  if (!ring) return [];
  const wire = k.lathe(k.circle(WIRE, R, 0, 20), 96);
  const coil = wire.move(0, 0, COIL_STEP / 2).add(wire.move(0, 0, -COIL_STEP / 2));
  // How far it may lean before it touches the hole's rim, where it comes out of it.
  const fits = (deg: number) => {
    const lean = (deg * Math.PI) / 180;
    const s = (thick / 2 + WIRE) / Math.cos(lean);
    return s < R && Math.hypot(s * Math.sin(lean) + WIRE + COIL_STEP / 2, R - Math.sqrt(R * R - s * s)) <= ring.r - 0.05;
  };
  let lean = 34;
  while (lean > 0 && !fits(lean)) lean -= 2;
  const yaw = Math.atan2(ring.out[1], ring.out[0]);
  // To the side that opens it to someone looking from the front, from above.
  const side = Math.sin(yaw) * 0.12 - Math.cos(yaw) * 0.53 > 0 ? -1 : 1;
  const solid = coil.move(R, 0, 0).turn(90 + side * lean, 0, 0).turn(0, 0, (yaw * 180) / Math.PI).move(...ring.at, z);
  return [{ solid, colour: STEEL, finish: 'metal', views: [WITH_RING] }];
}
