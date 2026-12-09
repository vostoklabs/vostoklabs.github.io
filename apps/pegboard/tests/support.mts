// What every accessory's test needs: manifold-3d in node, a tally, and the checks all of them must
// pass: one closed solid standing on the bed, mounts on the lattice, nothing behind the back but the
// mounts, the mark, the board only when asked, and a rebuild that hands the WASM heap back.
import Module from 'manifold-3d';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import { fitsLattice, isSlot } from '@vostok/pegboard';
import { HOOK, PRONG } from '@vostok/pegboard/solids';
import { CLIP } from '@vostok/pegboard';
import type { BuildResult, MeshOut } from '../src/geometry/build';

const heaps = captureHeaps();
export const wasm: any = await Module();
wasm.setup();

let failures = 0;
let checks = 0;
export function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    if (failures <= 30) console.error('FAIL', what);
  }
}
export const near = (a: number, b: number, tol = 1e-3) => Math.abs(a - b) <= tol;
export const solidOf = (m: MeshOut) => new wasm.Manifold(new wasm.Mesh({ numProp: m.numProp, vertProperties: m.vertProperties, triVerts: m.triVerts }));

/** Every edge shared by exactly two triangles. */
export function closed(indices: Uint32Array): boolean {
  const edges = new Map<string, number>();
  for (let t = 0; t < indices.length; t += 3) {
    for (let i = 0; i < 3; i++) {
      const a = indices[t + i]!, b = indices[t + ((i + 1) % 3)]!;
      if (a === b) return false;
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  return [...edges.values()].every((n) => n === 2);
}

/** The area of a solid in a thin slab just behind y = 0: only the mounts may be there. */
export function behindBack(solid: any): number {
  const box = wasm.Manifold.cube([1200, 0.1, 1200]).translate([-600, 0.001, -300]);
  const hit = solid.intersect(box);
  const v = hit.volume();
  box.delete();
  hit.delete();
  return v / 0.1;
}

export interface PartChecks {
  /** The part's back plate is what stands on the bed, so z starts at 0. Default true. */
  onBed?: boolean;
  /** Skip the mark check: a build whose seed is empty. */
  noMark?: boolean;
  /** The expected footprint across, mm, if it should be pinned. */
  width?: number;
}

/** The checks every accessory's every build must pass. */
export function checkPart(built: BuildResult, name: string, opts: PartChecks = {}) {
  const part = built.parts[0]!;
  check(built.parts.length === 1 && closed(part.triVerts), `${name}: one closed solid`);
  const solid = solidOf(part);
  const pieces = solid.decompose();
  check(solid.status() === 'NoError' && pieces.filter((p: any) => p.volume() > 0).length === 1, `${name}: a valid manifold in one piece (${pieces.length})`);
  pieces.forEach((p: any) => p.delete());
  const b = solid.boundingBox();
  if (opts.onBed !== false) check(near(b.min[2], 0, 0.01), `${name}: stands on the bed (${b.min[2].toFixed(3)})`);
  if (opts.width !== undefined) check(near(b.max[0] - b.min[0], opts.width, 0.05), `${name}: ${opts.width} wide (${(b.max[0] - b.min[0]).toFixed(2)})`);
  const r = built.report;
  check(r.hangers.length >= 2, `${name}: at least two mounts (${r.hangers.length})`);
  check(r.hooks + r.clips + (r.pegs ?? 0) === r.hangers.length, `${name}: every mount counted`);
  check(r.hangers.every((a, i) => r.hangers.slice(i + 1).every((c) => fitsLattice(c.u - a.u, c.v - a.v))), `${name}: every mount on the lattice`);
  const c0 = r.hangers[0]!;
  check(r.hangers.every((c) => isSlot(280 + (c.u - c0.u), 300 - (c.v - c0.v))), `${name}: every mount in a real slot`);
  if (built.hung === undefined) {
    // Behind the back: a hook is its stem, a clip its two prongs.
    const expected = r.hooks * HOOK.w * HOOK.stem + r.clips * 2 * PRONG.t * CLIP.h;
    const behind = behindBack(solid);
    check(near(behind, expected, Math.max(0.5, expected * 0.02)), `${name}: nothing but the mounts behind the back (${behind.toFixed(2)} of ${expected.toFixed(2)} mm2)`);
  }
  if (!opts.noMark) check(r.voids === 7, `${name}: the mark's seven voids (${r.voids})`);
  solid.delete();
}

/** The mark is buried: the same outside, seven closed bubbles. */
export function checkMark(marked: BuildResult, plain: BuildResult, name: string) {
  const a = solidOf(marked.parts[0]!), b = solidOf(plain.parts[0]!);
  const voids = b.subtract(a);
  const n = voids.decompose();
  check(n.length === 7, `${name}: seven voids (${n.length})`);
  check(a.genus() === b.genus() - n.length, `${name}: every void a closed bubble`);
  n.forEach((x: any) => x.delete());
  [voids, a, b].forEach((x) => x.delete());
}

/** The board only when asked, a closed solid. */
export function checkBoard(without: BuildResult, withBoard: BuildResult, name: string) {
  check(without.board === null, `${name}: the board only when asked`);
  check(!!withBoard.board && closed(withBoard.board.triVerts), `${name}: the board, one closed solid`);
}

/** Ten rebuilds leave the heap where it was. */
export function checkHeap(build: (i: number) => BuildResult, name: string) {
  const heap = heaps.at(-1)!;
  build(0);
  const before = heapInUse(heap);
  for (let i = 0; i < 10; i++) build(i);
  const grew = heapInUse(heap) - before;
  check(Number.isFinite(grew) && grew <= 0, `${name}: ten rebuilds leave nothing in the WASM heap (${grew} B)`);
}

export function done(label: string) {
  if (failures) {
    console.error(`${failures} of ${checks} checks failed`);
    process.exit(1);
  }
  console.log(`${label}: ${checks} checks passed`);
}
