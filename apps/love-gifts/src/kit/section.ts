// A flat shape in millimetres, and what can be done to it. A thin wrapper over manifold's
// CrossSection that registers every result with the build's scope, so nothing a gift draws
// has to be freed by hand.
import { csOf, ringsOf } from '@vostok/manifold';

export type Pt = [number, number];
export type Ring = Pt[];
export type Keep = <T>(x: T) => T;

export interface Box2 {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

/** Straight steps in a full turn of a rounded corner. */
const ROUND = 64;

export class Section {
  constructor(readonly w: any, readonly keep: Keep, readonly cs: any) {}

  private of(cs: any): Section {
    return new Section(this.w, this.keep, this.keep(cs));
  }

  add(...o: Section[]): Section {
    return o.reduce((a, b) => a.of(a.cs.add(b.cs)), this as Section);
  }
  sub(...o: Section[]): Section {
    return o.reduce((a, b) => a.of(a.cs.subtract(b.cs)), this as Section);
  }
  and(o: Section): Section {
    return this.of(this.cs.intersect(o.cs));
  }

  /** Bigger by `d` all round (smaller when negative), outside corners rounded. Simplified before too:
   *  a sliver without an area, left by a cut, makes the offset lose the whole shape. */
  grow(d: number): Section {
    return Math.abs(d) < 1e-6 ? this : this.of(this.of(this.of(this.cs.simplify(0.001)).cs.offset(d, 'Round', 2, ROUND)).cs.simplify(0.004));
  }
  /** Bigger by `d`, corners kept sharp. */
  growSharp(d: number, limit = 4): Section {
    return Math.abs(d) < 1e-6 ? this : this.of(this.cs.offset(d, 'Miter', limit, ROUND));
  }
  /** Rounds outside corners to at least `r`; whatever is thinner than 2r goes. */
  roundOut(r: number): Section {
    return r <= 0 ? this : this.grow(-r).grow(r);
  }
  /** Rounds inside corners to at least `r`; whatever gap is narrower than 2r closes. */
  roundIn(r: number): Section {
    return r <= 0 ? this : this.grow(r).grow(-r);
  }

  move(x: number, y = 0): Section {
    return this.of(this.cs.translate([x, y]));
  }
  /** Turned anticlockwise about the origin, degrees. */
  turn(deg: number): Section {
    return this.of(this.cs.rotate(deg));
  }
  scale(x: number, y = x): Section {
    return this.of(this.cs.scale([x, y]));
  }
  /** Mirrored left to right. */
  flipX(): Section {
    return this.of(this.cs.mirror([1, 0]));
  }
  flipY(): Section {
    return this.of(this.cs.mirror([0, 1]));
  }
  simplify(eps = 0.01): Section {
    return this.of(this.cs.simplify(eps));
  }

  empty(): boolean {
    return this.cs.isEmpty();
  }
  area(): number {
    return this.cs.area();
  }
  box(): Box2 {
    const b = this.cs.bounds();
    const [x0, y0] = b.min;
    const [x1, y1] = b.max;
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }
  /** Moved so its bounds are centred on the origin. */
  centre(): Section {
    const b = this.box();
    return this.move(-b.cx, -b.cy);
  }
  /** Scaled evenly so its bounds fit `w` x `h`, and centred. */
  fit(w: number, h: number): Section {
    const b = this.box();
    return this.centre().scale(Math.min(w / b.w, h / b.h));
  }
  rings(): Ring[] {
    return ringsOf(this.cs) as Ring[];
  }
  /** Each separate island, holes included. */
  islands(): Section[] {
    return this.cs.decompose().map((c: any) => this.of(c));
  }
  /** Holes filled in: all of them, or only those smaller than `maxArea` mm2. */
  fillHoles(maxArea = Infinity): Section {
    const rings = this.rings().filter((r) => {
      const a = ringArea(r);
      return a > 0 || -a > maxArea;
    });
    return new Section(this.w, this.keep, this.keep(csOf(this.w, rings, 'Positive')));
  }
  /** Whether `o` lies wholly inside this. */
  holds(o: Section, slack = 0.02): boolean {
    return o.sub(this).area() <= slack;
  }
}

export function ringArea(r: Ring): number {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i]!;
    const q = r[(i + 1) % r.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
