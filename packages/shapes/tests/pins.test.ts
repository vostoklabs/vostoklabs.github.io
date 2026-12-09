/*
  pnpm --filter @vostok/shapes test

  Every function this package took over answers exactly as it did where it came from. The
  laser engine's ring maths and the pattern engine's geometry were moved here; the digests below
  were taken by running tests/corpus.ts through those two files as they were, and the same corpus
  through this package must give the same digests, bit for bit. (The union test, the
  rectangle from two corners and the winding number came later, from the laser studio's own
  copies, pinned the same way.) A change that moves one of them moves every laser blank, pattern fill and cut file built
  on it, so it is a decision, made here on purpose, never a side effect.

  Then the parts that are new here: a rounded rectangle placed by its centre, the box of some
  rings with its width and height, a rectangle from two corners beside `rect`, and the bands
  across a frame (moved from the laser studio's frame module as they were).
*/
import * as S from '../src/index';
import { digests, type ShapeApi } from './corpus';

let checks = 0;
let failed = 0;
const ok = (cond: unknown, msg: string): void => {
  checks++;
  if (!cond) {
    failed++;
    console.error(`  FAIL  ${msg}`);
  }
};

/** From the two original files, before the move. */
const PINNED: Record<string, string> = {
  signedArea: 'f42f477832819006',
  bboxOf: '80a721ee4f3f6e87',
  mapShapes: 'fc11e1aa2f06090e',
  centreShapes: 'e90289f4c73d0178',
  placeShapes: '13399ee0d4f5976a',
  mirrorX: '24572c107f80bdfa',
  simplifyRing: 'ddc60cf1b061b82a',
  circleRing: 'e4b9dada33381403',
  roundedRectRing: '4051cb0ac06b5424',
  teardropRing: '2f9f6e7ed1bc8c69',
  dogTagRing: 'f061015a7e14c246',
  cancelCoincidentRings: 'a1366453351d294f',
  islandsFromContours: '8772416a386bcaf3',
  filletRing: 'a8d4b1a7bbf11565',
  TAU: '8398dd60c6422554',
  signedAreaClosingFirst: 'c09e427f158d86c6',
  ringLength: '877b97387f98c295',
  bboxOfPoints: '58a60affdd8017cd',
  bboxOfShapes: 'a02805853eec1b3a',
  boxValid: '4d4cf1e66ed42b9f',
  boxCentre: '00e9d76ea3fb6250',
  pointInRing: '9df89c5517753a29',
  insideShapes: '56311c5708405f7c',
  pointSegmentDistance: '7ae3664f58b4c4a6',
  segmentCrossing: '808d92a76f1deefa',
  segmentsIntersect: '9401232e154f3b6d',
  segmentDistance: '7075a83ab17f3a85',
  isConvex: '4dbf12bd6fb24442',
  shrinkRing: '1d2e5ad81c784aea',
  circleSegments: '61df6384d625b4b7',
  circle: 'ebba8f7d4f7a75fc',
  arc: '6f2def3ab076f249',
  regularPolygon: '2fd95c084484a7c7',
  hexagon: '1c2f6e3b9a868bdd',
  rect: '7cf1ee7712c540f2',
  roundedRect: 'e09c63f52ed7daa4',
  slot: '745bfaff0c790f73',
  star: 'f6f37288aaf696ad',
  seg: '1fa744a9ac3f4f6b',
  nestRings: '966b4187773d85c4',
  poleOf: 'cd7df02965612c8a',
  insideUnion: '2543d435b15a88ef',
  rectRing: 'c2b5a976e642586c',
  windingNumber: 'dc61f51501017ec1',
};

// ---- 1. the moved functions, pinned

const got = digests(S as unknown as ShapeApi);
for (const [name, want] of Object.entries(PINNED)) ok(got[name] === want, `${name}: ${got[name]} (pinned ${want})`);
ok(Object.keys(got).length === Object.keys(PINNED).length, `every function the corpus runs is pinned (${Object.keys(got).length})`);

// ---- 2. a rounded rectangle placed by its centre

const same = (a: [number, number][], b: [number, number][]) => a.length === b.length && a.every((p, i) => Object.is(p[0], b[i]![0]) && Object.is(p[1], b[i]![1]));
/** A rectangle built from its corners, the way an app with its own builder writes one. */
function byCorners(x0: number, y0: number, x1: number, y1: number, r: number, seg: number): [number, number][] {
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
  if (rr === 0) return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const out: [number, number][] = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (i / seg) * (Math.PI / 2);
      out.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
    }
  };
  corner(x1 - rr, y0 + rr, -Math.PI / 2);
  corner(x1 - rr, y1 - rr, 0);
  corner(x0 + rr, y1 - rr, Math.PI / 2);
  corner(x0 + rr, y0 + rr, Math.PI);
  return out;
}
for (const [w, h, r, seg] of [[20, 10, 3, 10], [57.3, 41.9, 2, 8], [0.7, 0.3, 0.1, 4], [12, 8, 0, 8], [100, 64.2, 1, 8]] as const) {
  ok(same(S.roundedRectRing(w, h, r, seg, [0, 0]), S.roundedRectRing(w, h, r, seg)), `${w} x ${h}: at the origin is the centred ring, to the bit`);
  ok(same(S.roundedRectRing(w, h, r, seg, [w / 2, h / 2]), byCorners(0, 0, w, h, r, seg)), `${w} x ${h}: a box from the origin lands on the corner builder's numbers, to the bit`);
  const moved = S.roundedRectRing(w, h, r, seg, [13.1, -7.7]);
  const shifted = S.roundedRectRing(w, h, r, seg).map(([x, y]) => [x + 13.1, y - 7.7]);
  ok(moved.every((p, i) => Math.abs(p[0] - shifted[i]![0]) < 1e-12 && Math.abs(p[1] - shifted[i]![1]) < 1e-12), `${w} x ${h}: anywhere else it is the centred ring moved there`);
}
{
  const [x0, y0] = S.roundedRectRing(10, 4, 0, 8, [5, 2])[0]!;
  ok(x0 === 0 && y0 === 0, 'square corners: the first corner is exactly the box corner');
}

// ---- 3. the box of some rings, with its size

{
  const b = S.ringBox([[[1, 2], [4, -1], [3, 5]], [[-2, 0]]]);
  ok(b.minX === -2 && b.minY === -1 && b.maxX === 4 && b.maxY === 5 && b.w === 6 && b.h === 6, `two rings: ${JSON.stringify(b)}`);
  const one = S.ringBox([[[0.1, 0.2], [0.7, 0.3]]]);
  ok(one.w === 0.7 - 0.1 && one.h === 0.3 - 0.2, 'w and h are max minus min, as every hand-written copy computes them');
  const none = S.ringBox([]);
  ok(none.minX === Infinity && none.maxX === -Infinity && !Number.isFinite(none.w), 'no points: an empty box, not a zero one');
  const empty = S.ringBox([[]]);
  ok(!Number.isFinite(empty.minX), 'an empty ring is no points too');
  const shapes: [number, number][][][] = [[[[0, 0], [3, 0], [3, 2]], [[1, 0.5], [2, 0.5], [2, 1]]], [[[5, 5], [6, 5], [6, 7]]]];
  const viaRings = S.ringBox(shapes.flat());
  const viaIslands = S.bboxOf(shapes);
  ok(viaRings.minX === viaIslands.minX && viaRings.maxY === viaIslands.maxY, 'the same box bboxOf gives for the same points');
}

// ---- 4. a rectangle from two corners

{
  ok(same(S.rectRing(1.5, -2, 7.25, 3), [[1.5, -2], [7.25, -2], [7.25, 3], [1.5, 3]]), 'rectRing: the corners as given, from (x0, y0) round to (x0, y1)');
  ok(S.signedArea(S.rectRing(0, 0, 4, 3)) === 12, 'rectRing: lower-left to upper-right runs counter-clockwise');
  for (const [cx, cy, w, h] of [[0, 0, 10, 6], [-3.3, 2.2, 0.1, 1e3], [13.1, -7.7, 57.3, 41.9]] as const) {
    ok(same(S.rectRing(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2), S.rect(cx, cy, w, h)), `${w} x ${h} at (${cx}, ${cy}): rect's corners, worked out the same way, are rectRing's, to the bit`);
  }
}

// ---- 5. the convex hull round some points

{
  const sq: [number, number][] = [[0, 0], [4, 0], [4, 4], [0, 4], [2, 2], [1, 3], [2, 0], [4, 2]];
  const h = S.convexHull(sq);
  ok(h.length === 4 && S.signedArea(h) === 16, `a square with points inside and on its sides: its four corners, counter-clockwise (${JSON.stringify(h)})`);
  ok(S.convexHull([]).length === 0 && S.convexHull([[1, 1]]).length === 1 && S.convexHull([[0, 0], [1, 1], [2, 2]]).length <= 2,
    'nothing, one point and a line give what there is');
  // A ring of 200 points on a circle and a scatter inside it: the hull is the circle's points.
  const ring: [number, number][] = Array.from({ length: 200 }, (_, k) => [10 * Math.cos((k * Math.PI) / 100), 10 * Math.sin((k * Math.PI) / 100)]);
  const scatter: [number, number][] = Array.from({ length: 500 }, (_, k) => [6 * Math.cos(k * 1.7) * ((k % 7) / 7), 6 * Math.sin(k * 2.3) * ((k % 5) / 5)]);
  const hc = S.convexHull([...scatter, ...ring]);
  ok(hc.length === 200 && hc.every((p) => Math.abs(Math.hypot(p[0], p[1]) - 10) < 1e-9), `a circle with a scatter inside: the hull is the circle's 200 points (${hc.length})`);
  ok(sq.every((p) => S.pointInRing(p, h) || [0, 1, 2, 3].some((i) => S.pointSegmentDistance(p, h[i]!, h[(i + 1) % 4]!) < 1e-9)),
    'every point is inside the hull or on its edge');
}

// ---- 6. the bands across a frame

{
  ok(S.bandChordWidth(5, 3) === 8 && S.bandChordWidth(5, -3) === 8, 'the chord of a 5 mm circle 3 mm off its centre is 8 mm');
  ok(S.bandChordWidth(5, 5) === 0 && S.bandChordWidth(5, 7) === 0, 'at the edge and past it, nothing');
  for (const [R, y] of [[10, -4], [42.5, -30.1], [7, 0], [3, -2.999]] as const) {
    const half = Math.sqrt(R * R - y * y);
    const band = S.circleBandRing(R, y);
    const cap = S.circleCapRing(R, y);
    const tag = `R ${R}, chord at ${y}`;
    ok(band.length === 49 && cap.length === 97, `${tag}: 48 and 96 steps by default`);
    ok(band.every(([x, yy]) => Math.abs(Math.hypot(x, yy) - R) < 1e-9 && yy <= y + 1e-9), `${tag}: the band is the arc below the chord`);
    ok(cap.every(([x, yy]) => Math.abs(Math.hypot(x, yy) - R) < 1e-9 && yy >= y - 1e-9), `${tag}: the cap is the arc above it`);
    ok(Math.abs(band[0]![0] + half) < 1e-9 && Math.abs(band[48]![0] - half) < 1e-9 && Math.abs(band[0]![1] - y) < 1e-9, `${tag}: the band runs from the left chord end to the right`);
    ok(Math.abs(band[48]![0] - cap[0]![0]) < 1e-9 && Math.abs(band[48]![1] - cap[0]![1]) < 1e-9, `${tag}: band and cap meet at the right chord end`);
    ok(Math.abs(band[0]![0] - cap[96]![0]) < 1e-9 && Math.abs(band[0]![1] - cap[96]![1]) < 1e-9, `${tag}: and at the left one`);
    ok(S.signedArea(band) > 0 && S.signedArea(cap) > 0, `${tag}: both counter-clockwise`);
    ok(Math.abs(S.signedArea(band) + S.signedArea(cap) - Math.PI * R * R) < 0.01 * Math.PI * R * R, `${tag}: together, the disc`);
  }
  ok(S.circleBandRing(10, -4, 7.6).length === 9 && S.circleBandRing(10, -4, 1).length === 3, 'a step count is rounded, and never under two');
  ok(same(S.stripBandRing(20, 10, 'bottom', 3), S.rectRing(-10, -5, 10, -2)), 'a bottom strip is the rectangle from the bottom edge up, to the bit');
  ok(same(S.stripBandRing(20, 10, 'top', 3), S.rectRing(-10, 2, 10, 5)), 'a top strip, from the top edge down');
  ok(same(S.stripBandRing(20, 10, 'bottom', 15), S.rectRing(-10, -5, 10, 5)) && same(S.stripBandRing(20, 10, 'top', -1), S.rectRing(-10, 5, 10, 5)), 'the depth held to the box');
}

console.log(`${checks - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
