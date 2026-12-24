import type { ExportPart } from '@vostok/export';
import { packShelf } from '@vostok/plates';
import type { GeometryResult, PartMesh, SetTopper } from './types';

/*
  The set: one design, many names, laid out on the plate.

  Everything about the topper other than the text comes from the settings already on
  screen, and that is the whole feature — you get the one you tuned, twenty-five
  times, rather than a second set of controls to keep in step with the first. It is
  also why a set goes through the SAME build as the preview, one name at a time: the day
  those two diverge is the day a set stops matching the thing you approved.
*/

/** How many names a run will take. Past this the build is minutes long and the tab
 *  looks hung; a class list is thirty. */
export const MAX_NAMES = 100;

/**
 * Split what was typed into names.
 *
 * Newlines and commas both, because both are how a list arrives: typed one per line,
 * or pasted out of a spreadsheet cell. Blank lines are dropped rather than becoming
 * blank toppers, and duplicates are KEPT — two children in a class are called Sam,
 * and quietly printing one of them is the kind of helpfulness nobody asked for.
 */
export function parseNames(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** A filename-safe stem for the whole set. */
export function setFileName(names: string[]): string {
  const first = names[0]?.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'set';
  return names.length > 1 ? `${first}-plus-${names.length - 1}-pen-toppers` : `${first}-pen-topper`;
}

/**
 * Give every topper its place, plate by plate, and slide its parts there.
 *
 * Packed only once they are all built: the packer needs each one's footprint, and every name is
 * a different width.
 */
export function layOut(built: { label: string; result: GeometryResult }[], plate: [number, number]): SetTopper[] {
  const places = packShelf(built.map(({ result }) => ({ w: result.size[0], d: result.size[1] })), { plate });
  return built.map(({ label, result: { parts } }, i) => {
    const at = places[i]!;
    placeParts(parts, at.x, at.y);
    return { label, parts, plate: at.plate };
  });
}

/** Slide a built topper so its min corner lands on `(x, y)`. */
function placeParts(parts: PartMesh[], x: number, y: number): void {
  let minX = Infinity;
  let minY = Infinity;
  for (const { positions: v } of parts) {
    for (let i = 0; i < v.length; i += 3) {
      if (v[i]! < minX) minX = v[i]!;
      if (v[i + 1]! < minY) minY = v[i + 1]!;
    }
  }
  if (!Number.isFinite(minX)) return;
  const dx = x - minX;
  const dy = y - minY;
  for (const { positions: v } of parts) {
    for (let i = 0; i < v.length; i += 3) {
      v[i] = v[i]! + dx;
      v[i + 1] = v[i + 1]! + dy;
    }
  }
}

/**
 * Flatten one plate of a finished set into the part list the viewer and the exporter both take.
 *
 * Each topper gets its own `group`, which is what makes the export useful rather than
 * merely correct: the 3MF then carries one slicer OBJECT per name, so a name can be
 * moved, recoloured or deleted on the plate without touching the others. Merged into
 * one object instead, a set of twenty-five is a single un-editable slab — right on the
 * bed, wrong the moment anything needs changing.
 *
 * One group per TOPPER, so its colours stay one object: numbered by the topper, never by the
 * part, which once split every name into a loose body and loose letters. The number is there
 * because two children in a class are called Sam.
 */
export function setParts(toppers: SetTopper[], plate = 0): ExportPart[] {
  const out: ExportPart[] = [];
  let n = 0;
  for (const r of toppers) {
    if (r.plate !== plate) continue;
    n += 1;
    const group = `${r.label || 'topper'} ${plate + 1}-${n}`;
    for (const p of r.parts) {
      out.push({ ...p, group });
    }
  }
  return out;
}

/** Distinct plate numbers in a set, in order. */
export function platesOf(toppers: SetTopper[]): number[] {
  return [...new Set(toppers.map((r) => r.plate))].sort((a, b) => a - b);
}
