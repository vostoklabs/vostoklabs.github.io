// What the cards one gives by hand share: words sized the way the customer asked, and a shape that
// is printed inside its card and snaps out of it with a thumb.
import type { Fitted, FitOptions, Room, Writer } from './stationery';
import type { Kit } from '../kit/kit';
import type { Pt, Section } from '../kit/section';
import type { Solid } from '../kit/solid';

/** Words for one room at `size` times what they get by themselves: larger only while the room holds
 *  them, and never under the smallest letters that print. */
export function sized(w: Writer, text: string, room: Room, o: FitOptions, size: number): Fitted | null {
  const { cap } = w.measure(text, room, o);
  return cap ? w.fit(text, room, { ...o, max: Math.max(o.min ?? 5, cap * size) }) : null;
}

/** The point of a shape that reaches furthest one way (degrees): the tip of an ear, not the dip beside it. */
export function furthest(s: Section, deg: number): Pt {
  const [c, d] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return s.rings().flat().reduce((m, q) => (q[0] * c + q[1] * d > m[0] * c + m[1] * d ? q : m));
}

/** Air between the loose shape and its card. */
const AIR = 0.8;
/** A bridge: as high as two layers, narrowest where it meets the shape, so it breaks off there. */
const BRIDGE = { h: 0.4, neck: 0.8, foot: 1.6, into: 0.6 };
/** Where the bridges are looked for, best first, degrees: out along the diagonals. */
const SIDES = [38, 142, 218, 322, 90, 270, 0, 180];

export interface SnapOut {
  /** What is cut out of the card. */
  hole: Section;
  /** The bridges: the part that stays on the card, and the ends inside the shape. */
  onCard: Solid;
  inShape: Solid;
}
/** Four small bridges between a shape and the card round it. Each stands where the shape reaches
 *  furthest that way, so there is always card on the other side. */
export function snapOut(k: Kit, seat: Section): SnapOut {
  const at: Pt[] = [];
  const bars: Section[] = [];
  for (const deg of SIDES) {
    const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    const p = furthest(seat, deg);
    if (at.length === 4 || at.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 7)) continue;
    at.push(p);
    const to = (out: number, side: number): Pt => [p[0] + c * out - s * side, p[1] + s * out + c * side];
    const [n, f] = [BRIDGE.neck / 2, BRIDGE.foot / 2];
    bars.push(k.shape([to(-BRIDGE.into, -n), to(0, -n), to(AIR + 0.6, -f), to(AIR + 0.6, f), to(0, n), to(-BRIDGE.into, n)]));
  }
  const all = k.union(...bars);
  return { hole: seat.grow(AIR), onCard: k.prism(all.sub(seat), 0, BRIDGE.h), inShape: k.prism(all.and(seat), 0, BRIDGE.h) };
}
