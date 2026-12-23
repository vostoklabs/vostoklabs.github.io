// Ribbon that prints: bands that go round a box and hook under it, and a bow of four loops in two halves
// that sit across each other. All of it is drawn from the side and printed lying on its edge, so
// every loop comes out round and nothing needs a support.
import type { Kit } from '../kit/kit';
import type { Pt, Section } from '../kit/section';
import type { Solid } from '../kit/solid';

/** The ribbon round a box: how wide, and how thick beside the box and over its lid. */
export const RIBBON = 16.4;
export const THICK = 2.4;
export const TOP = 2.8;
/** The hook at each end of it: how far it reaches under the box, and how high the notch for it is. */
const TOOTH = 0.8;
const NOTCH = 1.6;
/** Where two cross each gives way to the other: the lower one keeps this much, for the peg's hole takes most
 *  of its width. */
const LAP = 1.5;
/** The ribbon of the bow: as wide as leaves the band 3 mm of plastic on both sides of the peg, and thinner. */
export const BOW = 10;
const FINE = 1.6;
/** The strap of the lower half, which the upper one sits on: how thick it is. */
const STRAP = 2.4;
/** The peg under the bow: thick, and as wide as the ribbon, so that it is in the middle either way round. */
export const PEG = 4.6;
/** Air between the two halves, mm. */
const AIR = 0.15;

export interface Bow {
  /** Both lie on the plate, drawn in x and y, as high as the ribbon is wide. Their y = 0 is the underside of the bow. */
  upper: Solid;
  lower: Solid;
}

/**
 * One band over a box and down two sides of it, drawn standing on y = 0 as it goes on: `inside` from the
 * middle to its legs, `top` high under it, its ends `lift` off the table. The one that goes `over` the
 * other is cut away below where they cross, the lower one above. Both have a hole there for the peg of a bow
 * that runs along the lower one.
 */
export function band(k: Kit, inside: number, top: number, lift: number, over: boolean): Solid {
  const w = 2 * (inside + THICK);
  const hook = k.shape([[inside + 0.5, lift], [inside + 0.5, NOTCH - 0.25], [inside, NOTCH - 0.25], [inside - TOOTH, NOTCH - 0.73], [inside - TOOTH, lift]]);
  const flat = k
    .rect(w, top + TOP - lift, 2, 0, (top + TOP + lift) / 2)
    .sub(k.rect(2 * inside, 2 * top, 0.2), k.rect(2 * w, 2, 0, 0, lift - 1))
    .add(hook, hook.flipX())
    .sub(k.rect(RIBBON + 0.4, 9, 0, 0, top + LAP + (over ? 0.05 - 4.5 : 4.5 - 0.05)));
  const [along, across] = over ? [BOW + 0.3, PEG + 0.7] : [PEG + 0.7, BOW + 0.3];
  return k.plate(flat, 0, RIBBON, { top: 0.4, bottom: 0.4 }).sub(k.prism(k.rect(along, 20, 0, 0, top), (RIBBON - across) / 2, across));
}

/** What the hook on the right goes into: cut out of a wall whose face is x = 0, `wide` wide. It slopes only a
 *  little, so a ribbon that is pulled up holds, and one whose end is pulled out lets go. */
export function notch(k: Kit, wide: number): Solid {
  const deep = -TOOTH - 0.2;
  return k.prism(k.shape([[1, -1], [1, NOTCH], [0, NOTCH], [deep, NOTCH - 0.6], [deep, -1]]), -wide / 2, wide).turn(90, 0, 0);
}

/** The outline of one loop to the right: along the ground, round, and back down into the knot. */
function loop(k: Kit, from: number, L: number, H: number, neck: number): Section {
  const at = (x: number, y: number): Pt => [from + x * (L - from), y * H];
  return k.curve([from, 0], [
    [at(0.42, 0), at(1, 0.02), at(1, 0.5)],
    [at(1, 0.84), at(0.84, 1), at(0.62, 1)],
    [at(0.36, 1), at(0.2, 0.62), [from, neck]],
  ]);
}

/**
 * A bow `L` to each side and `H` high. Its upper half carries a peg that goes down through the lower one, `peg`
 * below the bow, and is split so it springs: `grip` is how far each side of it stands out near the end, to
 * hold in its hole.
 */
export function bow(k: Kit, L: number, H: number, peg: number, grip: number): Bow {
  const half = BOW / 2;
  const root = half + AIR;
  const neck = STRAP + 2.6;
  const one = loop(k, root - 0.4, L, H, neck);
  const ribbon = one.sub(one.grow(-FINE));
  const loops = ribbon.add(ribbon.flipX());
  const strap = k.rect(2 * root + 2, STRAP, 0, 0, STRAP / 2);
  // Over the strap of the other half, down on both sides of it, and up into a small loop: the knot.
  const saddle = k.rect(2 * root + 2, neck, 0, 0, neck / 2);
  const eye = k.circle(1).scale(half + 0.6, half * 0.9).move(0, neck + half * 0.9 - 1.2);
  const upper = loops.add(saddle, eye.sub(eye.grow(-FINE))).sub(k.rect(2 * root, 2 * (STRAP + AIR)));
  const [r, low] = [PEG / 2, -peg];
  const side: Pt[] = [[r, neck - 1], [r, low + 5], [r + grip, low + 2.6], [r + grip, low + 1.8], [r - 0.5, low]];
  const pin = k.shape([...side, ...side.map(([x, y]): Pt => [-x, y]).reverse()]).sub(k.rect(1.6, 16, 0.8, 0, low + 0.2));
  const soft = { top: 0.4, bottom: 0.25 };
  const hole = k.prism(k.rect(BOW + 4 * AIR, 20), half - PEG / 2 - 2 * AIR, PEG + 4 * AIR);
  return {
    upper: k.plate(upper.add(pin), 0, BOW, soft),
    lower: k.plate(loops.add(strap).sub(k.rect(2 * root, 99, 0, 0, STRAP + 49.5)), 0, BOW, soft).sub(hole),
  };
}
