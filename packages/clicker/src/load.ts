// The clicker's own files made ready to build with. The MX socket, the keycap post and the switch
// are each drawn in a frame of their own; here they come into the one every part is built in:
// Z = 0 is the switch-plate top, where the switch latches, and the switch's axis is at the XY origin.
//
// Meshes in, not files: reading a 3MF is a connector's job, so the app does it.
import { MX_SEAT } from './key-caps';
import { meshToSolid } from './key-parts';
import { makeSwitchKit, seatPost, type SwitchKit } from './switch-kit';
import type { KeycapAsset } from './types';

type Wasm = any;
type Solid = any;

/** A mesh as a file has it. */
export interface PlainMesh {
  positions: Float32Array;
  indices: Uint32Array;
}

/** The socket on its axis, its flat TOP face on Z = 0: it cuts downward (-Z) into the body. A new
 *  solid, which the caller owns. */
export function placeSocket(socket: Solid): Solid {
  const bb = socket.boundingBox();
  return socket.translate([-(bb.min[0] + bb.max[0]) / 2, -(bb.min[1] + bb.max[1]) / 2, -bb.max[2]]);
}

/** The post on its axis, and where that was in its file. Its Z stays as authored: its top is the
 *  height the underside of a cap rests at above the plate. A new solid, which the caller owns. */
export function placeStem(stem: Solid): { solid: Solid; x: number; y: number } {
  const bb = stem.boundingBox();
  const x = (bb.min[0] + bb.max[0]) / 2;
  const y = (bb.min[1] + bb.max[1]) / 2;
  return { solid: stem.translate([-x, -y, 0]), x, y };
}

/**
 * The switch, moved in place: a picture only, nothing is cut from it or measured off it (its sizes
 * are written down: MX_SEAT, MX_BANDS). Sideways by as much as the stem, so it stays coaxial with
 * cap and socket. In height it seats itself: the bottom of its widest section, the top housing's
 * shoulder that rests on the plate, goes to Z = 0, whatever Z the file was drawn at.
 */
export function placeSwitch(v: Float32Array, x: number, y: number): { lift: number; zmin: number; zmax: number } {
  let maxExtent = 0;
  for (let i = 0; i < v.length; i += 3) {
    v[i]! -= x;
    v[i + 1]! -= y;
    const e = Math.max(Math.abs(v[i]!), Math.abs(v[i + 1]!));
    if (e > maxExtent) maxExtent = e;
  }
  const wide = maxExtent * 0.96; // the top housing is the single widest feature
  let seatZ = Infinity;
  for (let i = 0; i < v.length; i += 3) {
    if (Math.max(Math.abs(v[i]!), Math.abs(v[i + 1]!)) >= wide && v[i + 2]! < seatZ) seatZ = v[i + 2]!;
  }
  let zmin = Infinity;
  let zmax = -Infinity;
  for (let i = 0; i < v.length; i += 3) {
    v[i + 2]! -= seatZ; // raise so the seating shoulder sits at Z = 0
    if (v[i + 2]! < zmin) zmin = v[i + 2]!;
    if (v[i + 2]! > zmax) zmax = v[i + 2]!;
  }
  return { lift: -seatZ, zmin, zmax };
}

/** A keycap file (the keycap generator's own): shell mesh at the top level, the MX stem as its
 *  own body, and metadata describing its top and its stem. Authored in the same Z frame as the
 *  MX assets, so no re-anchoring is needed. */
export function toKeycapAsset(json: any): KeycapAsset | null {
  if (!json?.positions || !json?.indices || !json?.meta) return null;
  return {
    shell: { positions: json.positions, indices: json.indices },
    stem: json.stem ?? null,
    meta: json.meta,
  };
}

/** What a build of a clicker is made with. */
export interface ClickerParts {
  /** The socket, and the post raised onto the slider it really rests on. */
  kit: SwitchKit;
  /** The switch as the preview shows it, in place. */
  switchMesh: PlainMesh;
}

/** The parts from the three MX files' meshes. Kept for as long as the app builds clickers. */
export function loadClickerParts(wasm: Wasm, files: { socket: PlainMesh; stem: PlainMesh; switch: PlainMesh }): ClickerParts {
  const raw = [files.socket, files.stem].map((m) => meshToSolid(wasm, m.positions, m.indices));
  const socket = placeSocket(raw[0]);
  const stem = placeStem(raw[1]);
  const kit = makeSwitchKit(socket, seatPost(stem.solid, MX_SEAT.slider));
  for (const s of [...raw, stem.solid]) s.delete();
  const positions = Float32Array.from(files.switch.positions);
  placeSwitch(positions, stem.x, stem.y);
  return { kit, switchMesh: { positions, indices: files.switch.indices } };
}
