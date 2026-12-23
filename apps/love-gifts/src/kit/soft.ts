// Plates with soft edges, and puffy shapes: what makes a printed gift feel finished.
import { extrude, solidFromMesh, triangulate } from '@vostok/manifold';
import type { Ring, Section } from './section';
import { ringArea } from './section';
import { Solid } from './solid';

/** One edge of a plate: `r` how far it comes in, `h` how far down it starts (default `r`). */
export interface Edge {
  r: number;
  h?: number;
  kind?: 'round' | 'chamfer';
}
export interface Edges {
  top?: Edge | number;
  bottom?: Edge | number;
}

const edge = (e: Edge | number | undefined, kind: 'round' | 'chamfer'): Required<Edge> | null => {
  if (!e) return null;
  const v = typeof e === 'number' ? { r: e } : e;
  return v.r > 0.01 ? { r: v.r, h: v.h ?? v.r, kind: v.kind ?? kind } : null;
};

/** How the section comes in as it nears an edge: [inset, height above the straight wall]. */
function steps(e: Required<Edge>): [number, number][] {
  if (e.kind === 'chamfer') return [[e.r, e.h]];
  const n = Math.max(3, Math.min(7, Math.ceil(e.r / 0.16)));
  return Array.from({ length: n }, (_, i) => {
    const t = ((i + 1) / n) * (Math.PI / 2);
    return [e.r * (1 - Math.cos(t)), e.h * Math.sin(t)] as [number, number];
  });
}

/** Straight up from `z0`, `h` high. Its two ends are at the very numbers a mesh keeps, so what is
 *  built on a face touches it; and nothing, cut from something, takes nothing away. */
export function prism({ w, keep, cs }: Section, z0: number, h: number): Solid {
  if (cs.isEmpty()) return new Solid(w, keep, keep(w.Manifold.union([])));
  const [from, to] = [Math.fround(z0), Math.fround(z0 + h)];
  return new Solid(w, keep, keep(keep(extrude(w, cs, to - from)).translate([0, 0, from])));
}

/**
 * A plate from `z0`, `h` thick, its top edge rounded and its foot chamfered as asked. Each island
 * takes the biggest edge it has room for, so thin lettering keeps its strokes.
 */
export function softPlate(sec: Section, z0: number, h: number, edges: Edges = {}): Solid {
  const { w, keep } = sec;
  const top = edge(edges.top, 'round');
  const bottom = edge(edges.bottom, 'chamfer');
  const out: Solid[] = [];
  for (const island of sec.simplify(0.006).islands()) {
    if (island.area() < 0.02) continue;
    let made: Solid | null = null;
    for (const k of [1, 0.7, 0.45, 0.25]) {
      if (!top && !bottom) break;
      made = lofted(island, z0, h, top && shrunk(top, k), bottom && shrunk(bottom, k));
      if (made) break;
    }
    out.push(made ?? prism(island, z0, h));
  }
  return out.length === 1 ? out[0]! : new Solid(w, keep, keep(w.Manifold.union(out.map((s) => s.m))));
}

const shrunk = (e: Required<Edge>, k: number): Required<Edge> => ({ ...e, r: e.r * k, h: e.h * k });

/** The island as a stack of outlines, each band between two of them triangulated flat and lifted.
 *  Null when an inset loses too much of it, or the outlines do not close into a solid. */
function lofted(sec: Section, z0: number, h: number, top: Required<Edge> | null, bottom: Required<Edge> | null): Solid | null {
  const { w, keep } = sec;
  const room = h - (top?.h ?? 0) - (bottom?.h ?? 0);
  if (room < 0.04) return null;
  const count = sec.rings().length;
  const levels: { z: number; rings: Ring[] }[] = [];
  const at = (inset: number, z: number): boolean => {
    const rings = (inset < 1e-6 ? sec : sec.grow(-inset).simplify(0.006)).rings().filter((r) => Math.abs(ringArea(r)) > 1e-4);
    // An inset that pinches the shape apart, or closes a part of it, is too big for it.
    if (rings.length !== count) return false;
    levels.push({ z, rings });
    return true;
  };
  if (bottom) for (const [inset, dz] of steps(bottom).reverse()) if (!at(inset, z0 + bottom.h - dz)) return null;
  if (!at(0, z0 + (bottom?.h ?? 0))) return null;
  if (!at(0, z0 + h - (top?.h ?? 0))) return null;
  if (top) for (const [inset, dz] of steps(top)) if (!at(inset, z0 + h - top.h + dz)) return null;

  const pos: number[] = [];
  const tri: number[] = [];
  const first: number[] = [];
  for (const l of levels) {
    first.push(pos.length / 3);
    for (const r of l.rings) for (const [x, y] of r) pos.push(x, y, l.z);
  }
  const reversed = (rings: Ring[]) => rings.map((r) => r.slice().reverse());
  // Index of a point of `reversed(rings)` in the level's own numbering.
  const back = (rings: Ring[]) => {
    const map: number[] = [];
    let start = 0;
    for (const r of rings) {
      for (let i = 0; i < r.length; i++) map.push(start + r.length - 1 - i);
      start += r.length;
    }
    return map;
  };
  try {
    const base = levels[0]!;
    for (const [a, b, c] of triangulate(w, base.rings)) tri.push(first[0]! + a, first[0]! + c, first[0]! + b);
    for (let i = 0; i + 1 < levels.length; i++) {
      const lo = levels[i]!;
      const hi = levels[i + 1]!;
      const same = lo.rings.length === hi.rings.length && lo.rings.every((r, j) => r.length === hi.rings[j]!.length && r.every((p, n) => p[0] === hi.rings[j]![n]![0] && p[1] === hi.rings[j]![n]![1]));
      if (same) {
        let start = 0;
        for (const r of lo.rings) {
          for (let j = 0; j < r.length; j++) {
            const a = start + j;
            const b = start + ((j + 1) % r.length);
            tri.push(first[i]! + a, first[i]! + b, first[i + 1]! + b, first[i]! + a, first[i + 1]! + b, first[i + 1]! + a);
          }
          start += r.length;
        }
        continue;
      }
      // Coming in as it rises (a top edge): the band faces up; going out (a foot): it faces down.
      const inward = lo.rings.reduce((s, r) => s + ringArea(r), 0) > hi.rings.reduce((s, r) => s + ringArea(r), 0);
      const [big, small, nb, ns] = inward ? [lo, hi, i, i + 1] : [hi, lo, i + 1, i];
      const nBig = big.rings.reduce((s, r) => s + r.length, 0);
      const map = back(small.rings);
      const idx = (n: number) => (n < nBig ? first[nb]! + n : first[ns]! + map[n - nBig]!);
      for (const [a, b, c] of triangulate(w, [...big.rings, ...reversed(small.rings)])) {
        if (inward) tri.push(idx(a), idx(b), idx(c));
        else tri.push(idx(a), idx(c), idx(b));
      }
    }
    const end = levels.length - 1;
    for (const [a, b, c] of triangulate(w, levels[end]!.rings)) tri.push(first[end]! + a, first[end]! + b, first[end]! + c);
    const solid = keep(solidFromMesh(w, { numProp: 3, vertProperties: Float32Array.from(pos), triVerts: Uint32Array.from(tri) }));
    return solid.volume() > 0 ? new Solid(w, keep, solid) : null;
  } catch {
    return null;
  }
}

/** How high a puffy shape stands at a point, 0 at its edge to 1 at its middle, and its slope
 *  carried on outside the edge (negative there). */
export type Puff = (x: number, y: number) => number;

/**
 * The balloon over a flat shape: the height a skin pinned round the edge takes when blown up.
 * Solved on a grid (Poisson, with the true edge distances), so it has no ridge down the middle.
 */
export function puffField(sec: Section, cell = 0.6): Puff {
  const b = sec.box();
  const pad = 3;
  const nx = Math.ceil(b.w / cell) + 2 * pad;
  const ny = Math.ceil(b.h / cell) + 2 * pad;
  const x0 = b.x0 - pad * cell;
  const y0 = b.y0 - pad * cell;
  const rings = sec.simplify(0.02).rings();
  const d = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) d[j * nx + i] = signedDistance(rings, x0 + i * cell, y0 + j * cell);
  const u = new Float64Array(nx * ny);
  const inside: number[] = [];
  for (let n = 0; n < d.length; n++) if (d[n]! > 0) { inside.push(n); u[n] = d[n]!; }
  const near = [1, -1, nx, -nx];
  // Weights once: a neighbour outside the shape stands for the edge itself, where the height is 0.
  const W = inside.map((n) => {
    const a = near.map((o) => (d[n + o]! > 0 ? 1 : Math.max(0.08, d[n]! / (d[n]! - d[n + o]!))));
    const kx = [2 / (a[0]! * (a[0]! + a[1]!)), 2 / (a[1]! * (a[0]! + a[1]!))];
    const ky = [2 / (a[2]! * (a[2]! + a[3]!)), 2 / (a[3]! * (a[2]! + a[3]!))];
    return [...kx.map((v, i) => (a[i]! < 1 ? 0 : v)), ...ky.map((v, i) => (a[i + 2]! < 1 ? 0 : v)), 2 / (a[0]! * a[1]!) + 2 / (a[2]! * a[3]!)];
  });
  for (let it = 0; it < 260; it++) {
    let change = 0;
    for (let q = 0; q < inside.length; q++) {
      const n = inside[q]!;
      const k = W[q]!;
      const v = (k[0]! * u[n + 1]! + k[1]! * u[n - 1]! + k[2]! * u[n + nx]! + k[3]! * u[n - nx]! + 1) / k[4]!;
      const next = u[n]! + 1.85 * (v - u[n]!);
      change = Math.max(change, Math.abs(next - u[n]!));
      u[n] = next;
    }
    if (change < 1e-5) break;
  }
  let max = 0;
  for (const n of inside) max = Math.max(max, u[n]!);
  for (const n of inside) u[n] = u[n]! / max;
  // Outside: the slope at the nearest edge carried on, so the edge itself falls where it should.
  const out = Float64Array.from(u);
  for (let n = 0; n < d.length; n++) {
    if (d[n]! > 0) continue;
    let s = 0;
    let c = 0;
    for (const o of [...near, nx + 1, nx - 1, 1 - nx, -1 - nx]) {
      const m = n + o;
      if (m >= 0 && m < d.length && d[m]! > 0) { s += u[m]! / d[m]!; c++; }
    }
    out[n] = d[n]! * (c ? s / c : 0.25);
  }
  return (x, y) => {
    const fx = Math.min(nx - 1.001, Math.max(0, (x - x0) / cell));
    const fy = Math.min(ny - 1.001, Math.max(0, (y - y0) / cell));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const tx = fx - i;
    const ty = fy - j;
    const at = (a: number, c: number) => out[c * nx + a]!;
    return (at(i, j) * (1 - tx) + at(i + 1, j) * tx) * (1 - ty) + (at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx) * ty;
  };
}

export interface PuffOptions {
  /** 2 is a true balloon, steep at the edge; 1 is a tent. */
  roundness?: number;
  /** Straight wall under the balloon, mm. */
  wall?: number;
  /** Extra height at a point, mm: ribs, a quilt, a dent. */
  relief?: (x: number, y: number, height: number) => number;
  /** Mesh step, mm. */
  step?: number;
}

/** The shape blown up: `h` high over its middle, flat underneath at `z0`. */
export function puffy(sec: Section, z0: number, h: number, o: PuffOptions = {}): Solid {
  const { w, keep } = sec;
  const f = puffField(sec);
  const p = o.roundness ?? 2;
  const wall = o.wall ?? 0;
  const b = sec.box();
  const step = o.step ?? 0.6;
  const rise = h - wall;
  const sdf = ([x, y, z]: readonly number[]): number => {
    const u = f(x!, y!);
    const t = Math.max(0, (z! - wall) / rise);
    const lift = o.relief && u > 0 ? o.relief(x!, y!, u) / rise : 0;
    return u - (Math.max(0, t - lift)) ** p;
  };
  const box = { min: [b.x0 - 1, b.y0 - 1, -step], max: [b.x1 + 1, b.y1 + 1, h + 1.5 * step + (o.relief ? 1 : 0)] };
  const raw = keep(w.Manifold.levelSet(sdf, box, step, 0, 0.002));
  return new Solid(w, keep, keep(keep(raw.trimByPlane([0, 0, 1], 0)).translate([0, 0, z0])));
}

/** Distance from a point to the shape's edge, mm, positive inside. */
export function signedDistance(rings: Ring[], x: number, y: number): number {
  let best = Infinity;
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[j]!;
      const [bx, by] = r[i]!;
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const ex = ax + t * dx - x;
      const ey = ay + t * dy - y;
      best = Math.min(best, ex * ex + ey * ey);
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
  }
  return (inside ? 1 : -1) * Math.sqrt(best);
}
