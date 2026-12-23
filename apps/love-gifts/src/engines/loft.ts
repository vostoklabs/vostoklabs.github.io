// Walls that curve: an outline carried through a profile, moving in and out as it rises, the way a
// potter's wheel does for a circle. Bowls, soft boxes and lids are each one closed skin made here,
// with nothing to cut out afterwards.
import { solidFromMesh, triangulate } from '@vostok/manifold';
import type { Kit } from '../kit/kit';
import { ringArea, type Pt, type Ring, type Section } from '../kit/section';
import type { Solid } from '../kit/solid';

/** How far in from an outline (negative: out), and how high. */
export type Step = [inset: number, z: number];

/** Part of the way round the skin: one outline and the steps it takes. */
export interface Run {
  of: Section;
  steps: Step[];
  /** Rounds the outline's corners to at least this at every step, so a heart's point stays soft
   *  however far in it goes. */
  soft?: number;
}

/** A quarter round from one step to another. `level` says at which end it lies flat; the first
 *  `skip` degrees at that end are left out, where a print shows rings instead of a curve. */
export function bend(from: Step, to: Step, level: 'start' | 'end', skip = 0, n = 7): Step[] {
  const arc = Array.from({ length: n + 1 }, (_, i): Step => {
    const a = (((level === 'end' ? 0 : skip) + ((90 - skip) * i) / n) * Math.PI) / 180;
    return level === 'end' ? [1 - Math.cos(a), Math.sin(a)] : [Math.sin(a), 1 - Math.cos(a)];
  });
  const [a, b] = [arc[0]!, arc[n]!];
  const on = (i: 0 | 1, p: Step) => from[i] + ((to[i] - from[i]) * (p[i] - a[i])) / (b[i] - a[i]);
  return arc.map((p) => [on(0, p), on(1, p)]);
}

/**
 * One closed skin: starts with a face looking down, follows the runs, and ends with a face looking
 * up. Up the outside, over the rim and down the inside is a bowl. `through` is cut straight from
 * the first face to the last, which it must lie inside of: letters through a floor.
 */
export function loft(k: Kit, runs: Run[], through?: Section): Solid {
  const levels: { ring: Ring; z: number; at: number }[] = [];
  const pos: number[] = [];
  const tri: number[] = [];
  for (const run of runs) {
    const made = new Map<string, Ring>();
    for (const [inset, z] of run.steps) {
      const key = inset.toFixed(3);
      let ring = made.get(key);
      if (!ring) {
        ring = run.of.grow(-inset).roundOut(run.soft ?? 0).simplify(0.012).rings().reduce((a, b) => (ringArea(b) > ringArea(a) ? b : a));
        made.set(key, ring);
      }
      levels.push({ ring, z, at: pos.length / 3 });
      for (const [x, y] of ring) pos.push(x, y, z);
    }
  }
  const flat = (rings: Ring[], index: (i: number) => number, up: boolean) => {
    for (const [a, b, c] of triangulate(k.wasm, rings)) tri.push(index(a), index(up ? b : c), index(up ? c : b));
  };
  const [start, end] = [levels[0]!, levels[levels.length - 1]!];
  // The edges of what is cut, turned round: the skin lies outside them.
  const cuts = through ? through.simplify(0.01).rings().map((r) => r.slice().reverse()) : [];
  const cut = [start, end].map(({ z }) => {
    const at = pos.length / 3;
    for (const [x, y] of cuts.flat()) pos.push(x, y, z);
    return at;
  });
  for (let r = 0, from = 0; r < cuts.length; from += cuts[r++]!.length) {
    const n = cuts[r]!.length;
    for (let j = 0; j < n; j++) {
      const [a, b] = [from + j, from + ((j + 1) % n)];
      tri.push(cut[0]! + a, cut[0]! + b, cut[1]! + b, cut[0]! + a, cut[1]! + b, cut[1]! + a);
    }
  }
  const face = (l: { ring: Ring; at: number }, to: number, up: boolean) => flat([l.ring, ...cuts], (i) => (i < l.ring.length ? l.at + i : to + i - l.ring.length), up);
  face(start, cut[0]!, false);
  for (let i = 0; i + 1 < levels.length; i++) {
    const [lo, hi] = [levels[i]!, levels[i + 1]!];
    if (Math.abs(lo.z - hi.z) > 1e-6) {
      tri.push(...stitched(lo, hi));
      continue;
    }
    // A flat step: looks up where it comes in, down where it goes out.
    const inward = ringArea(lo.ring) > ringArea(hi.ring);
    const [big, small] = inward ? [lo, hi] : [hi, lo];
    const [n, m] = [big.ring.length, small.ring.length];
    flat([big.ring, small.ring.slice().reverse()], (q) => (q < n ? big.at + q : small.at + (m - 1 - (q - n))), inward);
  }
  face(end, cut[1]!, true);
  return k.solid(solidFromMesh(k.wasm, { numProp: 3, vertProperties: Float32Array.from(pos), triVerts: Uint32Array.from(tri) }));
}

/** The band between two outlines at two heights: walks round both, always taking the shorter way
 *  across. */
function stitched(lo: { ring: Ring; at: number }, hi: { ring: Ring; at: number }): number[] {
  const [a, b] = [lo.ring, hi.ring];
  const far = (p: Pt, q: Pt) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
  const shift = b.reduce((m, p, i) => (far(p, a[0]!) < far(b[m]!, a[0]!) ? i : m), 0);
  const A = (i: number) => i % a.length;
  const B = (j: number) => (j + shift) % b.length;
  const out: number[] = [];
  for (let i = 0, j = 0; i < a.length || j < b.length; ) {
    const onA = j >= b.length || (i < a.length && far(a[A(i + 1)]!, b[B(j)]!) < far(a[A(i)]!, b[B(j + 1)]!));
    if (onA) out.push(lo.at + A(i), lo.at + A(i + 1), hi.at + B(j));
    else out.push(lo.at + A(i), hi.at + B(j + 1), hi.at + B(j));
    if (onA) i++;
    else j++;
  }
  return out;
}
