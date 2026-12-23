// A hinge that prints in one piece with the two halves it joins, lying flat and open. Knuckles take
// turns along the x axis: the outer ones carry the pin and belong to one half, the ones between
// turn on it and belong to the other.
import { FOOT, type Kit } from '../kit/kit';
import type { Solid } from '../kit/solid';

/** Air round the pin, and between two knuckles, mm: wide enough not to fuse, tight enough not to
 *  rattle. The pin sags a little where it is printed over nothing, so it gets SAG more below. */
export const PLAY = 0.3;
export const AXIAL = 0.35;
const SAG = 0.1;
/** Of a hinge that stops: how far a knuckle's foot goes, share of its radius, and the air before it. */
const HEEL = 0.55;
const HEEL_AIR = 0.5;
/** So far past flat it turns, degrees; the play in it adds a few. */
export const LEAN = 12;
/** Longest knuckle that turns, mm: the pin is printed over nothing through it. */
const SPAN = 11.2;

export interface HingeOptions {
  /** Height of the axis above the plate. The axis is y = 0. */
  axis: number;
  /** Radius of the knuckles, and of the pin. */
  r: number;
  pin: number;
  /** How thick the arms are that join a knuckle to its half. */
  arm: number;
  /** How far from the axis the halves begin: arms run that far, and a little into the half. */
  reach: number;
  /** Knuckles from left to right: where each begins and ends, in x. A loose one has no arm: only the
   *  pin holds it, so it must be one of those that carry the pin. */
  knuckles: { x0: number; x1: number; loose?: boolean }[];
  /** Each half reaches in under the knuckles of the other: folded up, hardly a gap shows along the
   *  edge, and turned a little past flat (LEAN degrees) the two meet and the hinge stops. */
  stops?: boolean;
}
export interface Hinge {
  /** Knuckles 1, 3, 5... with the pin: they join the half at y < 0. */
  fixed: Solid;
  /** Knuckles 2, 4...: they join the half at y > 0. */
  turning: Solid;
}

/** An odd number of knuckles over a width: as few as the stretches of pin allow, near even. */
export function evenKnuckles(width: number): { x0: number; x1: number }[] {
  let n = 5;
  while ((width - (n - 1) * AXIAL) / n > SPAN * 1.12) n += 2;
  const free = width - (n - 1) * AXIAL;
  const turning = Math.min(free / n, SPAN);
  const fixed = (free - turning * ((n - 1) / 2)) / ((n + 1) / 2);
  let x = -width / 2;
  return Array.from({ length: n }, (_, i) => {
    const x0 = x;
    const x1 = x0 + (i % 2 ? turning : fixed);
    x = x1 + AXIAL;
    return { x0, x1 };
  });
}

/** The nearest a half may come to the axis beside a knuckle of the other half. */
export const clearOf = (r: number): number => r + AXIAL;

export function hinge(k: Kit, o: HingeOptions): Hinge {
  const { axis: a, r } = o;
  /** Drawn from the side (y across, z up), made from x0 to x1. */
  const along = (s: ReturnType<Kit['rect']>, x0: number, x1: number): Solid => k.prism(s, 0, x1 - x0).turn(90, 0, 90).move(x0);
  // Under a barrel the wall goes down at 45 degrees to a foot on the plate: no support.
  const foot = Math.max(0.3, r * Math.SQRT2 - a);
  const q = r * Math.SQRT1_2;
  const heel = r * HEEL;
  /** What reaches in under the other's knuckles, just outside the circle they turn in. */
  const apron = (side: 1 | -1): Solid => {
    const at = heel + HEEL_AIR;
    const up = a - Math.sqrt(clearOf(r) ** 2 - at * at);
    const s = [[at + FOOT, 0], [o.reach + 1, 0], [o.reach + 1, o.arm], [o.reach, o.arm], [o.reach, up + o.reach - at], [at, up], [at, FOOT]];
    return along(k.shape(s.map(([y, z]) => [side * y!, z!] as [number, number])), o.knuckles[0]!.x0, o.knuckles[o.knuckles.length - 1]!.x1);
  };
  const make = (side: 1 | -1): Solid => {
    const parts = o.knuckles.flatMap(({ x0, x1, loose }, i) => {
      if ((i % 2 ? 1 : -1) !== side) return [];
      const L = x1 - x0;
      const arm = loose ? [[side * foot, 0], [side * q, a - q]] : [[side * (o.reach + 1), 0], [side * (o.reach + 1), o.arm], [side * q, o.arm]];
      const under: number[][] = o.stops ? [[-side * heel, FOOT], [-side * (heel - FOOT), 0]] : [[-side * foot, 0]];
      const back = o.stops ? [-side * heel, a - Math.sqrt(r * r - heel * heel)] : [-side * q, a - q];
      const low = k.shape([...under, ...arm, [side * q, a + 0.01], back].map(([y, z]) => [y!, z!] as [number, number]));
      // Its ends come in at the plate, or the first layers of two knuckles would melt together.
      const ends = k.prism(k.shape([[x0 + FOOT, 0], [x1 - FOOT, 0], [x1, FOOT], [x1, 20], [x0, 20], [x0, FOOT]]), -20, 40).turn(90, 0, 0);
      const web = along(low, x0, x1).and(ends);
      // The ends of a barrel come in a little too, so the knuckles read as beads on a string.
      const round = [[r, 0.45], [r - 0.45, 0]].map(([q, d]) => k.rod(q!, [x0 + d!, 0, a], [x1 - d!, 0, a], 40).m);
      const barrel = k.solid(k.wasm.Manifold.hull(round));
      return [web.add(barrel)];
    });
    const all = k.join(...parts, ...(o.stops ? [apron(side)] : []));
    if (side < 0) return all.add(k.rod(o.pin, [o.knuckles[0]!.x0 + 1, 0, a], [o.knuckles[o.knuckles.length - 1]!.x1 - 1, 0, a], 32));
    const hole = k.circle(o.pin + PLAY, 0, a, 32);
    return all.sub(along(k.hull(hole, hole.move(0, -SAG)), o.knuckles[0]!.x0, o.knuckles[o.knuckles.length - 1]!.x1));
  };
  return { fixed: make(-1), turning: make(1) };
}
