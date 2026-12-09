// Christmas outlines for flat printed ornaments: presents and decorations (gift, bell, candy cane,
// stocking, mitten, candle, gift tag, teardrop bauble, wreath), figures (snowman, gingerbread,
// penguin, angel), a star and a snow crystal, a house, and three skylines on a name bar (forest,
// mountains, village).
//
// Each is drawn here from circles, curves and strokes, the way the Blank shapes are, so it resizes
// cleanly. A shape is an OUTLINE (one piece, the ornament itself) and DETAILS (the ribbon, the
// clapper, the stripes, the eyes and buttons, the cuff): islands inside the outline for a second
// colour, raised, flush or engraved by the caller. `buildChristmasShape` unions the outline, keeps
// every detail a rim inside it, and drops anything thinner than two nozzle lines, so whatever size
// it is asked for prints. Every stroke and gap is drawn at least 0.03 of the height, so at 30 mm
// it is still two nozzle lines.
//
// Units are millimetres, Y up, centred on the origin; `size` is the overall height.
import type { Pt, Ring, Shapes, Box } from '@vostok/shapes';
import { circleRing, roundedRectRing, rectRing, mapShapes, bboxOf } from '@vostok/shapes';
import { bowLoops, bowKnotRing, eggRing, ribbonRing, roundPolygonRing, strokeRing, treeRing } from './blanks';
import { withScope } from '@vostok/manifold';
import { toCS, fromCS } from './csg2d';

export type ChristmasShapeId =
  | 'gift'
  | 'bell'
  | 'candy-cane'
  | 'snowman'
  | 'stocking'
  | 'gift-tag'
  | 'teardrop'
  | 'north-star'
  | 'snow-crystal'
  | 'wreath'
  | 'forest'
  | 'mountains'
  | 'village'
  | 'house'
  | 'mitten'
  | 'candle'
  | 'gingerbread'
  | 'penguin'
  | 'angel';

export interface ChristmasShape {
  /** The ornament: one piece. */
  outline: Shapes;
  /** Second-colour marks, all inside the outline. */
  details: Shapes;
  /** Where a name fits, if the shape has room for one: centred box, mm. */
  textBox: Box | null;
}

/** The narrowest anything is drawn: two 0.4 mm lines. */
export const MIN_FEATURE = 0.8;

interface Draft {
  /** Overlapping outer rings; the builder unions them. */
  outline: Ring[];
  details: Ring[];
  textBox: Box | null;
  /** Openings through the outline (a wreath's middle), taken out after the union. */
  holes?: Ring[];
  /** Taken out of the details (a penguin's eyes), so the base shows through. */
  cut?: Ring[];
  /** The outline's inside corners rounded to this radius, mm: where an arm meets a body. */
  round?: number;
}

const box = (cx: number, cy: number, w: number, h: number): Box => ({ minX: cx - w / 2, maxX: cx + w / 2, minY: cy - h / 2, maxY: cy + h / 2 });
const at = (r: Ring, dx: number, dy: number): Ring => r.map(([x, y]) => [x + dx, y + dy] as Pt);
const rect = (cx: number, cy: number, w: number, h: number, r = 0): Ring => at(roundedRectRing(w, h, r), cx, cy);
const dot = (cx: number, cy: number, d: number): Ring => circleRing(cx, cy, Math.max(1.2, d) / 2, 24);

/** A cubic Bézier, `n` steps, without its first point (so runs chain). */
function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n = 16): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

/** A round-ended bar from `a` to `b`, `w` wide. */
function capsule(a: Pt, b: Pt, w: number, n = 16): Ring {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const r = w / 2;
  const out: Ring = [];
  for (let i = 0; i <= n; i++) {
    const u = t - Math.PI / 2 + (Math.PI * i) / n;
    out.push([b[0] + r * Math.cos(u), b[1] + r * Math.sin(u)]);
  }
  for (let i = 0; i <= n; i++) {
    const u = t + Math.PI / 2 + (Math.PI * i) / n;
    out.push([a[0] + r * Math.cos(u), a[1] + r * Math.sin(u)]);
  }
  return out;
}

/** An ellipse `w` × `h` about (cx, cy), turned `turn` degrees. */
function ellipse(cx: number, cy: number, w: number, h: number, turn = 0, n = 64): Ring {
  const t = (turn * Math.PI) / 180;
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    const x = (w / 2) * Math.cos(a);
    const y = (h / 2) * Math.sin(a);
    out.push([cx + x * Math.cos(t) - y * Math.sin(t), cy + x * Math.sin(t) + y * Math.cos(t)]);
  }
  return out;
}

/** A point `r` × H from the origin at `deg` degrees. */
const polar = (H: number) => (r: number, deg: number): Pt => [r * H * Math.cos((deg * Math.PI) / 180), r * H * Math.sin((deg * Math.PI) / 180)];

/** A polygon with every corner rounded to `r`. */
const poly = (pts: Pt[], r: number): Ring => roundPolygonRing(pts, r, 8);

/** The same ring mirrored left to right. */
const flipX = (r: Ring): Ring => r.map(([x, y]) => [-x, y] as Pt).reverse();

/** Points on a circle from `a0` to `a1` degrees, both ends included. */
function arc(cx: number, cy: number, r: number, a0: number, a1: number, n = 24): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** A smooth stroke with round ends. */
const curve = (path: Pt[], w: number): Ring[] => [strokeRing(path, w), circleRing(path[0]![0], path[0]![1], w / 2, 20), circleRing(path[path.length - 1]![0], path[path.length - 1]![1], w / 2, 20)];

/** A zigzag from `a` to `b`, `teeth` peaks `amp` either side of the line. */
function zigzag(a: Pt, b: Pt, amp: number, teeth: number): Pt[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const n: Pt = [-dy / len, dx / len];
  const out: Pt[] = [];
  for (let i = 0; i <= 2 * teeth; i++) {
    const k = i === 0 || i === 2 * teeth ? 0 : i % 2 ? amp : -amp;
    out.push([a[0] + (dx * i) / (2 * teeth) + n[0] * k, a[1] + (dy * i) / (2 * teeth) + n[1] * k]);
  }
  return out;
}

/** A convex polygon (counter-clockwise) moved `d` in on every side. */
function insetConvex(pts: Pt[], d: number): Pt[] {
  const n = pts.length;
  const lines = pts.map((p, i) => {
    const q = pts[(i + 1) % n]!;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const nx = -(q[1] - p[1]) / len;
    const ny = (q[0] - p[0]) / len;
    return { p: [p[0] + nx * d, p[1] + ny * d] as Pt, v: [q[0] - p[0], q[1] - p[1]] as Pt };
  });
  return lines.map((l, i) => {
    const m = lines[(i - 1 + n) % n]!;
    // Where the previous side's line meets this one's.
    const den = m.v[0] * l.v[1] - m.v[1] * l.v[0];
    const t = ((l.p[0] - m.p[0]) * l.v[1] - (l.p[1] - m.p[1]) * l.v[0]) / (den || 1e-9);
    return [m.p[0] + m.v[0] * t, m.p[1] + m.v[1] * t] as Pt;
  });
}

/** A drop standing on its round end: a circle of radius `r` about (cx, cy) drawn up to a point
 *  at `tipY`, its sides tangent to the circle. */
function drop(cx: number, cy: number, r: number, tipY: number, n = 40): Ring {
  const beta = Math.acos(Math.min(1, r / Math.max(r, tipY - cy)));
  const out: Ring = [[cx, tipY]];
  const a0 = Math.PI / 2 + beta;
  const a1 = Math.PI / 2 - beta + 2 * Math.PI;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

/** A wrapped present: a box, a ribbon both ways, a bow on the lid. */
function gift(H: number): Draft {
  const w = 0.8 * H;
  const bh = 0.7 * H;
  const cy = -H / 2 + bh / 2;
  const top = cy + bh / 2;
  const bowW = 0.72 * H;
  const bowH = 0.3 * H;
  // The knot sits on the lid, so the bow is part of the same piece.
  const bowY = top + bowH * 0.18;
  const p = { width: bowW, height: bowH, holeDia: 0, holeSide: 'none' as const, holeMargin: 0, corner: 0, pair: false };
  // The loops lifted 20° each way, so it reads as a bow on a parcel rather than a bow tie.
  const tilt = (r: Ring, deg: number): Ring => {
    const t = (deg * Math.PI) / 180;
    return r.map(([x, y]) => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)] as Pt);
  };
  const [l, rr] = bowLoops(p);
  const loops = [tilt(l!, -20), tilt(rr!, 20)].map((r) => at(r, 0, bowY));
  const knot = at(bowKnotRing(bowW, bowH * 0.62), 0, bowY);
  const band = Math.max(MIN_FEATURE * 3, 0.12 * H);
  return {
    outline: [rect(0, cy, w, bh, 0.06 * H), ...loops, knot],
    details: [rect(0, cy, band, bh * 2), rect(0, cy, w * 2, band), ...loops, knot],
    textBox: box(0, cy - bh * 0.22, w * 0.8, bh * 0.36),
  };
}

/** A bell: a domed crown, a waist, a flared lip, the clapper under it and a knob to hang from. */
function bell(H: number): Draft {
  // The right half of the profile, top to lip, then mirrored.
  const s = (x: number, y: number): Pt => [x * H, y * H];
  const right: Pt[] = [
    s(0, 0.4),
    ...cubic(s(0, 0.4), s(0.13, 0.4), s(0.22, 0.34), s(0.22, 0.18)),
    ...cubic(s(0.22, 0.18), s(0.22, 0.0), s(0.27, -0.16), s(0.42, -0.3)),
    ...cubic(s(0.42, -0.3), s(0.46, -0.33), s(0.46, -0.37), s(0.4, -0.37)),
    ...cubic(s(0.4, -0.37), s(0.25, -0.33), s(0.12, -0.32), s(0, -0.32)),
  ];
  const left = right.slice(1, -1).reverse().map(([x, y]) => [-x, y] as Pt);
  const body = [...right, ...left];
  const clapper = circleRing(0, -0.4 * H, 0.1 * H, 48);
  const knob = circleRing(0, 0.42 * H, 0.08 * H, 40);
  const band = Math.max(MIN_FEATURE * 3, 0.07 * H);
  // A band following the flare just above the lip.
  const bandPath = [s(-0.44, -0.27), ...cubic(s(-0.44, -0.27), s(-0.2, -0.2), s(0.2, -0.2), s(0.44, -0.27))];
  return {
    outline: [body, clapper, knob],
    details: [strokeRing(bandPath, band), clapper],
    textBox: box(0, 0.02 * H, 0.38 * H, 0.22 * H),
  };
}

/** A candy cane: one round-ended stroke, a shank and a hook, with slanted stripes along it. */
function candyCane(H: number): Draft {
  const sw = 0.16 * H;
  const R = 0.2 * H;
  const bottom = -H / 2 + sw / 2;
  const hookY = H / 2 - sw / 2 - R;
  // The shank stands at x = R, the hook curls over to the left and comes down a little.
  const path: Pt[] = [];
  const shankX = R / 2;
  for (let i = 0; i <= 20; i++) path.push([shankX, bottom + ((hookY - bottom) * i) / 20]);
  for (let i = 1; i <= 40; i++) {
    const a = (Math.PI * i) / 40;
    path.push([shankX - R + R * Math.cos(a), hookY + R * Math.sin(a)]);
  }
  const tailEnd = hookY - 0.14 * H;
  for (let i = 1; i <= 6; i++) path.push([shankX - 2 * R, hookY + ((tailEnd - hookY) * i) / 6]);
  const outline: Ring[] = [strokeRing(path, sw), circleRing(path[0]![0], path[0]![1], sw / 2, 32), circleRing(path[path.length - 1]![0], path[path.length - 1]![1], sw / 2, 32)];
  // Stripes every `pitch` along the path, slanted across it.
  const stripes: Ring[] = [];
  const stripeW = Math.max(MIN_FEATURE * 2, 0.06 * H);
  const pitch = Math.max(3 * stripeW, 0.17 * H);
  let walked = pitch / 2;
  let next = walked;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (next <= walked + len) {
      const u = (next - walked) / len;
      const c: Pt = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      const t: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const n: Pt = [-t[1], t[0]];
      // Across the stroke, leaning 35° along it.
      const k = Math.tan((35 * Math.PI) / 180);
      const across: Pt = [n[0] + t[0] * k, n[1] + t[1] * k];
      const half = sw;
      stripes.push([
        [c[0] - across[0] * half - (t[0] * stripeW) / 2, c[1] - across[1] * half - (t[1] * stripeW) / 2],
        [c[0] - across[0] * half + (t[0] * stripeW) / 2, c[1] - across[1] * half + (t[1] * stripeW) / 2],
        [c[0] + across[0] * half + (t[0] * stripeW) / 2, c[1] + across[1] * half + (t[1] * stripeW) / 2],
        [c[0] + across[0] * half - (t[0] * stripeW) / 2, c[1] + across[1] * half - (t[1] * stripeW) / 2],
      ]);
      next += pitch;
    }
    walked += len;
  }
  return { outline, details: stripes, textBox: null };
}

/** A snowman: three balls and a top hat; eyes, a carrot nose, buttons, a scarf and a hat band. */
function snowman(H: number): Draft {
  const rs = [0.2, 0.15, 0.11].map((k) => k * H);
  const hatH = 0.17 * H;
  // Each ball overlaps the one below by a fifth of its own radius.
  const ys: number[] = [];
  let y = -H / 2 + rs[0]!;
  ys.push(y);
  for (let i = 1; i < 3; i++) {
    y += rs[i - 1]! + rs[i]! - 0.4 * rs[i]!;
    ys.push(y);
  }
  // Squeeze to fit the hat into H.
  const headTop = ys[2]! + rs[2]! * 0.75 + hatH;
  const k = H / (headTop + H / 2);
  const Y = (v: number) => (v + H / 2) * k - H / 2;
  const r = rs.map((v) => v * k);
  const c = ys.map(Y);
  const balls = r.map((rr, i) => circleRing(0, c[i]!, rr, 64));
  const brimY = c[2]! + r[2]! * 0.7;
  const brimH = Math.max(MIN_FEATURE * 2, 0.035 * H);
  const brim = rect(0, brimY, 2.1 * r[2]!, brimH, 0.01 * H);
  const crownW = 1.5 * r[2]!;
  const crownH = H / 2 - brimY;
  const crown = rect(0, brimY + crownH / 2, crownW, crownH, 0.015 * H);
  const eye = 0.035 * H;
  const head = c[2]!;
  const nose: Ring = roundPolygonRing([[0, head - 0.012 * H], [0.11 * H, head - 0.03 * H], [0, head - 0.06 * H]], 0.006 * H);
  const scarfY = c[1]! + r[1]! * 0.82;
  const scarf = rect(0, scarfY, 2 * r[1]! * 0.9, Math.max(MIN_FEATURE * 3, 0.045 * H), 0.01 * H);
  const tail = rect(0.3 * r[1]!, scarfY - 0.06 * H, Math.max(MIN_FEATURE * 3, 0.045 * H), 0.12 * H, 0.01 * H);
  const band = rect(0, brimY + brimH / 2 + 0.03 * H, crownW * 2, brimH);
  const buttons = [c[1]! + 0.02 * H, c[1]! - 0.35 * r[1]!, c[0]! + 0.4 * r[0]!].map((by) => dot(0, by, 0.04 * H));
  return {
    outline: [...balls, brim, crown],
    details: [dot(-0.035 * H, head + 0.03 * H, eye), dot(0.035 * H, head + 0.03 * H, eye), nose, scarf, tail, band, ...buttons],
    textBox: box(0, c[0]! - 0.25 * r[0]!, 1.5 * r[0]!, 0.6 * r[0]!),
  };
}

/** A stocking: a leg and a foot turned to the right, a cuff on top to carry the name, and a
 *  heel and toe in the second colour. */
function stocking(H: number): Draft {
  const s = (x: number, y: number): Pt => [x * H, y * H];
  const sock = roundPolygonRing(
    [s(-0.26, 0.4), s(0.14, 0.4), s(0.14, -0.08), s(0.3, -0.14), s(0.42, -0.26), s(0.42, -0.4), s(0.3, -0.5), s(-0.12, -0.5), s(-0.26, -0.36)],
    0.1 * H,
    10,
  );
  const cuff = rect(-0.06 * H, 0.4 * H, 0.5 * H, 0.2 * H, 0.04 * H);
  const heel = circleRing(-0.2 * H, -0.46 * H, 0.15 * H, 48);
  const toe = circleRing(0.42 * H, -0.36 * H, 0.15 * H, 48);
  return {
    outline: [sock, cuff],
    details: [cuff, heel, toe],
    textBox: box(-0.06 * H, 0.4 * H, 0.42 * H, 0.13 * H),
  };
}

/** A gift tag hanging from its clipped top: a border round it and the whole middle for words,
 *  wide enough for a three-line greeting. */
function giftTag(H: number): Draft {
  const s = (x: number, y: number): Pt => [x * H, y * H];
  const shape = [s(-0.45, -0.5), s(0.45, -0.5), s(0.45, 0.28), s(0.2, 0.5), s(-0.2, 0.5), s(-0.45, 0.28)];
  return {
    outline: [poly(shape, 0.05 * H)],
    details: [poly(insetConvex(shape, 0.045 * H), 0.03 * H)],
    cut: [poly(insetConvex(shape, 0.08 * H), 0.02 * H)],
    textBox: box(0, -0.08 * H, 0.7 * H, 0.64 * H),
  };
}

/** A drop bauble: a cap, round shoulders and a body drawn down to a point, with a wavy band
 *  above the words and one below. */
function teardrop(H: number): Draft {
  const s = (x: number, y: number): Pt => [x * H, y * H];
  // The right half, neck to tip, then mirrored.
  const right: Pt[] = [
    s(0, 0.37),
    s(0.06, 0.37),
    ...cubic(s(0.06, 0.37), s(0.13, 0.33), s(0.34, 0.24), s(0.34, 0.03)),
    ...cubic(s(0.34, 0.03), s(0.34, -0.16), s(0.15, -0.3), s(0.05, -0.42)),
    ...cubic(s(0.05, -0.42), s(0.025, -0.45), s(0.01, -0.48), s(0, -0.5)),
  ];
  const left = right.slice(1, -1).reverse().map(([x, y]) => [-x, y] as Pt);
  const cap = rect(0, 0.41 * H, 0.17 * H, 0.1 * H, 0.025 * H);
  const band = (y: number): Ring[] => {
    const path: Pt[] = [];
    for (let i = 0; i <= 48; i++) {
      const x = -0.4 + (0.8 * i) / 48;
      path.push(s(x, y + 0.02 * Math.sin(x * 6 * Math.PI)));
    }
    return curve(path, 0.05 * H);
  };
  return {
    outline: [[...right, ...left], cap],
    details: [cap, ...band(0.19), ...band(-0.21)],
    textBox: box(0, -0.01 * H, 0.54 * H, 0.26 * H),
  };
}

/** An eight-pointed star, its bottom point the longest, each point two-tone like a cut facet. */
function northStar(H: number): Draft {
  const p = polar(H);
  // Top, then counter-clockwise.
  const reach = [0.42, 0.25, 0.4, 0.25, 0.58, 0.25, 0.4, 0.25];
  const valley = 0.15;
  const pts: Pt[] = [];
  const facets: Ring[] = [];
  reach.forEach((r, i) => {
    const a = 90 + 45 * i;
    pts.push(p(r, a), p(valley, a + 22.5));
    facets.push([[0, 0], p(r, a), p(valley, a + 22.5)]);
  });
  return { outline: [poly(pts, 0.02 * H)], details: facets, textBox: null };
}

/** A snow crystal round a six-sided plate that carries the words: six arms, each with a pair of
 *  branches and a round tip, and a dot at each tip and each corner of the plate. */
function snowCrystal(H: number): Draft {
  const p = polar(H);
  const hex = (r: number): Pt[] => [0, 1, 2, 3, 4, 5].map((k) => p(r, 90 + 60 * k));
  const outline: Ring[] = [poly(hex(0.31), 0.03 * H)];
  const details: Ring[] = [];
  for (let k = 0; k < 6; k++) {
    const a = 90 + 60 * k;
    outline.push(capsule(p(0, a), p(0.42, a), 0.1 * H));
    const fork = p(0.36, a);
    for (const side of [-1, 1]) {
      const b = ((a + side * 55) * Math.PI) / 180;
      outline.push(capsule(fork, [fork[0] + 0.11 * H * Math.cos(b), fork[1] + 0.11 * H * Math.sin(b)], 0.08 * H));
    }
    outline.push(circleRing(...p(0.435, a), 0.065 * H, 40));
    details.push(circleRing(...p(0.435, a), 0.03 * H, 24), circleRing(...p(0.27, a), 0.025 * H, 24));
  }
  return { outline, details, textBox: box(0, 0, 0.42 * H, 0.2 * H), round: 0.02 * H };
}

/** A wreath: a leafy ring, berries in threes, and a ribbon across its foot for the words. */
function wreath(H: number): Draft {
  const ring: Ring[] = [circleRing(0, 0, 0.39 * H, 96)];
  for (let k = 0; k < 16; k++) {
    const a = Math.PI / 2 + (2 * Math.PI * k) / 16;
    ring.push(circleRing(0.39 * H * Math.cos(a), 0.39 * H * Math.sin(a), 0.075 * H, 32));
  }
  const banner = at(ribbonRing(1.1 * H, 0.2 * H, 0.06 * H), 0, -0.2 * H);
  const berries: Ring[] = [];
  for (const deg of [90, 25, 155]) {
    const a = (deg * Math.PI) / 180;
    const c: Pt = [0.3 * H * Math.cos(a), 0.3 * H * Math.sin(a)];
    for (let j = 0; j < 3; j++) {
      const b = a + (2 * Math.PI * j) / 3;
      berries.push(dot(c[0] + 0.046 * H * Math.cos(b), c[1] + 0.046 * H * Math.sin(b), 0.05 * H));
    }
  }
  // The middle, open down to the ribbon's top edge.
  const hole: Ring = arc(0, 0, 0.2 * H, -30, 210, 72);
  return {
    outline: [...ring, banner],
    holes: [hole],
    details: [banner, ...berries],
    textBox: box(0, -0.2 * H, 0.84 * H, 0.14 * H),
    round: 0.03 * H,
  };
}

/** The name bar every skyline stands on: wide and low, its words on one or two lines. */
const sceneBar = (H: number, w = 1.3): Ring => rect(0, -0.35 * H, w * H, 0.3 * H, 0.08 * H);
const sceneBox = (H: number, w = 1.3): Box => box(0, -0.35 * H, (w - 0.16) * H, 0.22 * H);

/** A snow cap on a peak: the top `f` of the triangle apex `a`, corners `l` and `r`, with a
 *  zigzag lower edge. */
function snowCap(a: Pt, l: Pt, r: Pt, f: number, amp: number, teeth = 2): Ring {
  const lf: Pt = [a[0] + (l[0] - a[0]) * f, a[1] + (l[1] - a[1]) * f];
  const rf: Pt = [a[0] + (r[0] - a[0]) * f, a[1] + (r[1] - a[1]) * f];
  return [a, ...zigzag(lf, rf, amp, teeth)];
}

/** A forest on the name bar: five firs, the middle one tallest, snow lying along the foot of
 *  every tier. The firs stand far enough apart that no gap between two of them closes into a
 *  pocket. */
function forest(H: number): Draft {
  // Centre, width, top: each fir's lowest tier sits on the bar, its trunk hidden in it.
  const trees: [number, number, number][] = [[0, 0.48, 0.5], [-0.35, 0.36, 0.27], [0.35, 0.36, 0.27], [-0.6, 0.22, 0.09], [0.6, 0.22, 0.09]];
  const seat = -0.21;
  const outline: Ring[] = [sceneBar(H, 1.4)];
  const details: Ring[] = [];
  for (const [cx, w, top] of trees) {
    // treeRing's tiers start 0.12 of its height up, so the fir is that much taller than it shows.
    const h = (top - seat) / 0.88;
    outline.push(at(poly(treeRing(w * H, h * H), 0.012 * H), cx * H, (top - h / 2) * H));
    // Its tiers as treeRing draws them: each `tier` tall from its foot, narrowing 1 in 1.7.
    const tier = (0.88 * h) / 3.4;
    const t = Math.max(0.065, 0.3 * tier);
    // A small fir's tiers are too close for snow on each (two bands would nearly meet) and its
    // top too small to keep any at 30 mm: it has snow at its foot only.
    const tiers = tier < 1.5 * t + 0.035 ? [0] : [0, 1, 2];
    for (const i of tiers) {
      const foot = seat + i * tier;
      // The lowest tier's snow stops short of its tips: the firs overlap there, and two bands
      // meeting across the notch between them would join at one size and part at the next.
      const half = (w / 2) * 0.72 ** i * (i ? 1 : 0.7);
      const inner = half * (1 - t / (1.7 * tier));
      const band: Pt[] = [[cx - half, foot], [cx + half, foot], [cx + inner, foot + t], [cx - inner, foot + t]];
      details.push(band.map(([x, y]) => [x * H, y * H] as Pt));
      // Snow heaped along its top edge.
      const n = Math.max(1, Math.round((2 * inner) / (1.9 * t)));
      for (let j = 0; j < n; j++) details.push(circleRing((cx - inner + ((j + 0.5) * 2 * inner) / n) * H, (foot + t) * H, 0.5 * t * H, 24));
    }
  }
  return { outline, details, textBox: sceneBox(H, 1.4), round: 0.02 * H };
}

/** Mountains on the name bar: a high peak between two lower ones, each with a snow cap. */
function mountains(H: number): Draft {
  const s = (x: number, y: number): Pt => [x * H, y * H];
  const peaks: [Pt, Pt, Pt][] = [
    [s(0, 0.5), s(-0.46, -0.26), s(0.46, -0.26)],
    [s(-0.4, 0.14), s(-0.72, -0.26), s(-0.08, -0.26)],
    [s(0.4, 0.14), s(0.08, -0.26), s(0.72, -0.26)],
  ];
  return {
    outline: [sceneBar(H), ...peaks.map(([a, l, r]) => poly([l, r, a], 0.03 * H))],
    details: peaks.map(([a, l, r], i) => snowCap(a, l, r, i ? 0.3 : 0.36, 0.035 * H, 2)),
    textBox: sceneBox(H),
    round: 0.02 * H,
  };
}

/** A gabled house standing on y = `foot`: its wall, its roof (its foot `lap` below the wall's
 *  top, so the two are one piece), and the roof's snow: a band `snow` deep under the roof line,
 *  with `edge` its lower edge, left foot, apex, right foot. */
function gable(cx: number, w: number, wallTop: number, roofTop: number, eave: number, foot: number, snow: number, lap: number): { outline: Ring[]; snow: Ring; edge: [Pt, Pt, Pt]; roof: [Pt, Pt, Pt] } {
  const roofFoot = wallTop - lap;
  const l: Pt = [cx - w / 2 - eave, roofFoot];
  const r: Pt = [cx + w / 2 + eave, roofFoot];
  const a: Pt = [cx, roofTop];
  // The band's lower edge: the roof line `snow` lower, met at the roof's foot.
  const k = snow / (roofTop - roofFoot);
  const inner = (p: Pt): Pt => [cx + (p[0] - cx) * (1 - k), p[1]];
  const edge: [Pt, Pt, Pt] = [inner(l), [cx, roofTop - snow], inner(r)];
  return {
    outline: [rectRing(cx - w / 2, foot, cx + w / 2, wallTop), [l, r, a]],
    snow: [l, ...edge, r, a],
    edge,
    roof: [a, l, r],
  };
}

/** A village on the name bar: a church with a spire in the middle and a house either side
 *  wall to wall with it, so no gap between two buildings closes into a pocket; windows, and snow
 *  capping each house's roof (a cap rather than a band along the eaves, which the rim would eat
 *  at 30 mm). */
function village(H: number): Draft {
  const u = (v: number) => v * H;
  const foot = u(-0.26);
  const outline: Ring[] = [sceneBar(H, 1.12)];
  const details: Ring[] = [];
  for (const side of [-1, 1]) {
    const cx = side * 0.3;
    const g = gable(u(cx), u(0.32), u(-0.04), u(0.2), u(0.03), foot, u(0.055), u(0.02));
    outline.push(...g.outline.map((r) => poly(r, u(0.012))));
    details.push(snowCap(...g.roof, 0.55, u(0.025), 1));
    // Two windows under the roof.
    for (const dx of [-0.06, 0.06]) details.push(rect(u(cx + dx), u(-0.12), u(0.075), u(0.08), u(0.012)));
  }
  // The church: a nave, a tower over its ridge and a spire, whose tip carries the loop.
  const nave = gable(0, u(0.3), u(0.06), u(0.22), u(0.03), foot, u(0.05), u(0.02));
  outline.push(...nave.outline.map((r) => poly(r, u(0.012))));
  outline.push(rect(0, u(0.21), u(0.13), u(0.22), u(0.01)));
  outline.push(poly([[u(-0.085), u(0.31)], [u(0.085), u(0.31)], [0, u(0.5)]], u(0.012)));
  // An arched door and a round window in the tower.
  details.push(rect(0, u(-0.1), u(0.09), u(0.14), u(0.04)));
  details.push(circleRing(0, u(0.255), u(0.032), 24));
  return { outline, details, textBox: sceneBox(H, 1.12), round: 0.02 * H };
}

/** A cottage: a snowy roof with a chimney, a round window in the gable, a door, and the words
 *  across the wall. */
function house(H: number): Draft {
  const u = (v: number) => v * H;
  const g = gable(0, u(0.66), u(0.02), u(0.5), u(0.1), u(-0.5), u(0.13), u(0.03));
  const chimney = rect(u(0.22), u(0.3), u(0.11), u(0.2), u(0.015));
  const bumps: Ring[] = [];
  // Snow hanging off the band's lower edge.
  const [el, ea, er] = g.edge;
  for (const t of [0.45, 0.7, 0.92])
    for (const e of [el, er]) bumps.push(circleRing(ea[0] + (e[0] - ea[0]) * t, ea[1] + (e[1] - ea[1]) * t, u(0.03), 24));
  return {
    outline: [...g.outline.map((r) => poly(r, u(0.03))), chimney],
    details: [
      g.snow,
      ...bumps,
      rect(u(0.22), u(0.37), u(0.18), u(0.1), u(0.02)),
      circleRing(0, u(0.15), u(0.07), 40),
      rect(0, u(-0.4), u(0.15), u(0.22), u(0.04)),
    ],
    cut: [rect(0, u(0.15), u(0.03), u(0.18)), rect(0, u(0.15), u(0.18), u(0.03)), dot(u(0.04), u(-0.4), u(0.035))],
    textBox: box(0, u(-0.145), u(0.56), u(0.23)),
  };
}

/** A mitten: a round hand, its thumb out to the left, a ribbed cuff, the words on the hand. */
function mitten(H: number): Draft {
  const s = (x: number, y: number): Pt => [x * H, y * H];
  const ribs: Ring[] = [];
  for (let k = -2; k <= 2; k++) ribs.push(rect((0.03 + 0.085 * k) * H, -0.4 * H, 0.035 * H, 0.3 * H));
  return {
    outline: [rect(0.03 * H, -0.4 * H, 0.52 * H, 0.2 * H, 0.05 * H), capsule(s(0.05, -0.26), s(0.05, 0.26), 0.48 * H), capsule(s(-0.1, -0.06), s(-0.27, 0.13), 0.17 * H)],
    details: [rect(0.03 * H, -0.4 * H, 0.6 * H, 0.2 * H)],
    cut: ribs,
    textBox: box(0.05 * H, 0.06 * H, 0.4 * H, 0.3 * H),
    round: 0.035 * H,
  };
}

/** A pillar candle in a holder, its flame on top: the words on the candle. */
function candle(H: number): Draft {
  const u = (v: number) => v * H;
  const flame = drop(0, u(0.3), u(0.1), u(0.5));
  const holder = [rect(0, u(-0.4), u(0.74), u(0.09), u(0.045)), rect(0, u(-0.47), u(0.48), u(0.07), u(0.03))];
  return {
    outline: [rect(0, u(-0.095), u(0.5), u(0.55), u(0.05)), rect(0, u(0.2), u(0.06), u(0.08)), flame, ...holder],
    details: [flame, ...holder],
    textBox: box(0, u(-0.08), u(0.42), u(0.42)),
  };
}

/** A gingerbread figure: round head, arms out, iced eyes, smile, bow and cuffs, the words on
 *  the belly. */
function gingerbread(H: number): Draft {
  const s = (x: number, y: number): Pt => [x * H, y * H];
  const outline: Ring[] = [circleRing(0, 0.3 * H, 0.185 * H, 64), rect(0, -0.04 * H, 0.46 * H, 0.44 * H, 0.15 * H)];
  const icing: Ring[] = [dot(-0.065 * H, 0.33 * H, 0.05 * H), dot(0.065 * H, 0.33 * H, 0.05 * H), ...curve(arc(0, 0.31 * H, 0.085 * H, 215, 325), 0.034 * H)];
  // The bow at the neck: two rounded triangles and a knot.
  const wing: Pt[] = [s(0.015, 0.155), s(0.09, 0.2), s(0.09, 0.11)];
  icing.push(poly(wing, 0.012 * H), flipX(poly(wing, 0.012 * H)), dot(0, 0.155 * H, 0.05 * H));
  for (const side of [-1, 1]) {
    const arm: [Pt, Pt] = [s(side * 0.14, 0.1), s(side * 0.4, 0.03)];
    const leg: [Pt, Pt] = [s(side * 0.11, -0.18), s(side * 0.2, -0.405)];
    outline.push(capsule(arm[0], arm[1], 0.17 * H), capsule(leg[0], leg[1], 0.19 * H));
    // A wave of icing across the wrist and the ankle: one whole wave, gentle enough that its
    // inside curves stay open.
    for (const [[a, b], t, half] of [[arm, 0.78, 0.065], [leg, 0.66, 0.075]] as const) {
      const c: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const d: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const wave: Pt[] = [];
      for (let i = 0; i <= 24; i++) {
        const v = -half + (2 * half * i) / 24;
        const w = 0.02 * Math.sin((Math.PI * (v + half)) / half);
        wave.push([c[0] + (-d[1] * v + d[0] * w) * H, c[1] + (d[0] * v + d[1] * w) * H]);
      }
      icing.push(...curve(wave, 0.032 * H));
    }
  }
  return { outline, details: icing, textBox: box(0, -0.07 * H, 0.38 * H, 0.22 * H), round: 0.03 * H };
}

/** A penguin: an egg-round body, flippers and feet; a white face and belly with the eyes and
 *  beak left dark, the words on the belly. */
function penguin(H: number): Draft {
  const s = (x: number, y: number): Pt => [x * H, y * H];
  const outline: Ring[] = [at(eggRing(0.7 * H, 0.86 * H, 32), 0, -0.06 * H)];
  for (const side of [-1, 1]) outline.push(capsule(s(side * 0.27, 0.06), s(side * 0.41, -0.14), 0.12 * H), ellipse(side * 0.12 * H, -0.45 * H, 0.2 * H, 0.09 * H));
  return {
    outline,
    details: [circleRing(-0.085 * H, 0.22 * H, 0.115 * H, 48), circleRing(0.085 * H, 0.22 * H, 0.115 * H, 48), ellipse(0, -0.1 * H, 0.52 * H, 0.56 * H)],
    cut: [dot(-0.085 * H, 0.235 * H, 0.06 * H), dot(0.085 * H, 0.235 * H, 0.06 * H), poly([s(-0.055, 0.17), s(0.055, 0.17), s(0, 0.1)], 0.012 * H)],
    textBox: box(0, -0.14 * H, 0.42 * H, 0.24 * H),
    round: 0.025 * H,
  };
}

/** An angel: a halo over a round head, wide wings, a long robe with the words on it. */
function angel(H: number): Draft {
  const s = (x: number, y: number): Pt => [x * H, y * H];
  const head = circleRing(0, 0.27 * H, 0.085 * H, 48);
  // Just clear of the head: the outline's close joins them, the cut keeps the gold off the face.
  const halo = ellipse(0, 0.42 * H, 0.24 * H, 0.09 * H);
  const robe = poly([s(-0.09, 0.2), s(0.09, 0.2), s(0.33, -0.5), s(-0.33, -0.5)], 0.06 * H);
  const outline: Ring[] = [head, halo, robe];
  const details: Ring[] = [halo];
  for (const side of [-1, 1]) {
    outline.push(ellipse(side * 0.25 * H, 0.15 * H, 0.4 * H, 0.2 * H, side * 30), ellipse(side * 0.26 * H, 0.05 * H, 0.3 * H, 0.14 * H, side * 15));
    // Two feather lines along each wing.
    const m = (x: number, y: number): Pt => [side * x * H, y * H];
    details.push(...curve([m(0.13, 0.15), ...cubic(m(0.13, 0.15), m(0.2, 0.19), m(0.29, 0.23), m(0.36, 0.28), 10)], 0.03 * H));
    details.push(...curve([m(0.14, 0.07), ...cubic(m(0.14, 0.07), m(0.22, 0.09), m(0.3, 0.11), m(0.37, 0.15), 10)], 0.03 * H));
  }
  // The hem: a wavy band above the foot of the robe.
  const hem: Pt[] = [];
  for (let i = 0; i <= 40; i++) {
    const x = -0.36 + (0.72 * i) / 40;
    hem.push(s(x, -0.42 + 0.018 * Math.sin(x * 8 * Math.PI)));
  }
  details.push(...curve(hem, 0.045 * H));
  return {
    outline,
    details,
    cut: [circleRing(0, 0.27 * H, 0.11 * H, 48)],
    textBox: box(0, -0.24 * H, 0.4 * H, 0.2 * H),
    round: 0.02 * H,
  };
}

const DRAW: Record<ChristmasShapeId, (H: number) => Draft> = {
  gift,
  bell,
  'candy-cane': candyCane,
  snowman,
  stocking,
  'gift-tag': giftTag,
  teardrop,
  'north-star': northStar,
  'snow-crystal': snowCrystal,
  wreath,
  forest,
  mountains,
  village,
  house,
  mitten,
  candle,
  gingerbread,
  penguin,
  angel,
};

/** Every shape with its name, in a sensible order: the first five, then the rest by kind. */
export const CHRISTMAS_SHAPES: { id: ChristmasShapeId; label: string }[] = [
  { id: 'gift', label: 'Gift' },
  { id: 'bell', label: 'Bell' },
  { id: 'candy-cane', label: 'Candy cane' },
  { id: 'snowman', label: 'Snowman' },
  { id: 'stocking', label: 'Stocking' },
  { id: 'gift-tag', label: 'Gift tag' },
  { id: 'teardrop', label: 'Teardrop' },
  { id: 'north-star', label: 'North star' },
  { id: 'snow-crystal', label: 'Snow crystal' },
  { id: 'wreath', label: 'Wreath' },
  { id: 'forest', label: 'Forest' },
  { id: 'mountains', label: 'Mountains' },
  { id: 'village', label: 'Village' },
  { id: 'house', label: 'House' },
  { id: 'mitten', label: 'Mitten' },
  { id: 'candle', label: 'Candle' },
  { id: 'gingerbread', label: 'Gingerbread' },
  { id: 'penguin', label: 'Penguin' },
  { id: 'angel', label: 'Angel' },
];

/**
 * One shape at `size` mm tall. The outline is unioned into one piece (less its holes, its inside
 * corners rounded where the drawing asks) and centred; each detail is kept `rim` mm inside the
 * outline (at least 1 mm), and anything of either narrower than `MIN_FEATURE` is opened away, so
 * a 30 mm ornament loses a hairline rather than printing one.
 */
export function buildChristmasShape(wasm: any, id: ChristmasShapeId, size: number): ChristmasShape {
  const H = Math.max(10, size);
  // Drawn to about H, then scaled to exactly H tall.
  const raw = DRAW[id](H);
  const rb = bboxOf(raw.outline.map((r) => [r]));
  const k = H / (rb.maxY - rb.minY);
  const sc = (r: Ring): Ring => r.map(([x, y]) => [x * k, y * k] as Pt);
  const tb0 = raw.textBox;
  const d: Draft = {
    outline: raw.outline.map(sc),
    details: raw.details.map(sc),
    textBox: tb0 ? { minX: tb0.minX * k, maxX: tb0.maxX * k, minY: tb0.minY * k, maxY: tb0.maxY * k } : null,
    holes: raw.holes?.map(sc),
    cut: raw.cut?.map(sc),
    round: raw.round === undefined ? undefined : raw.round * k,
  };
  const rim = Math.max(1, 0.02 * H);
  const open = MIN_FEATURE / 2;
  const { outline, details } = withScope((keep) => {
    let whole = toCS(wasm, d.outline.map((r) => [r]), keep);
    if (d.holes?.length) whole = keep(whole.subtract(toCS(wasm, d.holes.map((r) => [r]), keep)));
    // A close: inside corners rounded, and an opening narrower than twice the radius filled.
    if (d.round) whole = keep(keep(keep(whole.offset(d.round, 'Round')).offset(-d.round, 'Round')).simplify(1e-3));
    const o = keep(keep(keep(whole.offset(-open, 'Round')).offset(open, 'Round')).simplify(1e-3));
    const inside = keep(o.offset(-rim, 'Round'));
    let raw = toCS(wasm, d.details.map((r) => [r]), keep);
    if (d.cut?.length) raw = keep(raw.subtract(toCS(wasm, d.cut.map((r) => [r]), keep)));
    const kept = keep(raw.intersect(inside));
    const dt = keep(keep(keep(kept.offset(-open, 'Round')).offset(open, 'Round')).simplify(1e-3));
    return { outline: fromCS(o, keep), details: fromCS(dt, keep) };
  });
  // Centre on the outline's box, so every shape sits the same way on the plate and in a ring.
  const b = bboxOf(outline);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const move = (s: Shapes) => mapShapes(s, ([x, y]) => [x - cx, y - cy]);
  const tb = d.textBox;
  return {
    outline: move(outline),
    details: move(details),
    textBox: tb ? { minX: tb.minX - cx, maxX: tb.maxX - cx, minY: tb.minY - cy, maxY: tb.maxY - cy } : null,
  };
}
