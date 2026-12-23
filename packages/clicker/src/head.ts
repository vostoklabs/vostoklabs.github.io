// The clicker where it meets its switch, from below and from above: the underside of the head, and
// the slot in the base. Every head is finished here, whatever its shape, so that what holds the switch
// is made in one place.
import { extrude, type Keep } from '@vostok/manifold';
import { place } from './switch-kit';

type Wasm = any;
type Solid = any;
type Section = any;

/** How thick the skirt round a head is, mm. */
export const SKIRT_MM = 1.4;
/** Half the square round a post that the skirt keeps out of, mm. */
const POST_CLEAR_MM = 6;
/** How far the skirt goes up into the face, so the two are joined by volume and not by a seam. */
const INTO_FACE_MM = 0.3;

/** Where a switch is: its axis, and how far it is turned, degrees. */
export interface SwitchSpot {
  x: number;
  y: number;
  rotation?: number;
}

export interface HeadParts {
  /** What shows from above, closed: the flat plate with its picture carved out, or a shaped face. */
  face: Solid;
  /** The outline of its wall, which the skirt carries on down. */
  plate: Section;
  /** The post with its fit, on the axis at the origin, standing on `bottomZ`. One goes on every switch. */
  post: Solid;
  switches: readonly SwitchSpot[];
  /** Where the skirt and the posts end, on one plane, so the head stands flat on a table. */
  bottomZ: number;
  /** Where the skirt meets the face, and the top of the face. */
  undersideZ: number;
  topZ: number;
  /** How thick the skirt is, mm. Default SKIRT_MM. */
  skirt?: number;
}

/**
 * A head: its face, a full post under it for every switch, and a thin skirt hanging from its edge,
 * hollow in between. Where the outline comes too near a post, the head is made wider there:
 * `widenedMm2` is how much of that shows from above.
 */
export function hollowHead(wasm: Wasm, keep: Keep, o: HeadParts): { solid: Solid; widenedMm2: number } {
  const { face, plate, switches, bottomZ, undersideZ, topZ, skirt = SKIRT_MM } = o;
  const upFrom = (cs: Section, z: number, h: number): Solid => keep(keep(extrude(wasm, cs, h)).translate([0, 0, z]));
  let head = face;
  for (const sw of switches) head = keep(head.add(placed(keep, o.post, sw)));
  if (undersideZ - bottomZ <= 0.4) return { solid: head, widenedMm2: 0 };
  // Root issue: any 2-D ring-minus-stemZone is algebraically identical to
  // punching a notch in the border. The only notch-free approach is to ensure
  // the skirt base plate's outer edge is already OUTSIDE the stem zone, so no
  // material ever needs to be removed.
  //
  // Strategy: expand the skirt plate outward by unioning it with a square
  // that is (12 + 2×skirt) wide — guaranteeing the ring's INNER edge
  // sits exactly at the 12 mm stem-clear boundary. The ring outer edge is wherever
  // the original plate or this guard square is larger (whichever is further out).
  // No subtraction → no notch → continuous border.
  //
  // Z flush: where the skirt's plate exceeds the original one we add a thin
  // backing fill so the skirt top has something solid above it (no ledge/gap).
  const guard = 2 * (POST_CLEAR_MM + skirt);
  let outer: Section = plate;
  for (const sw of switches) {
    const square = keep(keep(wasm.CrossSection.square([guard, guard], true)).translate([sw.x, sw.y]));
    outer = keep(outer.add(square));
  }
  const inner = keep(outer.offset(-skirt, 'Miter', 2.0));
  if (inner.isEmpty()) return { solid: head, widenedMm2: 0 };
  head = keep(head.add(upFrom(keep(outer.subtract(inner)), bottomZ, undersideZ - bottomZ + INTO_FACE_MM)));
  const more = keep(outer.subtract(plate));
  if (more.isEmpty()) return { solid: head, widenedMm2: 0 };
  // The fill goes all the way from the skirt bottom to the top of the face, so the wider part is
  // level with it — no step, no ledge.
  head = keep(head.add(upFrom(more, bottomZ, topZ - bottomZ)));
  return { solid: head, widenedMm2: more.area() };
}

/**
 * A base with the slot of every switch cut into the floor of its well. `socket` is the file's own
 * with its fit (`socketCutter`), and nothing else is taken away: its top is the plate the switch
 * latches in, so the floor of the well is at Z = 0, and what is left under it is the base's floor.
 */
export function cutSlots(keep: Keep, base: Solid, socket: Solid, switches: readonly SwitchSpot[]): Solid {
  return switches.reduce<Solid>((b, sw) => keep(b.subtract(placed(keep, socket, sw))), base);
}

/** A part of the switch where that switch is, turned with it. */
const placed = (keep: Keep, solid: Solid, { x, y, rotation = 0 }: SwitchSpot): Solid => place({ keep }, solid, { x, y, z: 0, rotation });
