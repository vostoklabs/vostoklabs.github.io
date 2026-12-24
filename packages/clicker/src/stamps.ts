// Raised shapes on a body's outer wall: soft hearts and round dots, each one whole, set out evenly.
//
// The other textures push the wall's own mesh out (skin.ts), which suits a pattern that covers it.
// A heart needs a clean edge, so here each one is a small closed mesh of its own, bent to follow the
// wall it stands on and sunk a little into it; the caller joins them to the smooth wall. They only
// stand out, so the wall is never thinner, and their edges slope, so they print without supports.
import type { Ring } from './types';

export type StampTexture = 'hearts' | 'polka';

interface StampSpec {
  /** Its outline, counter-clockwise, one unit across, round its own middle. */
  outline: Ring;
  /** How large it is at most, mm, and how far from one to the next, in sizes. */
  size: number;
  step: number;
  /** How far it stands out, in sizes. */
  depth: number;
  /** From its edge to its middle: how far in, 1 to 0, and how high there, 0 to 1. */
  profile: [number, number][];
  /** The most the wall may turn under it, degrees: past that it would lie round a corner. */
  bend: number;
}

/** How far a stamp reaches into the wall, mm: enough to join it, less than any wall is thick. */
const ROOT_MM = 0.4;
/** Clear above and below the rows, mm. */
const EDGE_MM = 0.6;
/** Smaller than this a stamp is a speck: the wall is too low for it. */
const MIN_SIZE_MM = 2;
/** On an outline with little straight wall they may be this much smaller, the first that covers
 *  enough of it, so a detailed shape does not end up with one or two. */
const SMALLER = [1, 0.8, 0.65, 0.5];
const COVERED = 0.6;
/** The wall is read at points this far apart, mm. */
const STEP_MM = 0.25;

/** A heart with a soft tip, one unit wide. */
function heart(): Ring {
  const pts: Ring = [];
  const n = 56;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * Math.PI;
    // The classic heart curve, its lobes a little fuller and its tip less drawn out.
    pts.push([16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - 0.6 * Math.cos(4 * t)]);
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs);
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  // Drawn clockwise; every ring here runs the other way.
  return pts.map(([x, y]): [number, number] => [x / w, (y - cy) / w]).reverse();
}
const circle = (n: number): Ring => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI) / 2, Math.sin((i / n) * 2 * Math.PI) / 2]);

const STAMPS: Record<StampTexture, StampSpec> = {
  hearts: {
    outline: heart(), size: 8, step: 1.36, depth: 0.12, bend: 42,
    profile: [[1, 0.06], [0.93, 0.34], [0.86, 0.58], [0.77, 0.79], [0.65, 0.92], [0.45, 0.99], [0.22, 1]],
  },
  // A cap of a ball: no steeper than 45 degrees at its edge.
  polka: {
    outline: circle(24), size: 3.6, step: 1.6, depth: 0.2, bend: 100,
    profile: [[1, 0.05], [0.9, 0.22], [0.76, 0.45], [0.58, 0.68], [0.36, 0.88], [0.16, 0.98]],
  },
};

export const isStamp = (texture: string): texture is StampTexture => texture in STAMPS;

/** How far the largest one stands out from the wall, mm. */
export const stampPeakMm = (texture: StampTexture): number => STAMPS[texture].size * STAMPS[texture].depth;

/** The wall as a curve: where it is and which way it faces, by the way along it. */
interface Wall {
  length: number;
  at(s: number): { x: number; y: number; nx: number; ny: number };
}

function wallOf(ring: Ring): Wall {
  const cum = [0];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    cum.push(cum[i]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  });
  const length = cum[ring.length]!;
  const point = (way: number): [number, number] => {
    const s = ((way % length) + length) % length;
    let [lo, hi] = [0, ring.length - 1];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid]! <= s) lo = mid;
      else hi = mid - 1;
    }
    const a = ring[lo]!;
    const b = ring[(lo + 1) % ring.length]!;
    const t = (s - cum[lo]!) / (cum[lo + 1]! - cum[lo]! || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  return {
    length,
    at(s) {
      const [x, y] = point(s);
      // Read over a short run, so the way it faces turns smoothly from one edge to the next.
      const a = point(s - 0.5);
      const b = point(s + 0.5);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { x, y, nx: (b[1] - a[1]) / l, ny: -(b[0] - a[0]) / l };
    },
  };
}

/**
 * Where the stamps go along the wall. The wall is parted at its corners (wherever it turns more
 * under a stamp than the stamp may), and each side between two corners gets its own, evenly spaced
 * about its middle: a row of keys has them in line with the keys, a heart keeps its tip and its dip
 * clear. A wall without corners has them all the way round, one of them at the front, and one at
 * the back and on either side where there are enough to go round.
 */
function placesAlong(wall: Wall, size: number, step: number, bend: number): number[] {
  const n = Math.max(24, Math.round(wall.length / STEP_MM));
  const ds = wall.length / n;
  const facing: number[] = [];
  for (let i = 0; i <= n; i++) {
    const { nx, ny } = wall.at(i * ds);
    const a = Math.atan2(ny, nx);
    const last = facing[i - 1] ?? a;
    facing.push(last + Math.atan2(Math.sin(a - last), Math.cos(a - last)));
  }
  const round = facing[n]! - facing[0]!;
  const face = (i: number) => facing[((i % n) + n) % n]! + Math.floor(i / n) * round;
  const half = Math.max(1, Math.round(size / 2 / ds));
  const flat = Array.from({ length: n }, (_, i) => {
    let [lo, hi] = [Infinity, -Infinity];
    for (let j = i - half; j <= i + half; j++) {
      lo = Math.min(lo, face(j));
      hi = Math.max(hi, face(j));
    }
    return hi - lo <= (bend * Math.PI) / 180;
  });
  const pitch = size * step;
  const first = flat.indexOf(false);
  if (first < 0) {
    const fit = Math.floor(wall.length / pitch);
    const count = fit < 4 ? fit : fit - (fit % 4);
    let front = 0;
    for (let i = 1; i < n; i++) if (wall.at(i * ds).y < wall.at(front * ds).y - 1e-6) front = i;
    return Array.from({ length: count }, (_, k) => front * ds + (k * wall.length) / count);
  }
  // Every corner's middle, going round once from the first one.
  const corners: [number, number][] = [];
  for (let i = first; i < first + n; i++) {
    if (flat[i % n]) continue;
    const last = corners[corners.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else corners.push([i, i]);
  }
  // The search started inside the first corner: what was left of it is at the end.
  const tail = corners[corners.length - 1]!;
  if (corners.length > 1 && tail[1] === first + n - 1) {
    corners[0]![0] = tail[0] - n;
    corners.pop();
  }
  const out: number[] = [];
  corners.forEach(([from, to], c) => {
    const next = corners[c + 1] ?? [corners[0]![0] + n, corners[0]![1] + n];
    const [a, b] = [to + 1, next[0] - 1];
    if (b < a) return;
    const start = ((from + to) / 2) * ds;
    const run = ((next[0] + next[1]) / 2) * ds - start;
    // As many as fit; one fewer while the outer two would still reach round a corner.
    for (let count = Math.max(1, Math.round(run / pitch)); count > 0; count--) {
      if (count > 1 && run / count < size * 1.12) continue;
      const places = Array.from({ length: count }, (_, k) => start + ((k + 0.5) * run) / count);
      if (places[0]! < a * ds - 1e-6 || places[count - 1]! > b * ds + 1e-6) continue;
      out.push(...places);
      break;
    }
  });
  return out;
}

/** One stamp as a closed mesh. */
export interface StampMesh {
  vert: Float32Array;
  tri: Uint32Array;
}

/**
 * The stamps round one outline (counter-clockwise), in rows between two heights. Empty when the
 * wall is too low or turns too tightly for any.
 */
export function stampMeshes(ring: Ring, z0: number, z1: number, texture: StampTexture): StampMesh[] {
  const spec = STAMPS[texture];
  const band = z1 - z0 - 2 * EDGE_MM;
  const tall = Math.max(...spec.outline.map((p) => p[1])) - Math.min(...spec.outline.map((p) => p[1]));
  const wall = wallOf(ring);
  let size = 0;
  let places: number[] = [];
  for (const by of SMALLER) {
    const s = Math.min(spec.size * by, band / tall);
    if (!(s >= MIN_SIZE_MM)) break;
    const p = placesAlong(wall, s, spec.step, spec.bend);
    if (p.length * s <= places.length * size) continue;
    [size, places] = [s, p];
    if (p.length * s * spec.step >= COVERED * wall.length) break;
  }
  if (!places.length) return [];
  const rows = Math.max(1, Math.floor((band - size * tall) / (size * spec.step) + 1.15));
  const between = rows > 1 ? Math.min(size * spec.step * 1.15, (band - size * tall) / (rows - 1)) : 0;
  const deep = size * spec.depth;
  const m = spec.outline.length;
  const levels: [number, number][] = [[1, -ROOT_MM], ...spec.profile.map(([r, h]): [number, number] => [r, h * deep])];

  const tri: number[] = [];
  for (let k = 0; k + 1 < levels.length; k++) {
    for (let j = 0; j < m; j++) {
      const jn = (j + 1) % m;
      tri.push(k * m + j, k * m + jn, (k + 1) * m + jn, k * m + j, (k + 1) * m + jn, (k + 1) * m + j);
    }
  }
  const [under, top] = [levels.length * m, levels.length * m + 1];
  for (let j = 0; j < m; j++) {
    const jn = (j + 1) % m;
    tri.push(under, jn, j, top, (levels.length - 1) * m + j, (levels.length - 1) * m + jn);
  }

  const out: StampMesh[] = [];
  for (const s of places) {
    for (let row = 0; row < rows; row++) {
      const z = (z0 + z1) / 2 + (row - (rows - 1) / 2) * between;
      const vert = new Float32Array((levels.length * m + 2) * 3);
      let i = 0;
      const put = (u: number, v: number, h: number) => {
        // The outline runs counter-clockwise, so seen from outside the way along it is to the right.
        const p = wall.at(s + u);
        vert[i++] = p.x + p.nx * h;
        vert[i++] = p.y + p.ny * h;
        vert[i++] = z + v;
      };
      for (const [r, h] of levels) for (const [u, v] of spec.outline) put(u * r * size, v * r * size, h);
      put(0, 0, -ROOT_MM);
      put(0, 0, deep);
      out.push({ vert, tri: Uint32Array.from(tri) });
    }
  }
  return out;
}
