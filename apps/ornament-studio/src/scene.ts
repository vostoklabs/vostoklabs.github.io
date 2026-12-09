// A built ornament as the viewer draws it: the parts in their colours and finishes, the bauble's
// hanger screwed home or standing beside it, a flat piece stood up facing the camera. The stage,
// the tile pictures (scripts/pictures) and the template pictures (scripts/templates) all draw
// through here.
import type { ViewerPart } from '@vostok/viewer';
import type { Surface } from '@vostok/viewer/surface';
import { GOLD, symbolsColourOf, type OrnamentSettings } from './state';
import type { BuildResult, MeshOut } from './geometry/build';
import type { FlatResult } from './geometry/flatTypes';
import type { Pose } from './geometry/bells';

/** Ornament: as it hangs. Plates: what the file holds, as it prints. */
export type View = 'ornament' | 'plates';

/** A mesh with the surface the worker worked out for it (`src/worker.ts`): the normals, and the
 *  body's shading by its own relief, so the stage draws it with nothing to work out. The mesh
 *  itself is what the file gets. */
export type WithSurface = { surface?: Surface };

export const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** Gold and silver print in metallic filament; everything else is shown as plain matte plastic,
 *  so the pattern reads by its depth, as it will on the print. */
const METALLIC = new Set([GOLD, '#cfd0d2']);
const finishOf = (hex: string): ViewerPart['finish'] => (METALLIC.has(hex.toLowerCase()) ? 'metal' : undefined);

/** A mesh's triangles as the viewer takes them: its worked-out surface when it has one. */
function drawnOf(m: { vertProperties: Float32Array; triVerts: Uint32Array } & WithSurface): Pick<ViewerPart, 'positions' | 'indices' | 'normals' | 'shade'> {
  const s = m.surface;
  if (!s) return { positions: m.vertProperties, indices: m.triVerts };
  return { positions: s.positions, indices: s.indices, normals: s.normals, ...(s.shade ? { shade: s.shade } : {}) };
}

export const toPart = (name: string, m: MeshOut & WithSurface, hex: string): ViewerPart => ({ name, ...drawnOf(m), color: rgb(hex), finish: finishOf(hex) });
/** The bauble's body: shaded by its own relief, so the grooves read darker and the crests lighter,
 *  as they do on the print under a lamp (worked out in the worker, or by the viewer for a mesh
 *  without its surface). */
export const bodyPart = (name: string, m: { vertProperties: Float32Array; triVerts: Uint32Array } & WithSurface, hex: string): ViewerPart => ({ name, ...drawnOf(m), color: rgb(hex), finish: finishOf(hex), cavity: true });

/** A copy of a mesh and its surface moved by `move`, which maps a point (and, with `turnOnly`, a
 *  normal: the move without its shift) in place. */
function moved<M extends MeshOut & WithSurface>(m: M, move: (p: Float32Array, i: number, out: Float32Array, turnOnly: boolean) => void, extra: Partial<MeshOut> = {}): M {
  const map = (v: Float32Array, turnOnly: boolean) => {
    const out = new Float32Array(v.length);
    for (let i = 0; i < v.length; i += 3) move(v, i, out, turnOnly);
    return out;
  };
  const s = m.surface;
  return {
    ...m,
    ...extra,
    vertProperties: map(m.vertProperties, false),
    ...(s ? { surface: { ...s, positions: map(s.positions, false), normals: map(s.normals, true) } } : {}),
  };
}

/** A copy of a mesh turned about z by `turn` degrees and moved by (dx, 0, dz). */
export function placed<M extends MeshOut & WithSurface>(m: M, turn: number, dx: number, dz: number): M {
  const a = (turn * Math.PI) / 180;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  return moved(m, (v, i, out, turnOnly) => {
    out[i] = v[i]! * c - v[i + 1]! * sn + (turnOnly ? 0 : dx);
    out[i + 1] = v[i]! * sn + v[i + 1]! * c;
    out[i + 2] = v[i + 2]! + (turnOnly ? 0 : dz);
  });
}

/** A copy of a printed piece where it hangs (`Pose`): turned over about x when it printed upside
 *  down, then moved. */
export function posed<M extends MeshOut & WithSurface>(m: M, p: Pose): M {
  const k = p.over ? -1 : 1;
  const zs = p.over ? { zMin: p.z - m.zMax, zMax: p.z - m.zMin } : { zMin: m.zMin + p.z, zMax: m.zMax + p.z };
  return moved(m, (v, i, out, turnOnly) => {
    out[i] = v[i]! + (turnOnly ? 0 : p.x);
    out[i + 1] = k * v[i + 1]! + (turnOnly ? 0 : p.y);
    out[i + 2] = k * v[i + 2]! + (turnOnly ? 0 : p.z);
  }, zs);
}

/**
 * A flat piece as it hangs: stood up (its y becomes height) with its face to the front (−y),
 * where the stage looks at it square on, the piece's lowest y (`y0`, the same for all its parts,
 * so they move alike) on z = 0.
 */
export function upright<M extends MeshOut & WithSurface>(m: M, y0: number, thickness: number): M {
  return moved(m, (v, i, out, turnOnly) => {
    // Stood up: x stays, the face (+z) turns to the front (−y), y becomes height.
    out[i] = v[i]!;
    out[i + 1] = -(v[i + 2]! - (turnOnly ? 0 : thickness / 2));
    out[i + 2] = v[i + 1]! - (turnOnly ? 0 : y0);
  }, { zMin: 0, zMax: m.zMax });
}

/**
 * Ornament: the bauble with its hanger screwed on, as it hangs. Plates: what the file holds, the
 * ornament on plate 1 and the hanger standing beside it (`maxR` is the body's widest radius) as it
 * prints on plate 2, and glue-in letters face down in front of it. `apart`: the words' part drawn
 * one item at a time (`BuildResult.items`, each named `Words:<key>`), so a drag can move one.
 */
export function baubleParts(result: BuildResult, s: OrnamentSettings, maxR: number, view: View, apart = false): ViewerPart[] {
  // As it hangs, a piece that prints turned over or apart (the Icicle on its neck, the jingle
  // bell's halves and ball) goes back where it hangs; in Plates, it stays where it prints.
  const hung = <M extends MeshOut & WithSurface>(m: M, pose: Pose | undefined): M => (view === 'ornament' && pose ? posed(m, pose) : m);
  const parts = [bodyPart('Ornament', hung(result.body, result.hang), s.bodyColor)];
  if (result.stripes) parts.push(bodyPart('Stripes', hung(result.stripes, result.hang), s.stripeColor));
  // Glue-in: the pieces sit in their slots as it hangs; in Plates they lie face down on their own
  // plate, in front of the ornament's.
  const glued = result.letters;
  if (glued && view === 'plates') {
    let x0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < glued.vertProperties.length; i += 3) {
      x0 = Math.min(x0, glued.vertProperties[i]!);
      x1 = Math.max(x1, glued.vertProperties[i]!);
      y1 = Math.max(y1, glued.vertProperties[i + 1]!);
    }
    parts.push(toPart('Letters', posed(glued, { over: false, x: -(x0 + x1) / 2, y: -maxR - 15 - y1, z: 0 }), s.wordsColor));
  } else if (apart && view === 'ornament' && result.items?.length) {
    // A symbol in a colour of its own is drawn in it.
    for (const item of result.items) parts.push(toPart(`Words:${item.key}`, hung(item, result.hang), result.symbols && item.key.startsWith('symbol:') ? symbolsColourOf(s) : s.wordsColor));
  } else {
    if (result.words) parts.push(toPart('Words', hung(result.words, result.hang), s.wordsColor));
    if (result.symbols) parts.push(toPart('Symbols', hung(result.symbols, result.hang), symbolsColourOf(s)));
  }
  for (const x of result.extras ?? []) parts.push(bodyPart(x.name, hung(x.mesh, x.hang), s.bodyColor));
  // On the plates, the hanger stands to the right of everything on plate 1.
  let right = maxR;
  for (const m of result.extras?.length ? [result.body, ...result.extras.map((x) => x.mesh)] : [])
    for (let i = 0; i < m.vertProperties.length; i += 3) right = Math.max(right, m.vertProperties[i]!);
  // A top printed with the bauble stands on its neck in both views, as it prints.
  if (result.top) parts.push(toPart('Hanger', hung(result.top, result.hang), s.hangerColor));
  // The Hole and the tops have no hanger to screw in.
  if (!result.hanger || !result.seat) return parts;
  if (view === 'ornament') parts.push(toPart('Hanger', placed(result.hanger, result.seat.turn, 0, result.seat.lift), s.hangerColor));
  else parts.push(toPart('Hanger', placed(result.hanger, 0, right + 24, 0), s.hangerColor));
  return parts;
}

/** The lowest y of a flat piece's parts, as it prints: where `upright` stands it. */
export function lowestY(meshes: MeshOut[]): number {
  let y0 = Infinity;
  for (const m of meshes) {
    const v = m.vertProperties;
    for (let i = 1; i < v.length; i += 3) if (v[i]! < y0) y0 = v[i]!;
  }
  return y0;
}

/** Ornament: the flat piece upright, facing you. Plates: as it prints, face up. */
export function flatParts(result: FlatResult, thickness: number, view: View): ViewerPart[] {
  const y0 = lowestY(result.parts.map((p) => p.mesh));
  return result.parts.map((p) => toPart(p.name, view === 'ornament' ? upright(p.mesh, y0, thickness) : p.mesh, p.colour));
}
