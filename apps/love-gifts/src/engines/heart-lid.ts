// What the heart boxes share: a tub, and a lid that is one thick, soft slab and drops over the wall
// on a groove underneath. And what is shown of them: the lid leaning on the open box, and the
// wrapped sweets inside.
import { extrude } from '@vostok/manifold';
import type { Pose, Prop } from '../gift';
import type { Kit } from '../kit/kit';
import { GOLD } from '../kit/props';
import type { Pt, Section } from '../kit/section';
import type { Solid, V3 } from '../kit/solid';
import { bend, loft, type Step } from './loft';

const WALL = 2.4;
export const FLOOR = 2;
/** The lid, and how deep the wall goes into it. */
export const LID = 8;
export const GROOVE = 4.6;
/** From the edge of the lid, before any lace, in to the wall. */
const SKIRT = 2.2;
/** How far the ribs that hold the lid stand out of the part of it that goes into the box: at a normal fit
 *  they bite a hair into the wall. */
const RIB = 0.3;

export interface Tub {
  /** The wall, outside and inside. */
  outer: Section;
  inner: Section;
  /** How high the wall is, and up to where its outside shows under the lid. */
  h: number;
  under: number;
  floor: number;
  solid: Solid;
}

/** The inside of a box whose lid has the edge `over`. */
export const insideOf = (over: Section): Section => over.grow(-SKIRT - WALL).roundOut(5);

/** The box under a lid with the edge `over`, `closed` high with its lid on. `ribbed` is its outside
 *  up to where the lid begins, when that is not smooth. */
export function tub(k: Kit, over: Section, closed: number, floor = FLOOR, ribbed?: (outer: Section) => Section): Tub {
  const outer = over.grow(-SKIRT);
  const inner = insideOf(over);
  const h = closed - (LID - GROOVE);
  const under = h - GROOVE - 1;
  const skin = ribbed?.(outer) ?? outer;
  const solid = loft(k, [
    { of: skin, steps: [...bend([2, 0], [0, 3.4], 'start', 36), [0, ribbed ? under : h - 0.6]] },
    { of: outer, steps: [...(ribbed ? [[0, under + 1], [0, h - 0.6]] as Step[] : []), [0.5, h]] },
    { of: inner, soft: 3, steps: [[-0.6, h], [0, h - 0.6], ...bend([3, floor], [0, floor + 3], 'start', 25).reverse()] },
  ]);
  return { outer, inner, h, under, floor, solid };
}

/** The lid, lying as it prints: one skin, under the middle, up into the groove, down inside the skirt, and
 *  over `top`, whose upper edge comes in by `edge` from `edge` below. Four upright ribs inside the box, each
 *  across from another, hold it on. */
export function lidOn(k: Kit, t: Tub, top: Section, edge: number, fit: unknown): Solid {
  const gap = { loose: 0.35, normal: 0.25, tight: 0.18 }[String(fit)] ?? 0.25;
  const inside = t.inner.grow(-gap);
  const rim = inside.rings().flat();
  const ribs = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => {
    const far = (p: Pt) => x! * p[0] + y! * p[1];
    const [a, b] = rim.reduce((p, q) => (far(q) > far(p) ? q : p));
    const by = (RIB - 1.2) * Math.SQRT1_2;
    return k.circle(1.2, a + x! * by, b + y! * by);
  });
  return loft(k, [
    { of: inside, soft: 3, steps: [[0.6, 0], [0, 0.8], [0, GROOVE]] },
    { of: t.outer.grow(gap + 0.1), steps: [[0, GROOVE], [0, 0.6], [-0.4, 0]] },
    { of: top, steps: [[0.4, 0], [0, 0.4], ...bend([0, LID - edge], [edge, LID], 'end')] },
  ]).add(k.plate(k.union(...ribs), 0, GROOVE + 0.2, { bottom: { r: 0.6, h: 0.8 } }));
}

/** Where a lid that prints `dx` to the right of its box is when it is on it, and when it is off. */
export const shown = (dx: number, lid: Section, t: Tub): { closed: Pose; open: Pose } => ({ closed: { move: [-dx, 0, t.h - GROOVE] }, open: propped(dx, lid, t.outer, t.h) });

/** The lid taken off: one side on the table, the other resting on the rim of the box. One that is
 *  too small for so tall a box lies beside it. */
function propped(dx: number, lid: Section, wall: Section, boxH: number): Pose {
  const [yaw, toward] = [-12, -14];
  const rad = Math.PI / 180;
  const d: Pt = [Math.cos(toward * rad), Math.sin(toward * rad)];
  const far = (p: Pt) => p[0] * d[0] + p[1] * d[1];
  const side = (p: Pt) => p[1] * d[0] - p[0] * d[1];
  const reach = lid.turn(yaw).rings().flat().map(far);
  const rim = wall.rings().flat().reduce((a, b) => (far(b) > far(a) ? b : a));
  const low = Math.max(...reach);
  const at = (f: number, s: number, z: number): V3 => [f * d[0] - s * d[1] - dx, f * d[1] + s * d[0], z];
  const lean = (boxH + 0.4) / ((low - Math.min(...reach)) * 0.8);
  if (lean > 0.8) return { turn: [0, 0, yaw], about: [dx, 0, 0], move: at(far(rim) - Math.min(...reach) + 6, side(rim), 0) };
  const tilt = Math.asin(lean);
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  // Tilted towards `d`, whatever way the lid itself is turned: Rz(toward) Ry(tilt) Rz(yaw - toward).
  const [ct, st, cy, sy] = [d[0], d[1], Math.cos((yaw - toward) * rad), Math.sin((yaw - toward) * rad)];
  const turn: V3 = [Math.atan2(s * sy, c), Math.asin(s * cy), Math.atan2(st * c * cy + ct * sy, ct * c * cy - st * sy)].map((x) => x / rad) as V3;
  const z = low * s;
  return { turn, about: [dx, 0, 0], move: at(far(rim) - (z - boxH - 0.4) * (c / s), side(rim) + 4, z) };
}

/** The most round things `pitch` apart whose middles may be anywhere in `room`: level rows, each half a
 *  step off the one below, the same left and right, and as far from the edge as so many can be. */
export function packed(room: Section, pitch: number): Pt[] {
  let best: Pt[] = [];
  for (let inset = 0; inset < pitch; inset += 1) {
    const free = room.grow(-inset).simplify(0.1);
    if (free.empty()) break;
    const rings = free.rings();
    const b = free.box();
    const holds = (x: number, y: number) => {
      let is = false;
      for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [[ax, ay], [bx, by]] = [r[j]!, r[i]!];
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) is = !is;
      }
      return is;
    };
    let most: Pt[] = [];
    // From the point of the heart up, with one or two in the first row.
    for (const first of [0, 1]) for (let y0 = b.y0; y0 < b.y0 + pitch * 1.6; y0 += 1) for (const up of [0.867, 1]) {
      const at: Pt[] = [];
      for (let y = y0, j = first; y < b.y1; y += up * pitch, j++) for (let x = j % 2 ? pitch / 2 : 0; x < b.x1; x += pitch) {
        if (holds(x, y) && holds(-x, y)) at.push(...(x ? [[-x, y], [x, y]] as Pt[] : [[x, y]] as Pt[]));
      }
      if (at.length > most.length) most = at;
    }
    if (most.length < best.length) break;
    best = most;
  }
  return best;
}

/** Wrapped sweets and foil hearts, for the picture only: a box full of them, up to its rim. With `words` on
 *  the floor most are gone: those left lie behind the words, seen from the front and a little from the left, and two on
 *  the `table`. */
export function sweets(k: Kit, t: Pick<Tub, 'inner' | 'h' | 'floor'>, words: Section | null, table = true): Prop[] {
  const star = k.shape(Array.from({ length: 18 }, (_, i): Pt => {
    const [r, a] = [i % 2 ? 1.5 : 2.3, (i * Math.PI) / 9];
    return [r * Math.cos(a), r * Math.sin(a)];
  }));
  // The twisted ends: a pleated star that opens out.
  const twist = k.solid(extrude(k.wasm, star.cs, 5.4, 0, 0, [2.5, 2.5])).move(0, 0, 6.2);
  const candy = k.join(k.ball(1, [0, 0, 0], 26).scale(6.8, 6.8, 7.6), twist, twist.flip([0, 0, 1])).turn(90, 0, 0).scale(0.86);
  const foil = k.puff(k.heart(14.5, { tip: 0.12 }), 0, 7, { wall: 1.4, step: 1 }).move(0, 0, -3.5);
  const kinds: [Solid, string, 'gloss' | 'metal'][] = [[candy, GOLD, 'gloss'], [foil, '#c94a5a', 'metal'], [candy, '#ee9db1', 'gloss'], [candy, '#f6d9d3', 'gloss'], [foil, GOLD, 'metal']];
  /** One more, its middle at (x, y, z). Its ends lie between its neighbours. */
  const lay = (n: number, x: number, y: number, z: number, yaw = [30, 90, 150][(n * 5) % 3]! + ((n * 7) % 13) - 6) => {
    const of = (n * 3) % kinds.length;
    const solid = kinds[of]![0];
    return { of, solid: (solid === foil ? solid.turn(((n * 5) % 13) - 6, ((n * 7) % 15) - 7, ((n * 53) % 70) - 35) : solid.turn(0, ((n * 37) % 15) - 7, yaw)).move(x, y, z) };
  };
  const b = t.inner.box();
  const read = words && k.hull(words, words.move(0, -b.h), words.move(-b.h / 2, -b.h)).grow(10);
  const spots = packed(t.inner.grow(-6.6), 13.4).filter(([x, y]) => !read?.holds(k.circle(0.2, x, y, 6), 0.01));
  const inBox = spots.map(([x, y], n) => (words ? lay(n + 1, x, y, t.floor + 5.6) : lay(n, x, y, t.h - 6.4 + ((n * 5) % 4) * 0.8)));
  const eaten = words && table ? [lay(0, b.x0 + b.w * 0.13, b.y0 + b.h * 0.06, 5.8, 20), lay(2, b.x0 + b.w * 0.3, b.y0 - b.h * 0.08, 3.5)] : [];
  // The end of a wrapper that would go through the wall is cut off there.
  const room = k.prism(t.inner.grow(-0.2), 0, t.h + 9);
  return kinds.flatMap(([, colour, finish], i): Prop[] => {
    const [ins, outs] = [inBox, eaten].map((all) => all.filter((q) => q.of === i).map((q) => q.solid)) as [Solid[], Solid[]];
    return ins.length + outs.length ? [{ solid: k.join(k.join(...ins).and(room), ...outs), colour, finish, views: ['open'] }] : [];
  });
}
