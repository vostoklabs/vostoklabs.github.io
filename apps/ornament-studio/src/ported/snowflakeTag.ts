// The snowflake gift tag (Laser Studio's "Snowflake gift tag"): an upright tag, its two top
// corners scooped out, a name in the middle, and a snowflake through its bottom edge: above the
// edge its arms are cut out of the tag, below it they hang off as part of the piece, and the hub's
// windows go through both.
//
// Laid out as Laser Studio lays it out: 50 × 80 mm, the scoops 0.19 of the width, corners soft
// by 1 mm, the flake 0.95 of the width drawn at 32 mm and scaled up so its lines are bold, its
// centre a design's own lift above the edge, the name fitted between the cut-outs and the ribbon
// hole 3 mm clear of both and of the edge. Printed: the tag and the hanging half are the base, the
// windows and the cut-out arms go through it, and the name stands on it in its colour (Laser
// Studio engraves it). The name is at least its face's printable size.
import { bboxOf, pointInRing, pointSegmentDistance, type Pt, type Ring, type Shapes } from '@vostok/shapes';
import type { Face } from '../words';
import { capRatio, emFor, lineShapes } from './glyphs';
import { giftTagRing, JOIN, joins, placeFlake, snowflake, type FlakeId } from '@vostok/laser/snowflake';
import type { PortedLayout } from './types';

/** The tag's defaults and ranges, mm (Laser Studio's). */
export const TAG = { width: 50, widthMin: 40, widthMax: 60, height: 80, heightMin: 60, heightMax: 100 } as const;
/** The flake across its arm tips, as a share of the width, and the size it is drawn at. */
const FLAKE = 0.95;
const DRAWN_AT = 32;
/** The arms left above the edge (cut out of the tag) and the ones hanging below it. */
const CUT_ARMS = [5, 0, 1];
const WOOD_ARMS = [2, 3, 4];
/** The ribbon hole, its wall, and the half-millimetre more to the top, mm. */
export const TAG_HOLE = 4.5;
const HOLE_WALL = 3;
const HOLE_END = HOLE_WALL + 0.5;
/** The name keeps this far from the edge, the cut-outs and the hole, mm. */
const TEXT_INSET = 3;
/** The name's size, mm to the em (Laser Studio's 16). */
const NAME_SIZE = 16;

/** How far above the bottom edge each design's centre sits, in webs: past a valley's point or a
 *  cap's chords, so the edge meets the hub on a straight run. */
const LIFT: Record<FlakeId, number> = { classic: 0.3, fern: 0.6, star: 0.3, plate: 0, crystal: 0.3, berry: 0 };

export interface TagInput {
  width: number;
  height: number;
  flake: FlakeId;
  name: string;
  face: Face;
  minCap: number;
  colours: { name: string };
}

export interface TagOut {
  layout: PortedLayout;
  /** The name's capitals, mm; 0 without a name. */
  cap: number;
  /** The name would not fit at its face's printable size. */
  refused: boolean;
  /** The name was made smaller to fit. */
  shrunk: boolean;
}

/** The least distance from `p` to the ring's edge. */
function edgeDistance(p: Pt, ring: Ring): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) best = Math.min(best, pointSegmentDistance(p, ring[i]!, ring[(i + 1) % ring.length]!));
  return best;
}

export function layoutSnowflakeTag(input: TagInput): TagOut {
  const W = input.width;
  const H = input.height;
  const diameter = FLAKE * W;
  const flake = snowflake(input.flake, diameter, Math.min(diameter, DRAWN_AT));
  const lift = LIFT[input.flake] * flake.web;
  const place = (s: Shapes) => placeFlake(s, 0, lift, 0);
  const tag = giftTagRing(W, H);
  // Below the edge: the hub and the three hanging arms, every inside corner filleted, theirs and
  // where the edge runs into the hub.
  const wood = [...place(flake.hubWood), ...WOOD_ARMS.flatMap((k) => place(flake.arms[k]!))].map((island) => island[0]!);
  const fillets = [...joins(wood), ...joins(wood, JOIN, tag)];
  // Through the tag: the hub's windows and the three arms above the edge.
  const cut: Shapes = [...place(flake.windows), ...CUT_ARMS.flatMap((k) => place(flake.cutouts[k]!))];

  // The name: centred between the cut-outs' top and the hole's wall, Laser Studio's size, shrunk
  // about its centre until it is TEXT_INSET clear of the edge, the cut-outs and the hole.
  const holeY = H - TAG_HOLE / 2 - HOLE_END;
  const low = bboxOf(cut).maxY;
  const high = holeY - TAG_HOLE / 2 - HOLE_WALL;
  const centre: Pt = [0, (low + high) / 2];
  const text = input.name.normalize('NFC').trim();
  let name: Shapes = [];
  let cap = 0;
  let refused = false;
  let shrunk = false;
  if (text) {
    const cutRings = cut.flatMap((island) => island.map((r) => r));
    const clear = (p: Pt) =>
      pointInRing(p, tag) &&
      edgeDistance(p, tag) >= TEXT_INSET &&
      Math.hypot(p[0], p[1] - holeY) >= TAG_HOLE / 2 + HOLE_WALL &&
      cutRings.every((r) => !pointInRing(p, r) && edgeDistance(p, r) >= TEXT_INSET);
    const capAsked = Math.max(NAME_SIZE * capRatio(input.face), input.minCap);
    const fits = (c: number) => {
      const s = lineShapes(input.face, text, emFor(input.face, c), 0, centre);
      if (!s.length) return true;
      const b = bboxOf(s);
      const n = 8;
      for (let i = 0; i <= n; i++) {
        const x = b.minX + ((b.maxX - b.minX) * i) / n;
        const y = b.minY + ((b.maxY - b.minY) * i) / n;
        if (!clear([x, b.minY]) || !clear([x, b.maxY]) || !clear([b.minX, y]) || !clear([b.maxX, y])) return false;
      }
      return true;
    };
    cap = capAsked;
    if (!fits(cap)) {
      let lo = 0;
      let hi = capAsked;
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      cap = lo;
      shrunk = true;
    }
    if (cap < input.minCap - 1e-6) refused = true;
    else name = lineShapes(input.face, text, emFor(input.face, cap), 0, centre);
  }

  return {
    layout: {
      design: 'snowflake-tag',
      base: [{ shapes: [[tag], ...wood.map((r) => [r]), ...fillets.map((r) => [r])] }],
      fillBase: true,
      holes: cut,
      bridge: 0,
      raised: name.length ? [{ role: 'words', name: 'Name', colour: input.colours.name, material: [{ shapes: name }] }] : [],
      hole: { at: [0, holeY], dia: TAG_HOLE },
      cap: name.length ? cap : null,
    },
    cap: name.length ? cap : 0,
    refused,
    shrunk,
  };
}
