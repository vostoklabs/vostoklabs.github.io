// What a holder holds, for the screen and never in a file: drawn see-through on the stage, solid on a
// ready-made's picture. Plain shapes, only as true as it takes to know the thing and see that it fits.
import { csOf, extrude, type Keep } from '@vostok/manifold';
import { meshOut, type MeshOut, type RGB } from '@vostok/pegboard/solids';

export type Pt = [number, number];
/** Grey enough to show, see-through, against the white board and the dark stage alike. */
const COLOR: RGB = [150, 158, 174];

/** Several solids as the one mesh the screen draws. */
export const heldMesh = (wasm: any, keep: Keep, solids: any[]): MeshOut =>
  meshOut(solids.length === 1 ? solids[0] : keep(wasm.Manifold.union(solids)), 'What it holds', COLOR);

/** A solid of revolution about z from its outline, height then radius, bottom first. Two points at one
 *  height are a step. */
export function turned(wasm: any, keep: Keep, outline: readonly Pt[], segments = 32): any {
  const rings: any[] = [];
  for (let i = 1; i < outline.length; i++) {
    const [z0, r0] = outline[i - 1]!, [z1, r1] = outline[i]!;
    if (z1 - z0 > 1e-6) rings.push(keep(keep(wasm.Manifold.cylinder(z1 - z0, r0, r1, segments)).translate([0, 0, z0])));
  }
  return rings.length === 1 ? rings[0] : keep(wasm.Manifold.union(rings));
}

/** An outline seen from the front (x, z), run `length` toward the front from `y`. */
export const standing = (wasm: any, keep: Keep, section: any, y: number, length: number): any =>
  keep(keep(keep(extrude(wasm, section, length)).rotate([90, 0, 0])).translate([0, y, 0]));

/** Union of outlines, counter-clockwise each. */
export const sections = (wasm: any, keep: Keep, rings: readonly Pt[][]): any =>
  keep(wasm.CrossSection.union(rings.map((r) => keep(csOf(wasm, r)))));

/** A rectangle's outline, its corners rounded. */
export function roundedRect(x0: number, z0: number, x1: number, z1: number, r: number): Pt[] {
  const out: Pt[] = [];
  const corner = (cx: number, cz: number, from: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = from + (i / 6) * (Math.PI / 2);
      out.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
    }
  };
  corner(x1 - r, z0 + r, -Math.PI / 2);
  corner(x1 - r, z1 - r, 0);
  corner(x0 + r, z1 - r, Math.PI / 2);
  corner(x0 + r, z0 + r, Math.PI);
  return out;
}

/** A hexagon across its flats, a corner to the front and the back. */
export const hexagon = (flats: number): Pt[] => {
  const r = flats / Math.sqrt(3);
  return Array.from({ length: 6 }, (_, i): Pt => [r * Math.cos(Math.PI / 2 + (i * Math.PI) / 3), r * Math.sin(Math.PI / 2 + (i * Math.PI) / 3)]);
};

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
