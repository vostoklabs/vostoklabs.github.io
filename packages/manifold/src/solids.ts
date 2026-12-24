import { csOf, extrude, ringsOf, type Keep, type Ring } from './index';

/**
 * Extrude a cross-section with its top edge bevelled at 45 degrees, and its bottom edge too with
 * `bottom`: the first layer squashes wider than the model, and a bevel there takes the lip off.
 *
 * Each piece of the section is inset about ITS OWN centre, so letters bevel in place instead of
 * sliding toward the middle of the word. That is right for a letter and wrong for a ring, whose
 * hole would shrink as well. A bevel of 0.05 mm or less is a plain extrusion. The caller keeps
 * the bevels shorter than the height.
 */
export function bevelExtrude(
  wasm: any,
  cs: any,
  height: number,
  bevel: number,
  keep: Keep,
  { bottom = false }: { bottom?: boolean } = {},
): any {
  if (bevel <= 0.05) return keep(extrude(wasm, cs, height));
  const z0 = bottom ? bevel : 0;
  const z1 = Math.max(z0 + 0.01, height - bevel);
  let solid = keep(extrude(wasm, cs, z1 - z0));
  if (bottom) solid = keep(solid.translate([0, 0, z0]));

  for (const piece of (cs.decompose() as any[]) ?? [cs]) {
    const section = keep(piece);
    const b = section.bounds() as { min: [number, number]; max: [number, number] };
    const w = b.max[0] - b.min[0];
    const h = b.max[1] - b.min[1];
    if (w <= 0.01 || h <= 0.01) continue;

    const cx = (b.min[0] + b.max[0]) / 2;
    const cy = (b.min[1] + b.max[1]) / 2;
    const scale = [Math.max(0.01, (w - 2 * bevel) / w), Math.max(0.01, (h - 2 * bevel) / h)];
    // One wedge, the full section at its base and inset at its tip: as it is on top, mirrored
    // underneath.
    const wedge = keep(extrude(wasm, keep(section.translate([-cx, -cy])), bevel + 0.01, 0, 0, scale));
    solid = keep(solid.add(keep(wedge.translate([cx, cy, z1 - 0.005]))));
    if (bottom) solid = keep(solid.add(keep(keep(wedge.mirror([0, 0, 1])).translate([cx, cy, bevel + 0.005]))));
  }
  return solid;
}

function signedArea(ring: Ring): number {
  let a = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % n]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/**
 * The section with every hole filled, only its outer outlines kept: a plate drawn round letters
 * traps no pocket of air between them. Outer rings wind one way and holes the other, so the
 * outers alone, filled, are solid. A section without holes comes back as it is.
 */
export function fillSectionHoles(wasm: any, cs: any, keep: Keep): any {
  const rings = ringsOf(cs);
  const outers = rings.filter((r) => signedArea(r) > 0);
  if (outers.length === rings.length || outers.length === 0) return cs;
  return keep(csOf(wasm, outers, 'Positive'));
}
