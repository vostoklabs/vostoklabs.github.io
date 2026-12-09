// The name ring (Laser Studio's "Framed name ornament"): a disc in a rim frame, one name welded
// across the middle (grown until it bites the frame's inner edge), and the family's names spaced
// evenly round the rim, the top half reading outward and the bottom half inward so every one
// reads the right way up.
//
// Laid out as Laser Studio lays it out (diameter, rim, slot fill, the centre name's weld, the
// rim's caption tracking). Printed: the disc is the base (Laser Studio's dark backer), the frame
// and the name stand on it (its light sheet), and the rim names are cut out of the frame so the
// base's colour shows through them, where Laser Studio engraves them. Two things move for the
// nozzle: the rim names are set in a bolder caption face, at least its printable size, and the
// rim is widened to hold them when it has to.
import { circleRing, type Shapes } from '@vostok/shapes';
import type { Face } from '../words';
import { arcShapes, capRatio, emFor, glyphRun, lineShapes, thickenOf } from './glyphs';
import type { PortedLayout } from './types';

/** The most names the rim takes: about six is what a 90 mm frame reads clearly. */
export const NAME_RING_MAX = 6;
/** The share of each name's slot its lettering may fill; the rest is air before the next. */
const SLOT_FILL = 0.86;
/** How far the welded centre name runs into the frame's inner edge, mm. */
const WELD_BITE = 0.8;
/** Small capitals round a rim want opening up: caption tracking. */
const RIM_TRACKING = 0.08;

/** The rim's width at a diameter: 7 % of it, 5–14 mm (Laser Studio's frames). */
export const rimWidthFor = (diameter: number): number => Math.min(14, Math.max(5, 0.07 * diameter));

/** What the rim keeps clear either side of its lettering, mm. */
const rimAir = (rim: number): number => Math.max(0.6, 0.12 * rim);

/** The rim that holds capitals `cap` tall between its edges with that air: the inverse of the
 *  allowance, with 5 % for the letters' overshoot and the curve. */
function rimFor(cap: number): number {
  const ink = 1.05 * cap;
  // Under 5 mm of rim the air is 0.6 mm a side; over it, 12 % of the rim a side.
  return ink + 1.2 <= 5 ? ink + 1.2 : ink / (1 - 2 * 0.12);
}

export interface NameRingInput {
  diameter: number;
  centre: string;
  names: string[];
  centreFace: Face;
  centreMinCap: number;
  rimFace: Face;
  rimMinCap: number;
  colours: { frame: string; name: string };
}

export interface NameRingOut {
  layout: PortedLayout;
  /** The rim names' capitals and the centre name's, mm (0 when there are none). */
  rimCap: number;
  centreCap: number;
  /** Problems: the rim names or the centre name too small to print, and left off. */
  refused: ('rim' | 'centre')[];
  dropped: number;
}

/** How far the ink reaches from the centre, mm. */
function radialBand(shapes: Shapes): { lo: number; hi: number } {
  let lo = Infinity;
  let hi = 0;
  for (const island of shapes)
    for (const ring of island)
      for (const [x, y] of ring) {
        const d = Math.hypot(x, y);
        if (d < lo) lo = d;
        if (d > hi) hi = d;
      }
  return Number.isFinite(lo) ? { lo, hi } : { lo: 0, hi: 0 };
}

/**
 * Every name on its own arc, evenly round the ring from 12 o'clock clockwise, one size for all:
 * the longest fits SLOT_FILL of its slot and the tallest ink fits between the rim's edges, and
 * each name's baseline moves by however far its own ink missed the midline. The size starts at
 * Laser Studio's, raised to the face's printable size.
 */
function ringOfNames(face: Face, minCap: number, names: string[], midline: number, rim: number): { shapes: Shapes; cap: number; tallest: number } {
  const n = names.length;
  if (!n) return { shapes: [], cap: 0, tallest: 0 };
  const slot = (2 * Math.PI) / n;
  const cap0 = Math.max(minCap, Math.min(5.5, Math.max(3, 0.52 * rim)));
  const size0 = emFor(face, cap0);
  const maxSpan = n === 1 ? (300 * Math.PI) / 180 : SLOT_FILL * slot;
  let span = 0;
  for (const name of names) span = Math.max(span, glyphRun(face, name, size0, RIM_TRACKING).reduce((a, g) => a + g.advance, 0) / Math.max(midline, 1e-3));
  const size1 = span > maxSpan ? (size0 * maxSpan) / span : size0;
  const centreOf = (i: number) => 90 - (i * 360) / n;
  const dirOf = (deg: number): 'outside' | 'inside' => (Math.sin((deg * Math.PI) / 180) > -0.3 ? 'outside' : 'inside');
  const allowed = Math.max(1, rim - 2 * rimAir(rim));
  const bands = names.map((name, i) => radialBand(arcShapes(face, name, size1, RIM_TRACKING, midline, centreOf(i), dirOf(centreOf(i)))));
  const tallest = Math.max(...bands.map((b) => b.hi - b.lo), 1e-6);
  const k = tallest > allowed ? allowed / tallest : 1;
  const shapes = names.flatMap((name, i) => {
    const b = bands[i]!;
    const offset = ((b.lo + b.hi) / 2 - midline) * k;
    return arcShapes(face, name, size1 * k, RIM_TRACKING, midline - offset, centreOf(i), dirOf(centreOf(i)));
  });
  // `tallest` as a share of the capitals the slots allow: how far this lettering's ink stands past
  // its capitals on the curve.
  return { shapes, cap: (cap0 * size1 * k) / size0, tallest: tallest / ((cap0 * size1) / size0) };
}

/** The centre name grown until its farthest ink reaches `reach` from the centre (three passes
 *  land inside half a per cent), with its hairline bold. */
function weldedName(face: Face, text: string, reach: number): { shapes: Shapes; grow: number; size: number } | null {
  if (!text.trim()) return null;
  let size = Math.max(3, reach);
  let shapes: Shapes = [];
  let grow = 0;
  for (let pass = 0; pass < 3; pass++) {
    shapes = lineShapes(face, text, size, 0);
    if (!shapes.length) return null;
    grow = thickenOf(shapes, size);
    const k = reach / Math.max(1e-6, radialBand(shapes).hi + grow);
    if (Math.abs(k - 1) < 0.005) break;
    size = Math.max(2, size * k);
  }
  shapes = lineShapes(face, text, size, 0);
  return { shapes, grow: thickenOf(shapes, size), size };
}

export function layoutNameRing(input: NameRingInput): NameRingOut {
  const d = input.diameter;
  const r = d / 2;
  const names = input.names.slice(0, NAME_RING_MAX).map((n) => n.toLocaleUpperCase());
  const dropped = Math.max(0, input.names.length - NAME_RING_MAX);
  const refused: NameRingOut['refused'] = [];
  // Laser Studio's rim, widened to hold the caption face's printable capitals when it must.
  const widest = 0.45 * r;
  let rim = Math.min(widest, Math.max(rimWidthFor(d), names.length ? rimFor(input.rimMinCap) : 0));
  let ring = ringOfNames(input.rimFace, input.rimMinCap, names, r - rim / 2, rim);
  // `rimFor` allows the capitals 5 % for overshoot. Round letters and figures on the curve (a 2
  // or a 3 reading inward at the foot) stand further out than that, so names that fit their slots
  // came out a hair under their printable size and the whole rim was refused. The rim is widened
  // to hold the ink these names really have, a few passes at most (a wider rim moves the midline
  // in, so the slots shrink a little); names too long for their slots are refused as before.
  for (let pass = 0; pass < 3 && ring.shapes.length && ring.cap < input.rimMinCap - 1e-6; pass++) {
    const need = Math.min(widest, rimFor((input.rimMinCap * ring.tallest) / 1.05) + 0.01);
    if (need <= rim + 1e-6) break;
    rim = need;
    ring = ringOfNames(input.rimFace, input.rimMinCap, names, r - rim / 2, rim);
  }
  if (ring.shapes.length && ring.cap < input.rimMinCap - 1e-6) {
    refused.push('rim');
    ring = { shapes: [], cap: 0, tallest: 0 };
  }
  const windowR = Math.max(4, r - rim);
  let centre = weldedName(input.centreFace, input.centre.normalize('NFC').trim(), windowR + WELD_BITE);
  const centreCap = centre ? centre.size * capRatio(input.centreFace) : 0;
  if (centre && centreCap < input.centreMinCap - 1e-6) {
    refused.push('centre');
    centre = null;
  }
  const disc: Shapes = [[circleRing(0, 0, r, 160)]];
  const frame: Shapes = [[circleRing(0, 0, r, 160), [...circleRing(0, 0, r - rim, 160)].reverse()]];
  return {
    layout: {
      design: 'name-ring',
      base: [{ shapes: disc }],
      fillBase: true,
      holes: [],
      bridge: 0,
      raised: [
        { role: 'details', name: 'Frame', colour: input.colours.frame, material: [{ shapes: frame }], cut: [{ shapes: ring.shapes }] },
        ...(centre ? [{ role: 'words' as const, name: 'Name', colour: input.colours.name, material: [{ shapes: centre.shapes, grow: centre.grow }] }] : []),
      ],
      hole: null,
      cap: centre ? centreCap : null,
    },
    rimCap: ring.cap,
    centreCap: centre ? centreCap : 0,
    refused,
    dropped,
  };
}
