// How the ornament prints: the project settings every file carries (each key checked
// against Bambu Studio-saved 3MFs on 2026-11-19), and the numbers the estimate under Download
// uses. The 3MF writer has project-wide settings only, so every shape is designed not to need
// per-object ones: no supports anywhere, the same walls for body and hanger.
import type { BodyOutline } from '@vostok/turned';
import type { PlateChoice } from '@vostok/plates';
import { jointOf } from './geometry/bells';

/** The settings every ornament file carries. Strings, or a list for per-extruder keys. */
export const BAUBLE_PROCESS: Record<string, string | string[]> = {
  enable_support: '0',
  print_sequence: 'by layer',
  wall_loops: '2',
  brim_type: 'outer_only',
  brim_width: '5',
  seam_position: 'back',
  prime_tower_width: '25',
  flush_multiplier: ['0.8'],
  outer_wall_speed: ['100'],
  outer_wall_acceleration: ['3000'],
  bottom_shell_layers: '4',
  layer_height: '0.2',
};

/** The settings for this body: three wall loops for the 1.32 mm wall (a big body's, and the open
 *  cage's at any size: its relief plan's cavity sits that far in), the tall brim when it stands
 *  tall on its foot. */
export function processFor(outline: BodyOutline, relief?: { pattern: string; cavity: { inset: number } }): Record<string, string | string[]> {
  const wall = relief?.pattern === 'cage' ? relief.cavity.inset : outline.wall;
  return {
    ...BAUBLE_PROCESS,
    wall_loops: wall > 1 ? '3' : '2',
    // The jingle bell prints in two low halves, each wide on the plate: never the tall brim, so
    // its pieces' brims keep apart (`bells.ts` lays them out for 5 mm).
    brim_width: outline.diagnostics.brim && outline.style !== 'sleigh-bell' ? String(outline.diagnostics.brim) : BAUBLE_PROCESS.brim_width!,
  };
}

/** A line's width and the infill the profile prints the inside of a thick wall with. */
const LINE = 0.42;
const INFILL = 0.15;

/**
 * What the slicer lays down for a part of solid volume `volume` (mm3) bounded by `area` (mm2, both
 * skins): `loops` wall lines along every surface, sparse infill in whatever is left between them,
 * never more than the solid. A smooth wall is all walls; a deep relief's thick crests are mostly
 * infill, so they weigh far less than their volume. An estimate, like the rest of this file.
 */
export function printedVolume(volume: number, area: number, loops: number): number {
  const walls = area * loops * LINE;
  return Math.min(volume, walls + INFILL * Math.max(0, volume - walls));
}

/** Seconds per colour change, low and high, for the printers each plate stands for. "A1, P/X
 *  series" covers an AMS lite and an AMS, so it is a range. */
export function swapSeconds(choice: PlateChoice): [number, number] {
  if (choice === 'a1mini') return [90, 120];
  if (choice === 'h2d') return [45, 60];
  return [45, 90];
}

/** The radius of a profile at height z (z rises along it). */
function radiusAt(pts: { r: number; z: number }[], z: number): number {
  if (z <= pts[0]!.z) return pts[0]!.r;
  let lo = 0;
  let hi = pts.length - 1;
  if (z >= pts[hi]!.z) return pts[hi]!.r;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid]!.z <= z) lo = mid;
    else hi = mid;
  }
  const a = pts[lo]!;
  const b = pts[hi]!;
  return a.r + ((b.r - a.r) * (z - a.z)) / (b.z - a.z || 1);
}

/**
 * Seconds for one layer of the body at height z: the outer wall at 100 mm/s and the inner at
 * 200, a second of travel, the solid foot disc filled at about 110 mm² a second (its bottom
 * shell solid, the rest 15 %), and never under 6 s, which is about where the printer slows a
 * small layer down to let it cool. An estimate; calibrated later against real slices. A body
 * printed on its neck (the Icicle) is the outline the other way up, with no foot disc; an open
 * mouth's foot is only its rim; the jingle bell's two halves print side by side, the top half from
 * its rim at the joint.
 */
export function bodyLayerSeconds(outline: BodyOutline, z: number): number {
  if (outline.style === 'sleigh-bell') {
    const zj = jointOf(outline).z;
    const top = layerAt(outline, z + zj, false);
    return z <= zj ? Math.max(6, top + layerAt(outline, z, z < 3) - 1) : Math.max(6, top);
  }
  return Math.max(6, layerAt(outline, outline.base === 'point' ? outline.height - z : z, z < 3 && outline.base !== 'point'));
}

/** Seconds for the body's outline at height `zo` (walls and travel), with its foot's fill when
 *  `foot`. */
function layerAt(outline: BodyOutline, zo: number, foot: boolean): number {
  const z = zo;
  const ro = radiusAt(outline.outer, zo);
  const walls = (2 * Math.PI * ro) / 100 + (2 * Math.PI * Math.max(0, ro - outline.wall)) / 200;
  let fill = 0;
  if (foot) {
    const ri = outline.base === 'mouth' ? Math.max(0, ro - 3) : 0;
    const area = Math.PI * (ro * ro - ri * ri);
    fill = (z < 0.8 ? 1 : 0.15) * (area / 110);
  }
  return walls + fill + 1;
}

/** Glue-in letters, for their own object: face down, no brim (a brim would cling to the face's
 *  edge, the side that shows). Every other setting is the project's. */
export const GLUE_PIECES_PROCESS: Record<string, string> = { brim_type: 'no_brim' };

/** Seconds for one layer of the glue-in pieces: their outlines (`perimeter` mm, two loops) and
 *  their footprint (`area` mm²) filled solid, as a flat piece's raised layers are; never under 6 s.
 *  Every layer is counted whole, the dish of the pieces' backs left out: an estimate. */
export function piecesLayerSeconds(area: number, perimeter: number): number {
  return Math.max(6, perimeter / 100 + perimeter / 200 + area / FLAT_FILL + 1);
}

/**
 * A flat ornament or a family tree: face up, the raised colours as layers on top. No supports, and
 * no brim: a slab this flat stands on its own, and a brim drawn round a spinner's ornament would
 * fill the 0.4 mm gap that lets it turn ("no_brim" is the value Studio writes for None).
 */
export const FLAT_PROCESS: Record<string, string | string[]> = {
  enable_support: '0',
  print_sequence: 'by layer',
  wall_loops: '2',
  brim_type: 'no_brim',
  seam_position: 'back',
  prime_tower_width: '25',
  flush_multiplier: ['0.8'],
  layer_height: '0.2',
};

/** A flat piece's footprints: the base slab's, and the raised parts' together. */
export interface FlatLayers {
  baseArea: number;
  basePerimeter: number;
  raisedArea: number;
  raisedPerimeter: number;
}

/** A flat piece's solid fill, mm² a second. A 0.42 mm line at 200 mm/s covers 84; a slab is
 *  mostly short lines and turns, where the printer never reaches that speed, so about 50. */
const FLAT_FILL = 50;

/**
 * Seconds for one layer of a flat piece at height z: two wall loops (the outer at 100 mm/s, the
 * inner at 200) and the fill, solid (`FLAT_FILL`) in the bottom 0.6 mm, the top 1 mm of the base
 * and every raised layer, 15 % between, plus a second of travel; never under 6 s, the printer's
 * slow-down for a small layer. An estimate, as the bauble's, until a printed plate calibrates it.
 */
export function flatLayerSeconds(l: FlatLayers, thickness: number, z: number): number {
  const base = z < thickness;
  const area = base ? l.baseArea : l.raisedArea;
  const perimeter = base ? l.basePerimeter : l.raisedPerimeter;
  const solid = !base || z < 0.6 || z > thickness - 1;
  const fill = (solid ? 1 : 0.15) * (area / FLAT_FILL);
  return Math.max(6, perimeter / 100 + perimeter / 200 + fill + 1);
}
