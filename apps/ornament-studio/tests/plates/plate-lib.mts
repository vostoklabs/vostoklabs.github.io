// What every test plate shares: manifold loaded in node, the project settings the bauble needs
// (each key checked against 3MFs saved by Bambu Studio), and one call that writes
// solids to a 3MF through the shelf's writer.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildThreeMF, exportPartOf, type ExportPart, type RGB } from '@vostok/export';
import { withScope } from '@vostok/manifold';
import type { HANGER } from '../../src/geometry/hanger';
import type { TOPS } from '../../src/geometry/tops';
import { BAUBLE_PROCESS } from '../../src/print';

const here = fileURLToPath(new URL('.', import.meta.url));
export const REPO = join(here, '../../../..');
/** Where the plate scripts write their files: ORNAMENT_PRINTS_DIR, or a local folder git ignores. */
export const PRINTS_DIR = process.env.ORNAMENT_PRINTS_DIR ?? join(REPO, '.work/ornament-test-prints');

export async function loadManifold(): Promise<any> {
  const Module = (await import(pathToFileURL(join(REPO, 'packages/manifold-noeval/manifold.js')).href)).default;
  const wasm = await Module();
  wasm.setup();
  return wasm;
}

/** The project settings every ornament file carries: the app's own table, so a test plate
 *  prints as the product does. */
export { BAUBLE_PROCESS };

export interface PlatePiece {
  /** The object's name in the slicer. */
  name: string;
  /** A manifold solid, already where it goes on the plate (x, y in mm, standing on z = 0). */
  solid: any;
  color: RGB;
  plate?: number;
  /** Pieces sharing a group are one object in the slicer, a part each. Default: its own name. */
  group?: string;
  /** The object's own slicer settings (the 3MF writer's `settings`), e.g. no brim. */
  settings?: Record<string, string>;
}

/** Writes the pieces as one 3MF, one object each. Returns the file's path. */
export function writePlate(file: string, title: string, pieces: PlatePiece[], process = BAUBLE_PROCESS, plateNames?: string[]): string {
  const parts: ExportPart[] = pieces.map((p) =>
    exportPartOf(p.solid.getMesh(), { name: p.name, group: p.group ?? p.name, color: p.color, ...(p.plate ? { plate: p.plate } : {}), ...(p.settings ? { settings: p.settings } : {}) }),
  );
  const bytes = buildThreeMF(parts, { title, generator: 'ornament-studio', application: 'Vostok Labs Ornament Studio (test plate)', plateSize: [256, 256], process, ...(plateNames ? { plateNames } : {}) });
  const path = join(PRINTS_DIR, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
  return path;
}

/** A test piece's label: `count` raised dots Ø 1.6, 0.6 high, standing on the face at height z
 *  (sunk 0.2 into it), placed by `at(i)`. They print on a face that prints facing up. */
export function labelDots(wasm: any, count: number, at: (i: number) => [number, number], z: number): any {
  return withScope((keep) => {
    let all: any = null;
    for (let i = 0; i < count; i++) {
      const [x, y] = at(i);
      const d = keep(keep(wasm.Manifold.cylinder(0.6 + 0.2, 0.8, 0.8, 24)).translate([x, y, z - 0.2]));
      all = all ? keep(all.add(d)) : d;
    }
    return all.translate([0, 0, 0]);
  });
}

/**
 * The underside a top printed with the bauble may have flatter than 40°, mm², because it bridges:
 * the crown of the Built-in loop's round hole (as the Ring's, 50° either side of the top). The
 * Hole's knob has none: its teardrop's roof is 45°.
 */
export function topKnownFlat(top: 'loop', t: typeof TOPS): number {
  const crownDeg = (100 * Math.PI) / 180;
  return t[top].thickness * t[top].inner * crownDeg;
}

/**
 * The underside a hanger may have flatter than 40°, mm², because it prints anyway: the ring's
 * Ø 7 hole bridges its crown; the star's 0.4 mm knife edges facing more than 50° down, one line
 * wide, and its string hole's crown.
 */
export function hangerKnownFlat(head: 'ring' | 'star', h: typeof HANGER): number {
  const crownDeg = (100 * Math.PI) / 180;
  if (head === 'ring') return h.ring.thickness * h.ring.inner * crownDeg;
  const { radius: R, knife, thickness: T, holeRadius } = h.star;
  const rIn = (R * Math.sin(Math.PI / 10)) / Math.sin((7 * Math.PI) / 10);
  const pt = (i: number) => {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? rIn : R;
    return [r * Math.cos(a), r * Math.sin(a)] as const;
  };
  let knifeArea = 0;
  for (let i = 0; i < 10; i++) {
    const [x0, y0] = pt(i);
    const [x1, y1] = pt(i + 1);
    const len = Math.hypot(x1 - x0, y1 - y0);
    // The edge's outward normal points down by more than 50° when its v part (−dx/len) is.
    if ((x1 - x0) / len > Math.sin((50 * Math.PI) / 180)) knifeArea += len * knife;
  }
  return knifeArea + T * holeRadius * crownDeg;
}

/**
 * The area of downward-facing surface flatter than `limitDeg` from horizontal, mm²: what would
 * sag or need support. Faces resting on the plate (z = 0) are left out.
 */
export function flatUndersideArea(m: any, limitDeg = 40): number {
  const mesh = m.getMesh();
  const v = mesh.vertProperties;
  const t = mesh.triVerts;
  const np = mesh.numProp;
  let area = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * np, b = t[i + 1] * np, c = t[i + 2] * np;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9 || nz >= 0 || Math.max(v[a + 2], v[b + 2], v[c + 2]) < 1e-3) continue;
    if (90 - Math.asin(Math.min(1, -nz / len)) * (180 / Math.PI) < limitDeg) area += len / 2;
  }
  return area;
}
