// A box in two equal halves that opens like a real ring box. It prints in one piece, open and flat,
// both outsides on the plate: so nothing needs support, the lid takes words in a second colour, and
// what is raised inside the lid stands upright behind the ring once it is open.
import type { Body, Pose, Poses, Values } from '../gift';
import type { Kit } from '../kit/kit';
import type { Pt, Section } from '../kit/section';
import type { Solid } from '../kit/solid';
import { onHeart, weight } from './hearts';
import { AXIAL, PLAY } from './hinge';
import { bend, loft, type Step } from './loft';

/** How far the outside of each half stays behind the axis: the halves nearly touch there. */
const BACK = 1.2;
/** The axis above the two rims, so the closed halves meet with a hair of air. */
const OVER = 0.1;
/** The pin of a lid that stands is a little taller than wide, and so is the hole round it. Flat and closed
 *  it turns freely; with the lid up the two stand across each other, 0.06 apart, which steadies the lid. */
const SNUG = 0.12;
/** Words lie this deep in the lid, mm: three layers, flush with its outside. */
const INLAY = 0.6;
/** The least wall left where a knuckle or a thumb nail goes into it. */
const LEFT = 1.2;
/** The lip on the base that finds its place in the lid: how thick, and the air beside it. */
const LIP = 1.2;
const LIP_AIR = 0.2;
/** The leaf that keeps a small box shut: how wide, and its thickness as a share of its length, for
 *  about 15 N at the thumb. Its nose stands NOSE out and bites BITE of that. */
const LEAF = 8;
const SPRING = 0.15;
const NOSE = 0.7;
const BITE = 0.4;
/** Air between the edge of the flat face and what is written on it. */
const MARGIN = 1.6;

export interface ClamOptions {
  /** The closed box seen from above. The hinge is at its top: a heart has a group of knuckles there on
   *  each lobe. */
  shape: Section;
  /** Height of each half, its wall and its floor. */
  half: number;
  wall: number;
  floor: number;
  /** How high the soft outside edge reaches. */
  edge: number;
  /** The groups of knuckles: `at` either side of the middle, `width` each. `stands`: the lid stays up. */
  hinge: { at: number; width: number; r: number; pin: number; stands?: boolean };
  /** The lip: how high, and how far in front of the hinge it begins. */
  lip: { high: number; from: number };
  /** A soft catch on both flanks: how far it stands out of the lip, and how long. Without one the box
   *  is kept shut by a leaf at the point: low walls do not give way, and in a pocket it must hold. */
  beads?: { out: number; long: number };
}

/** The box seen from above, before anything is built: what a gift fits its words in. */
export interface Plan {
  /** The outside and the inside of the base, in place: the hinge along y = 0, the box below it. */
  outline: Section;
  room: Section;
  /** Where the lid takes words: on its outside as one sees it on the shut box, and on its inside as
   *  it prints, which is upright once it is open. */
  face: Section;
  inside: Section;
  /** How far the edge of the floor is rounded off: [in, up]. */
  foot: [number, number];
  /** How far from the hinge the leaf stands, where there is one. */
  leaf: number;
}
export interface Clam {
  /** The half that stands on the table and the one that turns, as printed. */
  base: Solid;
  lid: Solid;
  /** The lid turned up from where it prints: 180 is shut. */
  turned(deg: number): Pose;
}

/** The soft outside edge, `E` high, from the flat face up: how far in from the outline at each height.
 *  Its first millimetre leans out as far as prints, for the plate is right under it; that is what
 *  makes the face run over into the side without a hard line. */
function softly(E: number): Step[] {
  const rest = (1.2 * (E - 1)) / 2.1;
  const out = (z: number) => (z < 1 ? 1.75 * z - 0.275 * z * z : 1.475 + rest * (1 - (1 - (z - 1) / (E - 1)) ** 2.1));
  const heights = [0, 0.2, 0.4, 0.6, 0.8, ...Array.from({ length: 10 }, (_, i) => 1 + ((E - 1) * i) / 9)];
  return heights.map((z) => [out(E) - out(z), z]);
}

/** What a knuckle needs in the other half. The arm under it goes down at 45 degrees and is a little
 *  further from the axis than its barrel. */
const clearing = (r: number) => Math.max(r, Math.hypot(BACK, r * Math.SQRT2 - BACK)) + PLAY + 0.05;

export function clamPlan(k: Kit, o: ClamOptions): Plan {
  const b = o.shape.box();
  const outline = o.shape.move(0, -b.y1 - BACK);
  const far = b.h * 2;
  const room = outline.grow(-o.wall).and(k.rect(b.w * 2, far, 0, 0, -clearing(o.hinge.r) - LEFT - far / 2)).roundOut(2.5);
  const foot: [number, number] = [o.edge * 0.45, o.edge * 0.7];
  // As near the point as the leaf and some air beside it fit between the walls.
  const { y0 } = room.box();
  let leaf = o.beads ? 0 : -y0 - 2;
  while (leaf && room.and(k.rect(b.w, 0.1, 0, 0, -leaf)).box().w < LEAF + 2.4) leaf -= 0.1;
  const flat = room.grow(-foot[0] - 0.4);
  return { outline, room, face: outline.grow(-softly(o.edge)[0]![0] - MARGIN), inside: (leaf ? flat.and(k.rect(b.w, leaf, 0, 0, 0.5 - leaf / 2)) : flat).flipY(), foot, leaf };
}

export function clam(k: Kit, o: ClamOptions, { outline, room, foot, leaf }: Plan = clamPlan(k, o)): Clam {
  const { half: T, wall, floor, edge: E } = o;
  const { r, pin } = o.hinge;
  const axis = T + OVER;
  const { w, h } = outline.box();
  const front = -BACK - h;

  const shell = (out: Section, inn: Section) => loft(k, [
    { of: out, steps: [...softly(E), ...bend([0, T - 0.6], [0.6, T], 'end', 0, 4)] },
    { of: inn, soft: 2, steps: [[-0.3, T], [0, T - 0.3], ...bend([foot[0], floor], [0, floor + foot[1]], 'start', 20, 8).reverse()] },
  ]);
  let base = shell(outline, room);
  let lid = shell(outline.flipY(), room.flipY());

  // The hinge: in each group the base has the outer knuckles and the pin, the lid the one between.
  /** Drawn from the side (y across, z up), made from x0 to x1. */
  const along = (s: Section, x0: number, x1: number) => k.prism(s, 0, x1 - x0).turn(90, 0, 90).move(x0);
  const q = r * Math.SQRT1_2;
  const low = r * Math.SQRT2;
  const reach = BACK + wall + 1;
  /** `slope`: the ends at which the arm runs out into the round lobe at 45 degrees, left and right. */
  const arm = (side: 1 | -1, x0: number, x1: number, slope: [number, number]): Solid => {
    const web = k.shape([[-side * q, axis - q], [0, axis - low], [side * reach, axis - low - reach], [side * reach, T - 0.8], [side * q, T - 0.8], [side * q, axis]] as Pt[]);
    const barrel = [[r, 0.5], [r - 0.5, 0]].map(([R, d]) => k.rod(R!, [x0 + d!, 0, axis], [x1 - d!, 0, axis], 48).m);
    const ends = k.shape([[x0, T], [x0, axis - low], [x0 + slope[0] * reach, axis - low - reach], [x1 - slope[1] * reach, axis - low - reach], [x1, axis - low], [x1, T]]);
    const bracket = along(web, x0, x1).and(k.prism(ends, -40, 80).turn(90, 0, 0));
    return bracket.sub(k.prism(side < 0 ? room : room.flipY(), -1, T * 2)).add(k.solid(k.wasm.Manifold.hull(barrel)));
  };
  const snug = o.hinge.stands ? SNUG : 0;
  const oval = (more: number) => k.circle(1, 0, 0, 40).scale(pin + more - snug, pin + more + snug).move(0, axis);
  const outer = (o.hinge.width - 2 * AXIAL) * 0.29;
  for (const side of [-1, 1]) {
    const x0 = side * o.hinge.at - o.hinge.width / 2;
    const x1 = x0 + o.hinge.width;
    const [m0, m1] = [x0 + outer + AXIAL, x1 - outer - AXIAL];
    const cut = (from: number, to: number) => k.rod(clearing(r), [from - AXIAL, 0, axis], [to + AXIAL, 0, axis], 64);
    base = base.sub(cut(m0, m1)).add(arm(-1, x0, x0 + outer, [1, 0]), arm(-1, x1 - outer, x1, [0, 1]), along(oval(0), x0 + 1, x1 - 1));
    // The pin sags a little where it is printed over nothing, so the hole goes a little deeper.
    lid = lid.sub(cut(x0, x0 + outer), cut(x1 - outer, x1)).add(arm(1, m0, m1, [0.5, 0.5])).sub(along(k.hull(oval(PLAY), oval(PLAY).move(0, -0.1)), m0 - 1, m1 + 1));
  }

  // The lip rises along the front only: nearer the hinge it would meet the lid as it turns.
  const H = o.lip.high;
  const ramp = (from: number, top: number) => along(k.shape([[-from, T - 2], [-from, top - H], [-from - 2.4 * H, top], [front - 9, top], [front - 9, T - 2]]), -w, w);
  const outside = room.grow(LIP);
  const lip = k.plate(outside.sub(room), T - 1, H + 1, { top: { r: 0.4 } }).and(ramp(o.lip.from, T + H));
  /** A ridge along the lip in whole layers, from `from` to `to` outside it, its sides at 45 degrees. */
  const ridge = (from: number, to: number, layers: number, zone: Section) => k.join(...Array.from({ length: layers }, (_, i) => {
    const out = from + ((to - from) * (1 - Math.abs((2 * i + 1) / layers - 1))) / (1 - 1 / layers);
    return k.prism(outside.grow(out).and(zone), T + H / 2 + (i - layers / 2) * 0.2, 0.2);
  }));
  base = base.add(lip);
  // Its place in the lid is cut where the lid is when it is shut; laid flat with it afterwards.
  const flat = (x: Solid) => x.move(0, 0, -axis).turn(180, 0, 0).move(0, 0, axis);
  let place = k.prism(outside.grow(LIP_AIR), T - 0.5, H + 0.9).and(ramp(o.lip.from - 1, T + H + 0.4));
  if (o.beads) {
    const flanks = k.rect(w * 2, o.beads.long, 0, 0, -BACK - h * 0.6);
    base = base.add(ridge(0, o.beads.out, 6, flanks.sub(room)));
    place = place.add(ridge(LIP_AIR, o.beads.out + 0.2, 8, flanks.grow(0.6)));
  }
  lid = lid.sub(flat(place));
  // And a slot under the lid's edge for a thumb nail: one depth all along, running out at its ends. It is in
  // the base, whose wall is whole there: the lid's is hollow for the lip.
  const nail = k.prism(k.circle(1, 0, 0, 72).scale(w * 0.13, 1.8), 0, 30).turn(90, 0, 0).move(0, front + 15, T);
  base = base.sub(nail.and(k.prism(outline.grow(1).sub(outline.grow(LEFT - wall)), 0, T)));

  if (leaf) {
    // It stands on the floor, free all round, and its nose goes over the edge of a block in the lid.
    const nose = T + 2.2;
    const thick = (nose - floor) * SPRING;
    const y = -leaf;
    const blade = k.shape([[y + thick + 0.8, floor - 0.5], [y + thick + 0.8, floor], [y + thick, floor + 0.8], [y + thick, nose + 1.8], [y + 0.5, nose + 1.8], [y - NOSE, nose + 0.2], [y - NOSE, nose - 0.2], [y, nose - 0.2 - NOSE], [y, floor - 0.5]] as Pt[]);
    const seen = k.rect(LEAF, 40, 2, 0, nose + 1.8 - 20);
    base = base.add(along(blade, -LEAF / 2, LEAF / 2).and(k.prism(seen, -y - 10, 20).turn(90, 0, 0)));
    const air = NOSE - BITE;
    const edge = T + 2 * OVER;
    const back = y - air;
    const block = k.shape([[back, T * 2], [back, nose + 1.3], [back - NOSE - 0.1, nose + 0.4], [back - NOSE - 0.1, nose + 0.05], [back, nose - 0.05 - NOSE], [back, edge + 0.5], [back - 0.5, edge], [front, edge], [front, T * 2]] as Pt[]);
    // One with the walls below, clear of the lip above.
    const free = T - H - 0.6;
    const within = k.prism(room.grow(0.2).flipY(), floor - 0.5, free - floor + 0.5).add(k.prism(room.grow(-LIP_AIR - 0.05).flipY(), free, H + 1));
    lid = lid.add(flat(along(block, -w, w)).and(within));
  }

  return { base, lid, turned: (deg) => ({ turn: [deg, 0, 0], about: [0, 0, axis] }) };
}

/** What the shut box measures, hinge and all, as the status line says it. */
export function shutSize({ base, lid, turned }: Clam): string {
  const [a, b] = [base.box(), lid.box()];
  const deep = Math.max(a.max[1], -b.min[1]) - Math.min(a.min[1], -b.max[1]);
  return `${[a.max[0] - a.min[0], deep, 2 * turned(180).about![2]].map(Math.round).join(' × ')} mm closed`;
}

/** The name on the lid with the symbol picked under it, or the symbol alone and larger. A symbol
 *  that takes too much room is made smaller. Null when the name does not fit. */
export function lidArt(k: Kit, v: Values, name: unknown, face: Section, W: number): Section | null {
  const [, mid] = weight(face);
  const symbol = k.mark(v, W * (k.has(name) ? 0.14 : 0.38));
  if (!k.has(name)) {
    const y = symbol ? mid - weight(symbol)[1] : 0;
    const spot = symbol && k.fitIn(symbol, face, y, y - W * 0.04, 1, 0.1);
    return spot ? symbol.scale(spot.k).move(0, spot.y) : k.none();
  }
  const write = (room: Section) => onHeart(k, String(name), String(v.font), room, mid, W, k.how(v))?.shape ?? null;
  if (!symbol) return write(face);
  const gap = W * 0.05;
  for (const share of [1, 0.85, 0.7, 0.55, 0.4]) {
    const small = symbol.scale(share);
    const h = small.box().h;
    // As low as it must be and as high as it may.
    let low = face.box().y0 + h / 2;
    while (low < mid && !face.holds(small.move(0, low), 0.05)) low += 0.5;
    const words = low < mid && write(face.and(k.rect(W * 3, W * 3, 0, 0, low + h / 2 + gap + W * 1.5)));
    if (words) return words.add(small.move(0, Math.max(low, words.box().y0 - gap - h / 2)));
  }
  return null;
}

/** What is said inside the lid, upright behind the ring once it is open. Null when it does not fit. */
export function lidWords(k: Kit, v: Values, text: unknown, inside: Section, most: number): Section | null {
  if (!k.has(text)) return k.none();
  const [, mid] = weight(inside);
  const h = inside.box().h;
  return k.words(String(text), String(v.font), inside, { lines: 3, y0: mid + h * 0.14, y1: mid - h * 0.16, max: most, size: k.how(v).size })?.shape ?? null;
}

/** The two halves with what is written on the lid, `art`, and raised inside it, `said`. In one colour
 *  the lid is carved instead, or nothing would show. */
export function clamBodies(k: Kit, c: Clam, floor: number, { art, said }: { art: Section; said: Section }, [box, words]: [string, string], show: Poses): Body[] {
  const ink = k.plate(art.flipY(), 0, INLAY);
  return [
    { slot: box, name: 'Box', solid: c.base },
    { slot: box, name: 'Lid', solid: c.lid.sub(ink), show },
    ...(k.oneColour ? [] : [{ slot: words, name: 'Name', solid: ink, show }]),
    { slot: words, name: 'Inside', solid: k.plate(said, floor, k.raise, { top: 0.25 }), show },
  ];
}
