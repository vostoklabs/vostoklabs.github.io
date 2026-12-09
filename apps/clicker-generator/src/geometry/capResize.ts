// Letter blocks' keycaps made wider, longer or taller than drawn, without touching how they meet
// the switch: the stem, its socket and the inside of the skirt stay exactly as drawn.
//
// Why the inside stays: at a full press the skirt slides down round the switch's 15.6 mm flange
// with hardly any room (a Standard skirt is 15.67 mm inside), so a cap can only grow outward. A
// wider cap is the drawn cap scaled across, filled solid inside, and then the drawn inside cut out
// of it again; its wall thickens by however much wider it is.
//
// Taller is a band of the skirt's own section added low on the skirt, and as much added to the
// top of the stem, solid, so the cross goes in exactly as deep as before and the cap sits where
// it did. Only its top rises.
//
// Frame: the cap's own, centred on the switch axis, the bottom of its stem on z = 0 (or wherever
// a cut shorter left it). Every solid made here goes to `track`.
import { extrude } from '@vostok/manifold';

type Wasm = any;
type Solid = any;
type Track = <T extends { delete(): void }>(o: T) => T;

/** Whether a slice of the shell at `z` has a hole in it: the inside under the cap's top. */
function holedAt(shell: Solid, z: number, track: Track): boolean {
  const cs = track(shell.slice(z));
  const hull = track(cs.hull());
  return hull.area() - cs.area() > 1;
}

/** Where the cap's inside stops, mm: the highest height at which a slice is still a ring. The
 *  scan climbs from the bottom and stops at the first solid slice, so a dished top above the
 *  ceiling (also a ring) is never reached. */
export function ceilingOf(shell: Solid, track: Track): number {
  const bb = shell.boundingBox();
  const lo = bb.min[2] + 0.05;
  let last = lo;
  for (let z = lo; z < bb.max[2]; z += 0.25) {
    if (holedAt(shell, z, track)) last = z;
    else if (last > lo || z > lo + 1) break;
  }
  let a = last;
  let b = Math.min(bb.max[2], last + 0.25);
  for (let k = 0; k < 8; k++) {
    const m = (a + b) / 2;
    if (holedAt(shell, m, track)) a = m;
    else b = m;
  }
  return a;
}

/**
 * The shell `sx` times as wide and `sy` times as long, its inside as drawn.
 *
 * The fill is the widened shell's hull, a hair smaller so it never shares a face with the outside,
 * cut off just above the ceiling (where the top plate is solid anyway, below any dish). The inside
 * is the drawn shell's hull less the shell, to the same height, its largest piece, with its mouth
 * carried below the skirt so the cut never lies flat on the cap's bottom face.
 */
export function widenCap(wasm: Wasm, shell: Solid, sx: number, sy: number, track: Track): Solid {
  const bb = shell.boundingBox();
  const zLo = bb.min[2];
  const slabTop = ceilingOf(shell, track) + 0.3;

  const below = track(track(shell.hull()).trimByPlane([0, 0, -1], -slabTop));
  const pieces: Solid[] = track(below.subtract(shell)).decompose();
  pieces.forEach(track);
  let inside = pieces.reduce((a, b) => (b.volume() > a.volume() ? b : a));
  const mouth = track(inside.slice(zLo + 0.05));
  inside = track(inside.add(track(track(extrude(wasm, mouth, 1.1)).translate([0, 0, zLo - 1]))));

  const wide = track(shell.scale([sx, sy, 1]));
  const fill = track(track(track(wide.hull()).scale([0.99, 0.99, 1])).trimByPlane([0, 0, -1], -slabTop));
  return track(track(wide.add(fill)).subtract(inside));
}

/** How high up the skirt the band goes in, mm above its bottom: low, where the skirt is a plain
 *  wall on every profile. */
const BAND_AT_MM = 1;

/** The shell `h` taller: cut low on the skirt, the top half lifted by `h`, the gap filled with the
 *  skirt's own section. Each piece overlaps the next by 0.01 mm so they weld, never touch. */
export function tallerShell(wasm: Wasm, shell: Solid, h: number, track: Track): Solid {
  const zc = shell.boundingBox().min[2] + BAND_AT_MM;
  const section = track(shell.slice(zc));
  const lower = track(shell.trimByPlane([0, 0, -1], -zc));
  const upper = track(track(shell.trimByPlane([0, 0, 1], zc)).translate([0, 0, h]));
  const band = track(track(extrude(wasm, section, h + 0.02)).translate([0, 0, zc - 0.01]));
  return track(track(lower.add(band)).add(upper));
}

/** The stem `h` taller: its post carried up, solid, from its top. The socket underneath, open up
 *  to the old top, keeps its depth, so the cross goes in as far as it did. */
export function tallerStem(wasm: Wasm, stem: Solid, h: number, track: Track): Solid {
  const top = stem.boundingBox().max[2];
  const outline = track(track(stem.slice(top - 0.05)).hull());
  const post = track(track(extrude(wasm, outline, h + 0.05)).translate([0, 0, top]));
  return track(stem.add(post));
}
