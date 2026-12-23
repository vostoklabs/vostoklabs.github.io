// A soft cushion that holds finger rings upright, and the rings shown in it. For every ring box.
import type { Prop } from '../gift';
import type { Kit } from '../kit/kit';
import { GOLD, STEEL } from '../kit/props';
import type { Pt, Section } from '../kit/section';
import type { Solid } from '../kit/solid';

/** How high the cushion is, and the air between it and the walls round it, mm. */
export const CUSHION = 12.4;
export const CUSHION_AIR = 0.3;
/** The free height a box needs above its floor: the largest ring is 35 tall, stone and all. */
export const RING_ROOM = 36;
/** In a box so deep that the ring would lie low in it, the cushion stands higher and leaves room for a ring of
 *  this height: 19 inside with a stone 8 high, or 22 inside with one 4 high. */
export const RING_TALL = 31;
/** The bottom of the slit above the floor: next to nothing, for every bit of it makes the box higher. */
const UNDER = 0.8;
/** The slit is round below, a little rounder than the largest ring. */
const SLIT_R = 13.8;
/** From the middle of one ring to the next, and the least of the cushion left round a slit. */
const APART = 12;
const WEB = 1.2;
/** How far the lower edge of a cushion is cut back: [in, up]. */
type Foot = [number, number];
/** The pillow dips to the slit, this deep and this far to each side, as cloth folds in round a ring. */
const FOLD = { deep: 2.6, wide: 3.2 };
/** What the customer may say about the ring, the same words in every box. */
export const RING_BAND = { kind: 'slide', key: 'band', label: 'Ring band', in: 'size', min: 2, max: 8, step: 0.5, help: 'How wide the ring is. Measure it, or leave it.' } as const;

/** How much higher a cushion stands in a box with `free` mm of height above its floor. */
export const liftIn = (free: number): number => Math.max(0, free - RING_TALL - UNDER - 0.4);

/** How wide a slit is for a ring whose band is `band` wide, and half its length `z` above the foot. */
const slitFor = (band: number) => band + 0.4;
const reach = (z: number) => Math.sqrt(Math.max(0, SLIT_R ** 2 - (SLIT_R + UNDER - z) ** 2));

/**
 * Where `n` rings stand in a cushion that fills `room`, behind each other and as near to y = `mid` as may be:
 * round every slit at least WEB of the cushion is left, all the way down to its foot. Null when there is
 * no such place: the box then grows.
 */
export function slitsIn(k: Kit, room: Section, band: number, n: number, mid: number, foot: Foot): Pt[] | null {
  const free = [1, 2.5, 4, CUSHION].map((z) => ({ z, in: room.grow(-CUSHION_AIR - WEB - foot[0] * Math.max(0, 1 - z / foot[1])) }));
  const fits = ([x, y]: Pt) => free.every((f) => f.in.holds(k.rect(2 * reach(f.z), slitFor(band), 0, x, y), 0.01));
  for (let i = 0; i < 80; i++) {
    const y = mid + (i % 2 ? 0.25 : -0.25) * Math.ceil(i / 2);
    const slits = Array.from({ length: n }, (_, j): Pt => [0, y + ((n - 1) / 2 - j) * APART]);
    if (slits.every(fits)) return slits;
  }
  return null;
}

/**
 * A pillow that fills `room`, its foot on z = 0, with a slit at each of `slits` for a ring whose band is
 * `band` wide. A slit runs along x and is round below, so every ring rolls to its middle by itself.
 * `foot` is how far its lower edge is cut back, where the box's floor is rounded. `lift` makes it so much
 * higher, and the rings with it.
 */
export function cushion(k: Kit, room: Section, band: number, slits: Pt[], foot: Foot, lift = 0): Solid {
  const shape = room.grow(-CUSHION_AIR);
  const wide = slitFor(band);
  const coins = slits.map(([x, y]) => k.rod(SLIT_R, [x, y - wide / 2, UNDER + SLIT_R], [x, y + wide / 2, UNDER + SLIT_R], 96));
  // Three small ribs reach across the air and hold the cushion, at its sides and its front. They end under
  // its edge, where one does not see them.
  const rim = shape.rings().flat() as Pt[];
  const most = (way: (p: Pt) => number) => rim.reduce((a, b) => (way(b) > way(a) ? b : a));
  const at = [most(([x]) => -x), most(([x]) => x), most(([, y]) => -y)];
  const ribs = k.prism(k.union(...at.map(([x, y]) => k.circle(1.6, x, y, 24))).and(shape.grow(CUSHION_AIR)), foot[1], lift + 1.2);
  // It folds in round all the slits together, so what is between two of them is level; and its edge stays even.
  const [x0, half] = [slits[0]![0], reach(CUSHION - FOLD.deep)];
  const [low, high] = [Math.min(...slits.map(([, y]) => y)) - wide / 2, Math.max(...slits.map(([, y]) => y)) + wide / 2];
  const fold = (x: number, y: number, puffed: number) => {
    const [along, across] = [Math.max(0, Math.abs(x - x0) - half + 2), Math.max(0, low - y, y - high)];
    return -FOLD.deep * (1 - (1 - puffed) ** 6) * Math.exp(-((across / FOLD.wide) ** 2) - (along / 5) ** 2);
  };
  const wall = foot[1] + 0.4;
  // Blown up wider than it is, then cut to size: its edge is then a soft, even line.
  const pillow = k.puff(shape.grow(1.6), 0, CUSHION, { roundness: 2.2, wall, relief: fold, step: 0.5 });
  const body = pillow.sub(...coins).move(0, 0, lift);
  return (lift ? body.add(k.prism(shape.grow(1.6), 0, lift)) : body)
    .and(k.plate(shape, 0, lift + CUSHION * 2, { bottom: { r: foot[0], h: foot[1] } }))
    .add(ribs);
}

/** A ring with a stone standing in the slit at [x, y] of a cushion whose foot is at `z`, shown in `views`. */
export function ringIn(k: Kit, [x, y]: [number, number], z: number, band: number, views: string[], silver = false): Prop[] {
  const inside = 17.3;
  const thick = 1.8;
  const stone = 6;
  const R = inside / 2 + thick;
  const hoop = k.lathe(k.rect(thick, band, Math.min(thick, band) * 0.4, inside / 2 + thick / 2, 0), 96).turn(90, 0, 0).move(0, 0, R);
  const s = stone / 2;
  const top = 2 * R - 0.4;
  const gem = k.lathe(k.shape([[0, 0], [s, stone * 0.55], [s, stone * 0.68], [s * 0.6, stone], [0, stone]]), 10).move(0, 0, top);
  // It sits in a small cup on the hoop.
  const cup = k.lathe(k.shape([[0, -0.6], [0.8, -0.6], [s * 0.78, stone * 0.42], [s * 0.6, stone * 0.42], [0, 0.6]]), 40).move(0, 0, top);
  return [
    { solid: hoop.add(cup).move(x, y, z + UNDER), colour: silver ? STEEL : GOLD, finish: 'metal', views },
    { solid: gem.move(x, y, z + UNDER), colour: '#e9f4ff', finish: 'gloss', views },
  ];
}
