// The parts of one letter key: the pocket its switch snaps into, its keycap with the stem fitted,
// and how deep a letter may be cut into that keycap's top. The body round the keys is key-body.ts.
//
// Frame: Z = 0 is the switch-plate plane, the top of the MX socket cut-out.
import { extrude } from '@vostok/manifold';
import { cutFromBelow } from '@vostok/keycaps';
import type { KeycapAsset } from './types';
import { applyStemFit } from './stem-fit';
import { tallerShell, tallerStem, widenCap } from './cap-resize';

type Wasm = any;
type Solid = any;
type Section = any;

export function meshToSolid(wasm: Wasm, positions: ArrayLike<number>, indices: ArrayLike<number>): Solid {
  const mesh = new wasm.Mesh({
    numProp: 3,
    vertProperties: positions instanceof Float32Array ? positions : new Float32Array(positions),
    triVerts: indices instanceof Uint32Array ? indices : new Uint32Array(indices),
  });
  mesh.merge();
  return wasm.Manifold.ofMesh(mesh);
}

/** The switch opening the CAD shells had, mm square. The socket asset's is 13.86 × 13.84. */
export const BLOCK_POCKET_MM = 13.93;

/**
 * The switch pocket cut under each key, centred on the origin.
 *
 * It is the MX socket asset, grown in X and Y to the 13.93 mm opening the CAD shells had (the
 * shells' pocket was exactly that: the socket scaled 1.0048 × 1.0067, cavity included), then
 * scaled again by the Socket fit setting — the same way the flat clicker's fit works, because
 * now the pocket is a subtraction here too. The opening is carried up through the plate the
 * shells kept above the socket's top face, to the well floor.
 *
 * Z is never scaled: the pocket's depth is what seats the switch.
 */
export function blockPocket(
  wasm: Wasm,
  socket: Solid,
  fitPct: number,
  floorZ: number,
  track: <T extends { delete(): void }>(o: T) => T,
): Solid {
  const top = track(socket.slice(-0.05));
  const b = top.bounds();
  const f = 1 + (fitPct || 0) / 100;
  const sx = (BLOCK_POCKET_MM / Math.max(1, b.max[0] - b.min[0])) * f;
  const sy = (BLOCK_POCKET_MM / Math.max(1, b.max[1] - b.min[1])) * f;
  const grown = track(socket.scale([sx, sy, 1]));
  if (floorZ <= 0.001) return grown;
  const opening = track(top.scale([sx, sy]));
  const riser = track(track(extrude(wasm, opening, floorZ + 0.2)).translate([0, 0, -0.1]));
  return track(grown.add(riser));
}

/** How a cap is reshaped from its drawing: cut shorter or made taller (never both), and scaled
 *  across and front to back about its axis. */
export interface CapShape {
  lowerMm: number;
  tallerMm: number;
  sx: number;
  sy: number;
}

/**
 * Build the keycap shell (+ stem) once, centred on the switch axis and `lowerMm` shorter. Every
 * solid it makes goes to `track`, the cap included.
 *
 * Shorter is the shelf's Keycap trim: the walls and the stem each lose `lowerMm` at the bottom and
 * come down by it, so their bottoms stay where they were and only the top drops.
 */
export function buildCapBlank(
  wasm: Wasm,
  keycap: KeycapAsset,
  stemFitMm: number,
  stemOuterMm: number,
  shape: CapShape,
  warnings: string[],
  track: <T extends { delete(): void }>(o: T) => T,
): Solid {
  const { lowerMm, tallerMm, sx, sy } = shape;
  const [ccx, ccy] = keycap.meta.center;
  const part = (mesh: { positions: number[]; indices: number[] }): Solid => {
    const centred = track(track(meshToSolid(wasm, mesh.positions, mesh.indices)).translate([-ccx, -ccy, 0]));
    return lowerMm > 0 ? track(cutFromBelow(centred, centred.boundingBox().min[2] + lowerMm, lowerMm)) : centred;
  };
  let shell = part(keycap.shell);
  // Taller first, so a wider cap is the taller one widened: its inside, as drawn, then runs up
  // to the raised ceiling.
  if (tallerMm > 0) shell = tallerShell(wasm, shell, tallerMm, track);
  if (Math.abs(sx - 1) > 1e-4 || Math.abs(sy - 1) > 1e-4) shell = widenCap(wasm, shell, sx, sy, track);
  if (!keycap.stem) return shell;

  // The same exact offset of the cross hole as the flat clicker cap (stem-fit.ts). The outer
  // post and Z are untouched, so the cap's rest height never moves. A keycap's stem is fitted
  // as its profile is drawn, so it takes no stock fit (that one is the clicker post's).
  const fit = applyStemFit(wasm, part(keycap.stem), stemFitMm, stemOuterMm, 0);
  track(fit.solid);
  if (!fit.applied) warnings.push('Switch stem fit could not be applied. The stem prints as designed.');
  const stem = tallerMm > 0 ? tallerStem(wasm, fit.solid, tallerMm, track) : fit.solid;
  return track(shell.add(stem));
}

/** A keycap as drawn, neither shorter nor wider, its stem opened `stemFitMm` from how its profile
 *  holds the switch (`BLOCK_KEYCAPS`). */
export function capBlank(wasm: Wasm, keycap: KeycapAsset, stemFitMm: number, track: <T extends { delete(): void }>(o: T) => T): Solid {
  return buildCapBlank(wasm, keycap, stemFitMm, 0, { lowerMm: 0, tallerMm: 0, sx: 1, sy: 1 }, [], track);
}

/** How far the switch's cross can go into the cap's stem as drawn: its socket, which runs the
 *  stem's height unless the cap says otherwise. A cap that does not describe its stem keeps the
 *  app's seat. */
export function socketOf(meta: KeycapAsset['meta']): number {
  const sb = meta.stemBbox;
  return meta.socketDepthMM ?? (sb ? sb.max[2]! - sb.min[2]! : Infinity);
}

/** Lowest point of the cap's top surface over `legend`: the highest Z at which the cap still
 *  completely covers the legend footprint. Binary search over slices — no raycaster, and it
 *  follows whatever dish the cap profile has. */
export function lowestSurfaceZ(cap: Solid, legend: Section, lo: number, hi: number): number {
  const covered = (z: number): boolean => {
    try {
      const cs = cap.slice(z);
      const outside = legend.subtract(cs);
      const empty = outside.isEmpty ? outside.isEmpty() : outside.area() < 1e-6;
      cs.delete();
      outside.delete();
      return empty;
    } catch {
      return false;
    }
  };
  if (!covered(lo)) return hi; // legend overhangs the cap top — fall back to a flat cut
  let a = lo;
  let bZ = hi;
  for (let k = 0; k < 12; k++) {
    const mid = (a + bZ) / 2;
    if (covered(mid)) a = mid;
    else bZ = mid;
  }
  return a;
}
