// The screw-in hanger, built as it prints: stub down on the plate, the head up. Every surface is
// at least 40° from horizontal, so it needs no supports.
//
//   stub     the shelf's thread (`threadStub`), tip on z = 0, shrunk by the Fit
//   seat     a 45° cone from the stub's core out to the grip. It seats in the bore's 45° lead-in:
//            that is the stop.
//   grip     a knurled band you turn the hanger by (test plate A: a ring snapped when it was
//            turned by its loop). Straight flutes, like a bottle cap: their walls are vertical,
//            they run out through a 45° chamfer at the top and start on the seat cone's flat
//            top, so nothing faces down.
//   head     what the string goes through, standing on the grip's top:
//              ring       a loop standing in the plane of the axis, a 45° web at its root
//              star       a five-pointed star bevelled 45° on every edge (the gem cut)
//              ball       a ball on a 45° cone, a string hole through it
//              bar        a bar lying across, on a 45° keel, the string through its length
//              cushion    a pillow standing on its corner: its faces leave the seam at 45°
//              scalloped  a disc of eight round lobes, bevelled 45° to a sharp edge
//            Every string hole but the Ring's and the Star's is a teardrop, its roof 45°.
//
// The Hole is no hanger at all: a string hole through the knob the bauble ends in (`tops.ts`), so
// the bauble prints alone.
import { csOf, extrude, revolve, solidFromMesh, withScope } from '@vostok/manifold';
import { THREAD_RADII, threadStub } from '@vostok/turned';

/** The screw-in heads. The Hole (a string hole in the neck, no hanger) is not one of them. */
export type HangerHead = 'ring' | 'star' | 'ball' | 'bar' | 'cushion' | 'scalloped';
export const HANGER_HEADS: readonly HangerHead[] = ['ring', 'star', 'ball', 'bar', 'cushion', 'scalloped'];

export interface HangerOptions {
  head: HangerHead;
  /** mm a side between the stub and the bore. */
  fit: number;
  /** The click-stop ridge on the stub's last 3 mm. Off: plate A found the plain thread holds
   *  and turns more smoothly. Default false. */
  ridge?: boolean;
  /** Height of the knurled grip, mm. Default `HANGER.grip`. */
  grip?: number;
}

/** The hanger's sizes, mm. */
export const HANGER = {
  stubLength: 5.5,
  /** The grip's radius: Ø 16, a little wider than the neck (Ø 14.5) it screws onto. */
  collarRadius: 8,
  /** The grip's height: about one fingertip, so thumb and finger turn it without touching the
   *  loop. Test plate A2 prints 8 and 10. */
  grip: 8,
  /** Straight knurl: 20 flutes 1.2 mm wide at the surface, 0.6 at the floor, 0.7 deep (teeth
   *  1.3 mm wide, three lines of a 0.4 nozzle), and a 0.6 mm 45° chamfer round the top. */
  knurl: { count: 20, width: 1.2, floor: 0.6, depth: 0.7, chamfer: 0.6 },
  /** The loop: 3.6 mm thick (3 on plate A, where one snapped), with a 1 mm 45° web each side of
   *  its root. */
  ring: { outer: 6, inner: 3.5, thickness: 3.6, web: 1 },
  /** Gem-cut star: 3 thick, a 0.4 knife edge, 45° bevels 1.3 wide each side. */
  star: { radius: 13, thickness: 3, knife: 0.4, holeRadius: 1.75 },
  /** The teardrop string hole of every newer head: Ø 4 (a ribbon takes Ø 3.5), its roof 45°. */
  stringHole: 2,
  /** A ball Ø 13 on a 45° cone that meets the grip Ø 7.6 across. */
  ball: { radius: 6.5, waist: 3.8 },
  /** A bar Ø 9, 13 long (inside the grip's top), on a keel 4 wide at the grip; its ends
   *  chamfered 0.6 like the grip's. */
  bar: { radius: 4.5, length: 13, keel: 2, chamfer: 0.6 },
  /** A rounded square 14 a side (corners r 5.2) standing on its corner, 6 thick; its faces leave
   *  the seam at 45° and curve flat 4.7 in (π/2 × half the thickness, which the corners must
   *  exceed). `sink`: how far its corner stands into the grip. */
  cushion: { half: 7, corner: 5.2, thickness: 6, sink: 3 },
  /** Eight lobes r 3.6 on a circle r 7.5 (Ø 22 over the lobes), 3.6 thick, bevelled 45° to a
   *  sharp edge; a lobe-to-lobe notch at the bottom, the two lobes either side standing `sink`
   *  into the grip. */
  scalloped: { radius: 7.5, lobe: 3.6, lobes: 8, thickness: 3.6, sink: 2 },
} as const;

/** Height of the seat cone's top (where the grip starts) above the stub's tip. */
export function gripBottom(fit: number): number {
  return HANGER.stubLength + (HANGER.collarRadius - (THREAD_RADII.minor - fit));
}

/** Height of the grip's flat top above the stub's tip: where the head stands. */
export function collarTop(fit: number, grip: number = HANGER.grip): number {
  return gripBottom(fit) + grip;
}

/** The whole hanger as one solid, stub tip on z = 0. The caller owns it. */
export function buildHanger(wasm: any, o: HangerOptions): any {
  const grip = o.grip ?? HANGER.grip;
  return withScope((keep) => {
    const stub = keep(threadStub(wasm, { clearance: o.fit, ridge: o.ridge ?? false, length: HANGER.stubLength }));
    const r0 = THREAD_RADII.minor - o.fit;
    const L = HANGER.stubLength;
    const R = HANGER.collarRadius;
    const z0 = gripBottom(o.fit);
    const top = z0 + grip;
    // The seat, turned: from the stub's core at its top, out at 45° to the grip.
    // Every link of a chain is kept: an intermediate nobody deletes stays in the heap for good.
    const seat = keep(keep(wasm.Manifold.cylinder(R - r0, r0, R, 90)).translate([0, 0, L]));
    const band = keep(knurledBand(wasm, z0, top));
    const head = keep(headOf(wasm, o.head, top));
    return keep(keep(stub.add(seat)).add(band)).add(head);
  });
}

/**
 * Where a head's string goes through, for a hanger whose grip's top is at `top`: the hole's
 * axis, the height of its centre, and the radius of its round part.
 */
export function stringHole(head: HangerHead, top: number): { axis: 'x' | 'y'; z: number; r: number } {
  const t = HANGER.stringHole;
  switch (head) {
    case 'ring': return { axis: 'y', z: top + 0.75 * HANGER.ring.outer, r: HANGER.ring.inner };
    case 'star': return { axis: 'y', z: top + HANGER.star.radius * Math.cos(Math.PI / 5) - 0.6, r: HANGER.star.holeRadius };
    case 'ball': {
      const { radius, waist } = HANGER.ball;
      // The cone rises as far as it widens: from (waist, top) to the ball's 45° point.
      return { axis: 'y', z: top + 2 * radius * Math.SQRT1_2 - waist, r: t };
    }
    case 'bar': {
      const { radius, keel } = HANGER.bar;
      // The keel's flank runs at 45° from the bar's 45° point down to `keel` off the axis.
      return { axis: 'x', z: top + 2 * radius * Math.SQRT1_2 - keel, r: t };
    }
    case 'cushion': {
      const { half, corner, sink } = HANGER.cushion;
      return { axis: 'y', z: top - sink + (half - corner) * Math.SQRT2 + corner, r: t };
    }
    case 'scalloped': {
      const { radius, lobe, lobes, sink } = HANGER.scalloped;
      // The two lowest lobes reach radius·cos(π/lobes) + lobe below the centre.
      return { axis: 'y', z: top - sink + radius * Math.cos(Math.PI / lobes) + lobe, r: t };
    }
  }
}

/** The head standing on the grip's top at `top`. */
function headOf(wasm: any, head: HangerHead, top: number): any {
  switch (head) {
    case 'ring': return ringHead(wasm, top);
    case 'star': return starHead(wasm, top);
    case 'ball': return ballHead(wasm, top);
    case 'bar': return barHead(wasm, top);
    case 'cushion': return cushionHead(wasm, top);
    case 'scalloped': return scallopedHead(wasm, top);
    default: throw new Error(`buildHanger: no screw-in head "${String(head)}" (the Hole has no hanger: its string goes through the body's knob)`);
  }
}

/** The grip from z0 to top: a fluted cylinder, its top edge chamfered 45°. */
function knurledBand(wasm: any, z0: number, top: number): any {
  const R = HANGER.collarRadius;
  const { count, width, floor, depth, chamfer } = HANGER.knurl;
  const a1 = width / 2 / R;
  const a2 = floor / 2 / (R - depth);
  const step = (2 * Math.PI) / count;
  const ring: [number, number][] = [];
  const at = (r: number, a: number) => ring.push([r * Math.cos(a), r * Math.sin(a)]);
  for (let k = 0; k < count; k++) {
    const c = k * step;
    // A flute: down its wall, across its floor, up the other wall; then the tooth's arc.
    at(R, c - a1);
    at(R - depth, c - a2);
    at(R - depth, c + a2);
    at(R, c + a1);
    const arc = 4;
    for (let i = 1; i < arc; i++) at(R, c + a1 + ((step - 2 * a1) * i) / arc);
  }
  return withScope((keep) => {
    const fluted = keep(keep(extrude(wasm, keep(csOf(wasm, [ring])), top - z0)).translate([0, 0, z0]));
    // What stays: everything inside a 45° cone that takes `chamfer` off the top edge. Its own
    // top is above the band's, so no face of it lies on one of the band's.
    const keepShape = keep(
      revolve(wasm, keep(csOf(wasm, [[0, z0 - 1], [R + 1, z0 - 1], [R + 1, top - chamfer - 1], [R - chamfer - 1, top + 1], [0, top + 1]])), 90),
    );
    return fluted.intersect(keepShape);
  });
}

/**
 * A ring standing in the XZ plane on the grip's top. Its centre is 0.75 × its radius above the
 * grip, so where the outside leaves the grip it leans 41° from horizontal; the hole (Ø 7)
 * bridges its top. A web each side of the root, 45° up to the loop's faces, carries a twist
 * into the grip.
 */
function ringHead(wasm: any, top: number): any {
  const { outer, inner, thickness, web } = HANGER.ring;
  const circle = (r: number, n: number, cw: boolean): [number, number][] =>
    Array.from({ length: n }, (_, i) => {
      const a = ((cw ? -i : i) / n) * 2 * Math.PI;
      return [r * Math.cos(a), r * Math.sin(a)] as [number, number];
    });
  return withScope((keep) => {
    const annulus = keep(csOf(wasm, [circle(outer, 72, false), circle(inner, 60, true)]));
    const slab = keep(extrude(wasm, annulus, thickness));
    // Lay it in the XZ plane, centred on y = 0, its centre 0.75 × outer above the grip.
    const loop = keep(keep(keep(slab.translate([0, 0, -thickness / 2])).rotate([90, 0, 0])).translate([0, 0, top + 0.75 * outer]));
    // The web: in the YZ plane a trapezoid from the loop's faces out `web` at the grip's top, up
    // at 45° to the faces `web` higher, which is the hole's lowest point. Along x it stays inside
    // the loop's own footprint on the grip (±4 mm), sunk 0.3 into the grip.
    const half = thickness / 2;
    const hx = 3.4;
    const section = keep(csOf(wasm, [[[-half - web - 0.3, -0.3], [half + web + 0.3, -0.3], [half, web], [-half, web]]]));
    const prism = keep(extrude(wasm, section, 2 * hx));
    // The prism is (section x, section y, length) = (y, z, x) of the world: a quarter turn about
    // x, then one about z, which manifold applies in that order.
    const webs = keep(keep(prism.translate([0, 0, -hx])).rotate([90, 0, 90]));
    return loop.add(keep(webs.translate([0, 0, top])));
  });
}

/**
 * A five-pointed star standing point-up in the XZ plane, every edge bevelled 45°: the gem cut.
 * Whatever an edge's direction, its bevel faces lean at least 45°, so a star prints upright with
 * no supports; only the 0.4 mm knife edge faces straight down under an arm, one line wide. A post
 * carries it from the grip, and a Ø 3.5 hole through its middle takes the string.
 */
function starHead(wasm: any, top: number): any {
  const { radius: R, thickness: T, knife, holeRadius } = HANGER.star;
  const bevel = (T - knife) / 2;
  const rIn = (R * Math.sin(Math.PI / 10)) / Math.sin((7 * Math.PI) / 10);
  // Point up, counter-clockwise in (u, v).
  const outline: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? rIn : R;
    outline.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  const inset = offsetMitre(outline, bevel);
  // Rings through the thickness w: the inset face, the knife edge's two sides, the other face.
  const rings: [[number, number][], number][] = [
    [inset, -T / 2],
    [outline, -knife / 2],
    [outline, knife / 2],
    [inset, T / 2],
  ];
  const n = outline.length;
  const vert: number[] = [];
  // Local (u, v, w) laid as world (x, y, z) = (u, −w, v + cz): a turn about x, not a mirror.
  const legs = R * Math.cos(Math.PI / 5); // how far the lower points reach below the centre
  const cz = top + legs - 0.6;
  const put = (u: number, v: number, w: number) => vert.push(u, -w, v + cz);
  for (const [ring, w] of rings) for (const [u, v] of ring) put(u, v, w);
  const back = vert.length / 3;
  put(0, 0, -T / 2);
  const front = back + 1;
  put(0, 0, T / 2);
  const tri: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri.push(front, 3 * n + i, 3 * n + j); // front face, seen from +w: counter-clockwise
    tri.push(back, j, i);
    for (let k = 0; k < 3; k++) {
      const a = k * n;
      const b = (k + 1) * n;
      tri.push(a + i, a + j, b + j, a + i, b + j, b + i);
    }
  }
  return withScope((keep) => {
    const star = keep(solidFromMesh(wasm, { numProp: 3, vertProperties: Float32Array.from(vert), triVerts: Uint32Array.from(tri) }));
    // The post: from inside the grip to under the hole, thinner than the star so no face meets.
    const postTop = cz - holeRadius - 1.5;
    const post = keep(keep(wasm.Manifold.cube([5, T - 0.8, postTop - top + 1])).translate([-2.5, -(T - 0.8) / 2, top - 1]));
    const hole = keep(keep(keep(keep(wasm.Manifold.cylinder(T + 2, holeRadius, holeRadius, 32)).translate([0, 0, -T / 2 - 1])).rotate([90, 0, 0])).translate([0, 0, cz]));
    return keep(star.add(post)).subtract(hole);
  });
}

type Pt = [number, number];

/** A teardrop of radius `r` round (cx, cy), its point up: a circle whose top is two 45° flats
 *  meeting r·√2 above the centre, so a hole of this shape lying on its side prints without
 *  support. Counter-clockwise. */
export function teardrop(r: number, cx = 0, cy = 0, segments = 36): Pt[] {
  const out: Pt[] = [[cx, cy + r * Math.SQRT2]];
  // From the left flat's foot (135°) round the bottom to the right one's (405°).
  for (let i = 0; i <= segments; i++) {
    const a = (3 * Math.PI) / 4 + (i / segments) * (3 * Math.PI) / 2;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** A teardrop hole through a head along y, centred at height cz: the solid to subtract. */
function holeAlongY(wasm: any, cz: number, length: number): any {
  return withScope((keep) => {
    const prism = keep(extrude(wasm, keep(csOf(wasm, teardrop(HANGER.stringHole))), length));
    // The teardrop's up (its y) becomes the world's z: a quarter turn about x.
    return keep(keep(prism.translate([0, 0, -length / 2])).rotate([90, 0, 0])).translate([0, 0, cz]);
  });
}

/**
 * A ball on a 45° cone: the cone leaves the grip's top `waist` from the axis and meets the ball
 * where its surface is 45°, so nothing under it is flatter. The string hole crosses its centre.
 */
function ballHead(wasm: any, top: number): any {
  const { radius: R, waist } = HANGER.ball;
  const c = R * Math.SQRT1_2;
  // The cone: from (waist, top) up and out at 45° to the ball's 45° point (c, cz − c).
  const cz = stringHole('ball', top).z;
  const sink = 0.5;
  const profile: Pt[] = [[0, top - sink], [waist - sink, top - sink]];
  const arc = 30;
  for (let i = 0; i <= arc; i++) {
    const a = -Math.PI / 4 + (i / arc) * ((3 * Math.PI) / 4);
    profile.push([i === arc ? 0 : R * Math.cos(a), cz + R * Math.sin(a)]);
  }
  return withScope((keep) => {
    const ball = keep(revolve(wasm, keep(csOf(wasm, profile)), 72));
    return ball.subtract(keep(holeAlongY(wasm, cz, 2 * R + 2)));
  });
}

/**
 * A bar lying along x on the grip, the string through its length. Under it a keel: from the
 * bar's 45° points straight down at 45° to `keel` either side of the axis at the grip's top, so
 * the bar stands on a web as long as itself. Its ends are chamfered 45°.
 */
function barHead(wasm: any, top: number): any {
  const { radius: r, length: L, keel, chamfer } = HANGER.bar;
  // The keel's flank runs from the bar's 45° point (c, h − c) to (keel, 0) at 45°.
  const h = stringHole('bar', top).z - top;
  const sink = 0.3;
  // The section across the bar (y, z above the grip's top), counter-clockwise from the right
  // 45° point over the top to the left one, then down the keel.
  const outer: Pt[] = [];
  const arc = 36;
  for (let i = 0; i <= arc; i++) {
    const a = -Math.PI / 4 + (i / arc) * ((3 * Math.PI) / 2);
    outer.push([r * Math.cos(a), h + r * Math.sin(a)]);
  }
  outer.push([-(keel - sink), -sink], [keel - sink, -sink]);
  const hole = teardrop(HANGER.stringHole, 0, h).reverse();
  return withScope((keep) => {
    const prism = keep(extrude(wasm, keep(csOf(wasm, [outer, hole])), L));
    // (section x, section y, length) → world (y, z, x), as the ring's web.
    const bar = keep(keep(keep(prism.translate([0, 0, -L / 2])).rotate([90, 0, 90])).translate([0, 0, top]));
    // The chamfer: keep what is inside a body of revolution about the bar's axis whose ends are
    // 45° cones through r − chamfer at the bar's ends, and wide enough in between for the keel.
    const K = L / 2 - 0.5;
    const e = r - chamfer;
    const keepShape = keep(revolve(wasm, keep(csOf(wasm, [[0, -L / 2 - 1], [e - 1, -L / 2 - 1], [e + K, -L / 2 + K], [e + K, L / 2 - K], [e - 1, L / 2 + 1], [0, L / 2 + 1]])), 72));
    const along = keep(keep(keepShape.rotate([0, 90, 0])).translate([0, 0, top + h]));
    return bar.intersect(along);
  });
}

/**
 * A rounded square standing on its corner, puffed like a cushion: each face leaves the seam at
 * 45° and curves flat, the curve a quarter sine. A face that leaves its seam at 45° leans at
 * least 45° wherever the seam faces, even straight down, so the cushion prints upright. Its
 * lowest corner stands `sink` into the grip: that is its root.
 */
function cushionHead(wasm: any, top: number): any {
  const { half: a, corner: rho, thickness: T } = HANGER.cushion;
  // The outline: four arcs, their centres on the diagonals, corners right, top, left, bottom.
  const outline: Pt[] = [];
  const toCorner = (a - rho) * Math.SQRT2;
  const per = 12;
  for (let k = 0; k < 4; k++) {
    const t = (k * Math.PI) / 2;
    for (let i = 0; i <= per; i++) {
      const u = t - Math.PI / 4 + (i / per) * (Math.PI / 2);
      outline.push([toCorner * Math.cos(t) + rho * Math.cos(u), toCorner * Math.sin(t) + rho * Math.sin(u)]);
    }
  }
  // The face: w = T/2 · sin(π/2 · d/D), with D so its slope at the seam is 1 (45°).
  const D = (Math.PI / 2) * (T / 2);
  const steps = 8;
  const profile: Pt[] = [];
  for (let k = 0; k <= steps; k++) profile.push([(D * k) / steps, (T / 2) * Math.sin(((Math.PI / 2) * k) / steps)]);
  const cz = stringHole('cushion', top).z;
  return withScope((keep) => {
    const pillow = keep(slab(wasm, outline, profile, cz));
    return pillow.subtract(keep(holeAlongY(wasm, cz, T + 2)));
  });
}

/**
 * A disc of `lobes` round lobes standing in the XZ plane, bevelled 45° on both faces to a sharp
 * edge (the Star's gem cut with no knife band, so nothing faces down flatter than 45°). A notch
 * between two lobes is at the bottom; those two lobes stand `sink` into the grip, which buries
 * the notch too, so the root is one piece across both.
 */
function scallopedHead(wasm: any, top: number): any {
  const { radius: Rc, lobe: p, lobes: n, thickness: T } = HANGER.scalloped;
  const half = Math.PI / n;
  // Where two neighbouring lobes cross, from the centre.
  const rc = Rc * Math.cos(half) + Math.sqrt(p * p - (Rc * Math.sin(half)) ** 2);
  const outline: Pt[] = [];
  const per = 16;
  for (let k = 0; k < n; k++) {
    const t = -Math.PI / 2 + half + k * 2 * half;
    const px = Rc * Math.cos(t);
    const py = Rc * Math.sin(t);
    // From the notch before the lobe round its outside to the notch after.
    let a0 = Math.atan2(rc * Math.sin(t - half) - py, rc * Math.cos(t - half) - px);
    let a1 = Math.atan2(rc * Math.sin(t + half) - py, rc * Math.cos(t + half) - px);
    while (a1 <= a0) a1 += 2 * Math.PI;
    for (let i = 0; i < per; i++) {
      const a = a0 + ((a1 - a0) * i) / per;
      outline.push([px + p * Math.cos(a), py + p * Math.sin(a)]);
    }
  }
  const cz = stringHole('scalloped', top).z;
  return withScope((keep) => {
    const disc = keep(slab(wasm, outline, [[0, 0], [T / 2, T / 2]], cz));
    return disc.subtract(keep(holeAlongY(wasm, cz, T + 2)));
  });
}

/**
 * A flat head standing in the XZ plane, centred at (0, 0, cz): `outline` (counter-clockwise in
 * (u, v), v up) carried through `profile`, pairs [d, w] from the seam ([0, 0]) to the face
 * ([D, thickness / 2]): at ±w the outline moved d inward. Each band between two of those rings is
 * flat (the moved edges are parallel), and leans from the seam's direction by the profile's
 * slope there, so a slope of 1 or less keeps every band at 45° or steeper.
 */
function slab(wasm: any, outline: Pt[], profile: Pt[], cz: number): any {
  const n = outline.length;
  const rings: [Pt[], number][] = [];
  for (let k = profile.length - 1; k >= 1; k--) rings.push([offsetMitre(outline, profile[k]![0]), -profile[k]![1]]);
  rings.push([outline, 0]);
  for (let k = 1; k < profile.length; k++) rings.push([offsetMitre(outline, profile[k]![0]), profile[k]![1]]);
  const vert: number[] = [];
  // (u, v, w) laid as world (u, −w, v + cz): a turn about x, as the star.
  const put = (u: number, v: number, w: number) => vert.push(u, -w, v + cz);
  for (const [ring, w] of rings) for (const [u, v] of ring) put(u, v, w);
  const back = vert.length / 3;
  put(0, 0, rings[0]![1]);
  const front = back + 1;
  put(0, 0, rings[rings.length - 1]![1]);
  const last = (rings.length - 1) * n;
  const tri: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri.push(front, last + i, last + j);
    tri.push(back, j, i);
    for (let k = 0; k < rings.length - 1; k++) {
      const a = k * n;
      const b = (k + 1) * n;
      tri.push(a + i, a + j, b + j, a + i, b + j, b + i);
    }
  }
  return solidFromMesh(wasm, { numProp: 3, vertProperties: Float32Array.from(vert), triVerts: Uint32Array.from(tri) });
}

/** A polygon's edges moved `d` inward, each corner where its two moved edges meet. */
function offsetMitre(ring: [number, number][], d: number): [number, number][] {
  const n = ring.length;
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const p = ring[(i + n - 1) % n]!;
    const q = ring[i]!;
    const r = ring[(i + 1) % n]!;
    // Inward normals of the two edges of a counter-clockwise ring: to their left.
    const n1 = leftNormal(p, q);
    const n2 = leftNormal(q, r);
    const a1: [number, number] = [p[0] + n1[0] * d, p[1] + n1[1] * d];
    const a2: [number, number] = [q[0] + n2[0] * d, q[1] + n2[1] * d];
    out.push(intersect(a1, [q[0] - p[0], q[1] - p[1]], a2, [r[0] - q[0], r[1] - q[1]]));
  }
  return out;
}

function leftNormal(a: [number, number], b: [number, number]): [number, number] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  return [-dy / l, dx / l];
}

function intersect(p: [number, number], d1: [number, number], q: [number, number], d2: [number, number]): [number, number] {
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  const t = ((q[0] - p[0]) * d2[1] - (q[1] - p[1]) * d2[0]) / den;
  return [p[0] + d1[0] * t, p[1] + d1[1] * t];
}
