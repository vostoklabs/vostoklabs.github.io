// A solid in millimetres, and what can be done to it: manifold's Manifold, registered with the
// build's scope like Section.
import type { Keep } from './section';

export type V3 = [number, number, number];

export interface Box3 {
  min: V3;
  max: V3;
}

export class Solid {
  constructor(readonly w: any, readonly keep: Keep, readonly m: any) {}

  private of(m: any): Solid {
    return new Solid(this.w, this.keep, this.keep(m));
  }
  add(...o: Solid[]): Solid {
    return o.reduce((a, b) => a.of(a.m.add(b.m)), this as Solid);
  }
  sub(...o: Solid[]): Solid {
    return o.reduce((a, b) => a.of(a.m.subtract(b.m)), this as Solid);
  }
  and(o: Solid): Solid {
    return this.of(this.m.intersect(o.m));
  }
  move(x: number, y = 0, z = 0): Solid {
    return this.of(this.m.translate([x, y, z]));
  }
  /** Turned about x, then y, then z, degrees, about the origin. */
  turn(x: number, y = 0, z = 0): Solid {
    return this.of(this.m.rotate([x, y, z]));
  }
  scale(x: number, y = x, z = x): Solid {
    return this.of(this.m.scale([x, y, z]));
  }
  flip(normal: V3): Solid {
    return this.of(this.m.mirror(normal));
  }
  /** What is above the plane z = `z`. */
  above(z: number): Solid {
    return this.of(this.m.trimByPlane([0, 0, 1], z));
  }
  below(z: number): Solid {
    return this.of(this.m.trimByPlane([0, 0, -1], -z));
  }
  /** Above and below the plane z = `z`, in that order. */
  split(z: number): [Solid, Solid] {
    return this.m.splitByPlane([0, 0, 1], z).map((m: any) => this.of(m)) as [Solid, Solid];
  }
  empty(): boolean {
    return this.m.isEmpty();
  }
  volume(): number {
    return this.m.volume();
  }
  box(): Box3 {
    const b = this.m.boundingBox();
    return { min: [...b.min] as V3, max: [...b.max] as V3 };
  }
  mesh(): { positions: Float32Array; indices: Uint32Array } {
    const g = this.m.getMesh();
    const np: number = g.numProp;
    const n = g.vertProperties.length / np;
    const positions = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) positions.set(g.vertProperties.subarray(i * np, i * np + 3), i * 3);
    return { positions, indices: Uint32Array.from(g.triVerts) };
  }
}
