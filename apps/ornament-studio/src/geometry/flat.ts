// The flat ornament, built in the worker: an outline off the shelf, the words fitted to it on the
// lines typed (the ornament growing, or the words going on a plate of their own, when they are too
// long: `fitFlat`) or where the customer put them, the symbols, the shape's own details, and a
// holder (loop, tab or hole) or a spinner ring to hang it by. Every outline, the ring and the 2D booleans come off the shelf (`@vostok/laser`);
// the holder is `holder.ts`; this file puts them together and lays them out as the print does.
//
//   base     the outline (+ the holder) `thickness` mm thick from z = 0, with the provenance voids
//            buried at mid-thickness. A spinner's base is the shelf's ornament, pole pads and all.
//   raised   the words, the symbols and the details, `raise` mm tall from z = thickness: they
//            touch the base's top face and never overlap it. One part per colour; a raised role
//            in the base's colour is the base's own.
//   ring     a spinner's ring, its own part in the base's colour.
//
// Units are millimetres, Y up the ornament, everything in print position.
import type { Diagnostic } from '@vostok/ui-kit';
import { extrude, solidFromMesh, withScope, type Keep } from '@vostok/manifold';
import { bboxOf, circleRing, insideShapes, mapShapes, placeShapes, poleOf, rectRing, ringLength, signedArea, type Box, type Pt, type Ring, type Shapes } from '@vostok/shapes';
import { blankById, buildBlank, textBoxOf, type BlankParams } from '@vostok/laser/blanks';
import { buildChristmasShape, CHRISTMAS_SHAPES, MIN_FEATURE, type ChristmasShapeId } from '@vostok/laser/christmas-shapes';
import { fromCS, intersectShapes, offsetShapes, subtractShapes, toCS, unionShapes } from '@vostok/laser/csg2d';
import { buildSpinner, sweptHull, type Spinner, type SpinnerOptions } from '@vostok/laser/spinner';
import { polarVoids, type PolarSpec } from '@vostok/watermark';
import { meshOut } from './build';
import { closeGaps, thickenThinLines, LOGO_THICKENED } from './logo';
import { cleanPlate, flatPlates, PLATE } from './backdrop';
import { applyHolder, HOLDER, type Holder, type HolderKind } from './holder';
import type { DesignBoxMm, FlatBackdrop, FlatDesign, FlatHanger, FlatPart, FlatRequest, FlatResult, FlatRole, FlatShapeId, FlatSymbolIn, FlatTextIn, FlatTileMesh, FlatWords, HolderPlace, WordsAt } from './flatTypes';

/** The loop: a Ø 4 eye with 3 mm of material round it, welded on the outline's top. */
export const LOOP = { eye: HOLDER.eye.default, bar: HOLDER.bar } as const;

/**
 * The spinner's numbers at a thickness: the shelf's, with the same eye as the loop. A coarse
 * build (values still moving) skips the first-layer chamfer: it is the bottom 0.3 mm, no preview
 * shows it, and it is most of the spinner's time (a 70 mm round: 0.27 s without it, 1–4 s with).
 * The file always comes from a full build.
 */
export const spinnerOptions = (thickness: number, resolution: 'coarse' | 'full' = 'full'): SpinnerOptions => ({
  thickness,
  gap: 0.4,
  ringWidth: 3,
  chamfer: resolution === 'coarse' ? 0 : 0.3,
  eye: LOOP.eye,
  eyeBar: LOOP.bar,
});

/** How far the details keep from the words: two nozzle lines of the base's colour between them. */
export const WORD_CLEAR = 0.8;

/** On a smooth backdrop the details give way to a patch of plain base this far round the words
 *  and symbols, mm, its dips between letters filled and its corners rounded by `PATCH_ROUND`. */
const PATCH = 2;
const PATCH_ROUND = 3;

/** How far the words keep from the outline's edge, mm. */
export const BOX_CLEAR = 1;

/** A void sits this far inside the base's edge, plus its own radius (at most 0.3). */
const VOID_CLEAR = 1.5 + 0.3;

const CHRISTMAS: readonly FlatShapeId[] = CHRISTMAS_SHAPES.map((c) => c.id);

/** A text box as shares of the outline's width and height, centred `dx`, `dy` off its middle. */
interface BoxShare {
  w: number;
  h: number;
  dx: number;
  dy: number;
}

/**
 * Which shelf blank each shape is, and where its words go. `own` takes the blank's text box;
 * the rest are boxes chosen here. Every box, the shelf's included, is then shrunk about its middle
 * until it is `BOX_CLEAR` inside the outline (`boxInside`). The Christmas tree's own box sits
 * across its top tiers, where the tree is narrower than the box, so it has one here in the bottom
 * tier. The snowflake has no room.
 */
const BLANK_OF: Record<Exclude<FlatShapeId, ChristmasShapeId>, { id: string; box: BoxShare | 'own' | null }> = {
  // Wide and low, its corners on the rim's inset: a long greeting is one or two wide lines.
  round: { id: 'ornament', box: { w: 0.95, h: 0.22, dx: 0, dy: 0 } },
  star: { id: 'ornament-star', box: { w: 0.46, h: 0.24, dx: 0, dy: 0.016 } },
  // Inside the scallops' valleys.
  scallop: { id: 'scallop-disc', box: { w: 0.76, h: 0.2, dx: 0, dy: 0 } },
  // Below the cleft, clear of the two sides running to the point.
  heart: { id: 'heart', box: { w: 0.56, h: 0.3, dx: 0, dy: 0.04 } },
  bauble: { id: 'bauble', box: 'own' },
  tree: { id: 'tree', box: { w: 0.42, h: 0.15, dx: 0, dy: -0.26 } },
  snowflake: { id: 'snowflake', box: null },
};

export interface FlatOutline {
  /** The ornament: one island when it prints, centred on its box, `size` mm tall. */
  outline: Shapes;
  /** Second-colour marks inside it (the Christmas shapes only). */
  details: Shapes;
  /** Where words fit, or null when the shape has no room for them. */
  textBox: Box | null;
  /** Where the words go: centred on the text box's middle, anywhere inside `region`, which is
   *  the outline `BOX_CLEAR` in (a blank: a round's greeting can use the whole disc) or, on a
   *  Christmas shape, the part of that inside its drawn box (a gift's words stay off its lid).
   *  Null when the shape has no room for words. */
  place: WordsPlace | null;
}

export interface WordsPlace {
  centre: Pt;
  region: Shapes;
}

/** The words' place for a text box on an outline: its middle, and where the letters may reach. */
function placeOf(wasm: any, outline: Shapes, box: Box | null, wholeShape: boolean): WordsPlace | null {
  if (!box) return null;
  const inset = offsetShapes(wasm, outline, -BOX_CLEAR);
  const region = wholeShape ? inset : intersectShapes(wasm, inset, [[rectRing(box.minX, box.minY, box.maxX, box.maxY)]]);
  return region.length ? { centre: [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2], region } : null;
}

/**
 * A shape's outline at `size` mm tall. The Christmas shapes are the shelf's as they come; a blank
 * is built at its defaults scaled to the size, with no hole, then opened as the Christmas core
 * opens its outlines (in by half a feature, out again), so nothing under two nozzle lines prints.
 */
export function flatOutline(wasm: any, shape: FlatShapeId, size: number): FlatOutline {
  if ((CHRISTMAS as readonly string[]).includes(shape)) {
    const c = buildChristmasShape(wasm, shape as ChristmasShapeId, size);
    return { outline: c.outline, details: c.details, textBox: c.textBox && boxInside(wasm, c.outline, c.textBox), place: placeOf(wasm, c.outline, c.textBox, false) };
  }
  const use = BLANK_OF[shape as Exclude<FlatShapeId, ChristmasShapeId>];
  const def = blankById(use.id);
  if (!def) throw new Error(`No blank "${use.id}" on the shelf`);
  const k = size / def.defaults.height;
  const p: BlankParams = { ...def.defaults, width: def.defaults.width * k, height: def.defaults.height * k, corner: def.defaults.corner * k, holeSide: 'none', holeDia: 0, pair: false };
  const raw = buildBlank(def, p);
  // A blank is not always exactly its height tall (a bauble's cap, a tree's apex boss): scaled
  // here so it is.
  const rb = bboxOf(raw);
  const s = size / (rb.maxY - rb.minY);
  const half = MIN_FEATURE / 2;
  const opened = withScope((keep) => {
    const cs = toCS(wasm, mapShapes(raw, ([x, y]) => [x * s, y * s]), keep);
    return fromCS(keep(keep(keep(cs.offset(-half, 'Round')).offset(half, 'Round')).simplify(1e-3)), keep);
  });
  const b = bboxOf(opened);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const outline = mapShapes(opened, ([x, y]) => [x - cx, y - cy]);
  let textBox: Box | null = null;
  if (use.box === 'own') {
    const t = textBoxOf(def, p);
    if (t) textBox = { minX: t.minX * s - cx, maxX: t.maxX * s - cx, minY: t.minY * s - cy, maxY: t.maxY * s - cy };
  } else if (use.box) {
    const W = b.maxX - b.minX;
    const H = b.maxY - b.minY;
    const mx = use.box.dx * W;
    const my = use.box.dy * H;
    textBox = { minX: mx - (use.box.w * W) / 2, maxX: mx + (use.box.w * W) / 2, minY: my - (use.box.h * H) / 2, maxY: my + (use.box.h * H) / 2 };
  }
  return { outline, details: [], textBox: textBox && boxInside(wasm, outline, textBox), place: placeOf(wasm, outline, textBox, true) };
}

/**
 * The box as it is, or shrunk about its middle to the largest that is `BOX_CLEAR` inside the
 * outline, so the letters never run to the rim: a box drawn for one size can reach the edge at
 * another (the bell's and the snowman's at 30 mm). Found by halving to 0.1 % of its size, since a
 * long greeting on a 70 mm round needs all of it. Null when no box is left.
 */
function boxInside(wasm: any, outline: Shapes, box: Box): Box | null {
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const hw = (box.maxX - box.minX) / 2;
  const hh = (box.maxY - box.minY) / 2;
  const at = (k: number): Box => ({ minX: cx - hw * k, maxX: cx + hw * k, minY: cy - hh * k, maxY: cy + hh * k });
  return withScope((keep) => {
    const inset = keep(toCS(wasm, outline, keep).offset(-BOX_CLEAR, 'Round'));
    const fits = (b: Box) => keep(toCS(wasm, [[rectRing(b.minX, b.minY, b.maxX, b.maxY)]], keep).subtract(inset)).area() < 1e-6;
    if (fits(box)) return box;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 10; i++) {
      const k = (lo + hi) / 2;
      if (fits(at(k))) lo = k;
      else hi = k;
    }
    return lo > 0 ? at(lo) : null;
  });
}

// ---- the words -------------------------------------------------------------------------------

export interface WordsFit {
  /** The letters in place in the box, or none (no words, no room, or refused). */
  shapes: Shapes;
  /** The capitals' height they got, mm, or null when there are none. */
  cap: number | null;
  diagnostics: Diagnostic[];
  notes: string[];
}

type Lines = FlatWords['lines'];

/** The lines with letters in them (a line of spaces prints nothing). */
const typedLines = (words: FlatWords | null): Lines => (words ? words.lines.filter((l) => l.islands.length) : []);

/** Each line's box at capitals `cap`, lines `lineSpacing` × cap apart, the block centred on
 *  `centre` and each line on its x. The boxes are the letters' own extents. */
function lineBoxes(lines: Lines, cap: number, lineSpacing: number, centre: Pt): Box[] {
  const pitch = lineSpacing * cap;
  const ascent = lines[0]!.metrics.ascent * cap;
  const block = ascent + (lines.length - 1) * pitch + lines[lines.length - 1]!.metrics.descent * cap;
  const top = centre[1] + block / 2;
  return lines.map((l, i) => {
    const baseline = top - ascent - i * pitch;
    const hw = (l.metrics.width * cap) / 2;
    return { minX: centre[0] - hw, maxX: centre[0] + hw, minY: baseline - l.metrics.descent * cap, maxY: baseline + l.metrics.ascent * cap };
  });
}

/** A box wholly inside `region`: its corners are inside, and no corner of the region pokes into
 *  it (an edge cannot cross it without one, or a box corner would be outside). */
function boxIn(region: Shapes, b: Box): boolean {
  const corners: Pt[] = [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]];
  if (!corners.every((c) => insideShapes(region, c))) return false;
  for (const island of region) for (const ring of island) for (const [x, y] of ring) if (x > b.minX && x < b.maxX && y > b.minY && y < b.maxY) return false;
  return true;
}

/** The largest capitals, up to `asked`, at which every line of `lines` is inside the place, mm:
 *  rounded down to a thousandth, so the letters are inside it, never on it. */
function capIn(lines: Lines, place: WordsPlace, asked: number, lineSpacing: number): number {
  const fits = (cap: number) => lineBoxes(lines, cap, lineSpacing, place.centre).every((b) => boxIn(place.region, b));
  if (fits(asked)) return asked;
  let lo = 0;
  let hi = asked;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo * 1000) / 1000;
}

/**
 * The words fitted to the shape, on the lines the customer typed: as big as asked, or as big as
 * its place allows. Lines stack `lineSpacing` × cap apart, each centred on the place's middle.
 * Under `minCap` the words are refused (`fitFlat` then grows the ornament or puts them on a plate).
 *
 * Placed (`placed`: the customer is moving them in the 2D view): never refused, never smaller than
 * `minCap`, and no "made smaller" note, since the size is the customer's from here.
 */
export function fitWords(words: FlatWords | null, place: WordsPlace | null, placed = false): WordsFit {
  const lines = typedLines(words);
  if (!words || !lines.length) return { shapes: [], cap: null, diagnostics: [], notes: [] };
  if (!place) {
    return { shapes: [], cap: null, diagnostics: [{ level: 'warning', code: 'flat-no-room', message: 'No room for words on this shape: they are left off' }], notes: [] };
  }
  const notes: string[] = [];
  const fitted = capIn(lines, place, words.cap, words.lineSpacing);
  const cap = placed ? Math.max(fitted, words.minCap) : fitted;
  if (!placed && cap < words.minCap - 1e-9) {
    return {
      shapes: [],
      cap: null,
      diagnostics: [{ level: 'error', code: 'flat-words', message: 'Too long for this size: shorten the line or make the ornament bigger', fix: 'Shorten the words, or make the ornament bigger.' }],
      notes: [],
    };
  }
  if (!placed && cap < words.cap - 1e-9) notes.push('Letters made smaller to fit');
  return { shapes: linesAt(words, cap, place.centre), cap, diagnostics: [], notes };
}

/** The typed lines at capitals `cap`, the block centred on `centre`. */
function linesAt(words: FlatWords, cap: number, centre: Pt): Shapes {
  const lines = typedLines(words);
  const k = cap / words.cap;
  const boxes = lineBoxes(lines, cap, words.lineSpacing, centre);
  return lines.flatMap((l, i) => {
    // The islands' baseline is y = 0; the box's bottom is the baseline less the descent.
    const baseline = boxes[i]!.minY + l.metrics.descent * cap;
    return mapShapes(l.islands, ([x, y]) => [x * k + centre[0], y * k + baseline]);
  });
}

/**
 * The details with room made round the words and symbols, then opened, so no sliver under two
 * lines is left: a moat of `WORD_CLEAR` round each (the pattern runs up to them), or on a smooth
 * backdrop a rounded patch of plain base round them all, or the plates (`flatPlates`), the moat
 * kept round anything a plate does not reach. A hole's border (`keepOff`) is cleared too. Nothing
 * raised and nothing to keep off: the details as they are.
 */
function clearOf(wasm: any, details: Shapes, raised: Shapes, keepOff: Shapes, backdrop: FlatBackdrop, plates: Shapes = []): Shapes {
  if (!details.length || (!raised.length && !keepOff.length)) return details;
  return withScope((keep) => {
    let cut = toCS(wasm, details, keep);
    if (raised.length) {
      const r = toCS(wasm, raised, keep);
      const moat = backdrop === 'flat'
        ? keep(keep(keep(keep(r.offset(PATCH + PATCH_ROUND, 'Round')).simplify(1e-3)).offset(-PATCH_ROUND, 'Round')).simplify(1e-3))
        : backdrop === 'plate' && plates.length
          ? keep(keep(r.offset(WORD_CLEAR, 'Round')).add(toCS(wasm, plates, keep)))
          : keep(r.offset(WORD_CLEAR, 'Round'));
      cut = keep(cut.subtract(moat));
    }
    if (keepOff.length) cut = keep(cut.subtract(toCS(wasm, keepOff, keep)));
    return fromCS(openWithin(cut, keep), keep);
  });
}

/** A cross-section opened by half a nozzle line from either side, so nothing under two lines is
 *  left: with fine round joins, and kept inside what it was, so no corner stands past its own
 *  edge (the default joins put one up to 0.12 mm out). */
function openWithin(cs: any, keep: Keep): any {
  const half = MIN_FEATURE / 2;
  const o = keep(keep(cs.offset(-half, 'Round', 2, 32)).offset(half, 'Round', 2, 32));
  return keep(keep(o.intersect(cs)).simplify(1e-3));
}

/** Raised shapes kept out of a hole's border and opened again, so the cut leaves no sliver. */
function keepClearOf(wasm: any, shapes: Shapes, keepOff: Shapes): Shapes {
  if (!shapes.length || !keepOff.length) return shapes;
  return withScope((keep) => {
    const cut = keep(toCS(wasm, shapes, keep).subtract(toCS(wasm, keepOff, keep)));
    return fromCS(openWithin(cut, keep), keep);
  });
}

// ---- the loop --------------------------------------------------------------------------------

/** Each island's outline first: `edgePoint` reads an island's first ring as its outline, and
 *  manifold hands rings back in no fixed order. */
function outlineFirst(shapes: Shapes): Shapes {
  return shapes.map((island) => {
    let at = 0;
    island.forEach((r, i) => {
      if (Math.abs(signedArea(r)) > Math.abs(signedArea(island[at]!))) at = i;
    });
    return [island[at]!, ...island.filter((_, i) => i !== at)];
  });
}

/** The holder a request asks for on an outline: its kind, its eye, where the customer moved it,
 *  and where the design's own hole is (the Hole rests there). */
export function holderFor(wasm: any, outline: Shapes, hanger: Exclude<FlatHanger, 'spinner'>, place?: HolderPlace, own?: Pt | null): Holder {
  return applyHolder(wasm, outlineFirst(outline), { kind: hanger as HolderKind, eye: place?.eye ?? HOLDER.eye.default, along: place?.along ?? 0, moved: place?.moved, own });
}

/** Whether the customer has moved the holder from where it rests. */
export const holderMoved = (place?: HolderPlace): boolean => !!place?.moved && Math.hypot(place.moved[0], place.moved[1]) >= 0.05;

/** The holder as the 2D view moves it (`FlatDesign.holder`): the outline it is applied to, its
 *  kind and eye, where the eye rests and where it is. */
export function holderDesign(outline: Shapes, hanger: Exclude<FlatHanger, 'spinner'>, holder: Holder): NonNullable<FlatDesign['holder']> {
  return { outline: outlineFirst(outline), kind: hanger as HolderKind, eye: 2 * holder.eyeR, rest: holder.rest, at: holder.eye };
}

/** The outline with the loop welded on at its hanging point and its eye cut. */
export function withLoop(wasm: any, outline: Shapes): Shapes {
  return holderFor(wasm, outline, 'loop').footprint;
}

// ---- measuring -------------------------------------------------------------------------------

/** Net area of islands, mm²: each island's largest ring less its holes. */
function areaOf(shapes: Shapes): number {
  let sum = 0;
  for (const island of shapes) {
    const a = island.map((r) => Math.abs(signedArea(r)));
    const outer = Math.max(...a);
    sum += outer - (a.reduce((s, v) => s + v, 0) - outer);
  }
  return sum;
}

const perimeterOf = (shapes: Shapes): number => shapes.reduce((s, island) => s + island.reduce((t, r) => t + ringLength(r, true), 0), 0);

// ---- the provenance mark ---------------------------------------------------------------------

/**
 * The provenance voids (invariant 2), as one solid to cut, or null. Small spheres from each seed
 * round the point deepest inside `footprint` (its pole: never in a window), at mid-thickness, each
 * kept only where it is `VOID_CLEAR` inside the edge and clear of the others, so every one is its
 * own buried cavity. The hanger's seed takes a band further out than the body's. Fewer than asked
 * is fine; an empty seed buries none.
 */
function provenanceVoids(wasm: any, keep: Keep, footprint: Shapes, seeds: { body: string; hanger: string }, thickness: number): any {
  if ((!seeds.body && !seeds.hanger) || !footprint.length) return null;
  const main = outlineFirst(footprint).reduce((a, b) => (areaOf([b]) > areaOf([a]) ? b : a));
  const pole = poleOf(main[0]!, 0.5, main.slice(1));
  const room = pole.radius - VOID_CLEAR;
  if (room <= 0) return null;
  const inset = offsetShapes(wasm, footprint, -VOID_CLEAR);
  const z: PolarSpec['z'] = [thickness / 2 - 0.1, 0.2];
  const d: PolarSpec['d'] = [0.4, 0.2];
  const kept: { at: Pt; z: number; d: number }[] = [];
  const take = (seed: string, spec: PolarSpec) => {
    for (const v of polarVoids(seed, spec)) {
      const a = (v.thetaDeg * Math.PI) / 180;
      const at: Pt = [pole.at[0] + v.r * Math.cos(a), pole.at[1] + v.r * Math.sin(a)];
      if (!insideShapes(inset, at)) continue;
      if (kept.some((o) => Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) < (o.d + v.d) / 2 + 0.4)) continue;
      kept.push({ at, z: v.z, d: v.d });
    }
  };
  take(seeds.body, { count: 6, minGapDeg: 40, r: [0.15 * room, 0.25 * room], z, d });
  take(seeds.hanger, { count: 4, minGapDeg: 60, r: [0.55 * room, 0.35 * room], z, d });
  let all: any = null;
  for (const v of kept) {
    const s = keep(keep(wasm.Manifold.sphere(v.d / 2, 12)).translate([v.at[0], v.at[1], v.z]));
    all = all ? keep(all.add(s)) : s;
  }
  return all;
}

// ---- the piece -------------------------------------------------------------------------------

/** A raised role before it is grouped by colour. */
export interface Raised {
  role: FlatRole;
  name: string;
  colour: string;
  shapes: Shapes;
  /** Drawn to the outline's edge (the tree's star): on a spinner it gives way to the sweep by
   *  the fraction of a millimetre that keeps it off the ring, where words would be refused. */
  toEdge?: boolean;
}

export type PieceRequest = Pick<FlatRequest, 'thickness' | 'hanger' | 'holder' | 'raise' | 'seeds' | 'resolution'>;

/**
 * Where a raised part may reach on a spinner: inside the ornament's swept outline when it stands
 * `h` from the mid-plane, |x| ≤ √(S(y)² − h²) for the sweep's half-width S. Each corner of the
 * sweep mapped so; the true edge between two corners bulges outward of that chord, so the ring
 * is on the safe side.
 */
function spinRoom(swept: Ring, h: number): Ring {
  return swept.map(([x, y]) => [Math.sign(x) * Math.sqrt(Math.max(0, x * x - h * h)), y] as Pt);
}

/** How much of a shape's height one of the spinner's pivot pads may fill outside it before the
 *  shape stops being itself: the notch between a star's lower points (about 15 %) and a heart's
 *  cleft (about 20 %) are filled; a candy cane's open hook (over 80 %) is not. */
const MAX_BRIDGE = 0.4;

/**
 * Whether the spinner's body (the outline with its pivot pads) fills open air over more than
 * `MAX_BRIDGE` of the outline's height. The pads run along the turning axis from each pole to
 * where the axis first meets the shape, so a shape whose axis crosses its own opening (a candy
 * cane's hook) gets a bar from the hook to the foot. The difference is first shrunk by 1 mm: the
 * booleans' rounding leaves hairlines all along the outline, and a pad is 7 mm wide.
 */
function bridgesAir(wasm: any, body: Shapes, outline: Shapes): boolean {
  const added = offsetShapes(wasm, subtractShapes(wasm, body, outline), -1);
  const o = bboxOf(outline);
  // Each pad on its own: a star has one in its lower notch and two slivers beside its tip.
  return added.some((island) => {
    const a = bboxOf([island]);
    return a.maxY - a.minY + 2 > MAX_BRIDGE * (o.maxY - o.minY);
  });
}

/**
 * The printed piece from an outline and its raised roles, for the flat ornament, the tree and any
 * other flat design alike: the holder (loop, tab or hole: `req.hanger`, `req.holder`) or the
 * spinner, the voids, one part per colour. Raised roles give way round a hole's border. A caller
 * that needed the holder first (to fit words round a hole) passes it as `holder`. Problems are
 * added to `diagnostics`.
 */
export function buildPiece(
  wasm: any,
  req: PieceRequest,
  outline: Shapes,
  raisedRoles: Raised[],
  base: { name: string; colour: string },
  diagnostics: Diagnostic[],
  holder?: Holder | null,
): Pick<FlatResult, 'parts' | 'width' | 'height' | 'layers'> {
  const T = req.thickness;
  let footprint = outline;
  let spinner: Spinner | null = null;
  let shift = 0;
  let keepOff: Shapes = [];
  if (req.hanger !== 'spinner') {
    const h = holder ?? holderFor(wasm, outline, req.hanger, req.holder);
    footprint = h.footprint;
    keepOff = h.keepOff;
    if (footprint.length !== 1 && !diagnostics.some((d) => d.code === 'flat-shape')) diagnostics.push({ level: 'error', code: 'flat-shape', message: 'Too small for this shape: make it bigger' });
  } else {
    try {
      spinner = buildSpinner(wasm, outline, spinnerOptions(T, req.resolution));
      shift = spinner.shiftX;
      footprint = spinner.body;
    } catch {
      diagnostics.push({ level: 'error', code: 'flat-spin', message: 'This shape cannot spin: choose the Loop' });
    }
  }
  const moved = (s: Shapes): Shapes => (shift ? mapShapes(s, ([x, y]) => [x + shift, y]) : s);
  if (spinner && bridgesAir(wasm, spinner.body, moved(outline))) {
    diagnostics.push({ level: 'error', code: 'flat-spin', message: 'This shape cannot spin: choose the Loop' });
  }
  const room = spinner ? spinRoom(spinner.swept, T / 2 + req.raise) : null;
  const raised = raisedRoles
    .filter((r) => r.shapes.length)
    .map((r) => ({ ...r, shapes: room && r.toEdge ? intersectShapes(wasm, moved(r.shapes), [[room]]) : keepClearOf(wasm, moved(r.shapes), keepOff) }))
    .filter((r) => r.shapes.length);
  const allRaised = raised.length ? unionShapes(wasm, raised.flatMap((r) => r.shapes)) : [];

  // Turning, a raised part `raise` above the face reaches T/2 + raise from the mid-plane the
  // ornament turns about: its swept outline must stay inside the ornament's own, or it hits the ring.
  if (spinner && allRaised.length) {
    const reach = sweptHull(allRaised, T + 2 * req.raise);
    if (areaOf(subtractShapes(wasm, [[reach]], [[spinner.swept]])) > 0.01) {
      diagnostics.push({ level: 'error', code: 'flat-spin', message: 'Words too close to the edge to spin: make the ornament bigger, or choose the Loop' });
    }
  }

  // Same colour, one part, named after its first role; the base's colour is the base's own.
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const groups: Raised[] = [];
  const intoBase: Shapes = [];
  for (const r of raised) {
    if (same(r.colour, base.colour)) intoBase.push(...r.shapes);
    else {
      const g = groups.find((x) => same(x.colour, r.colour));
      if (g) g.shapes = [...g.shapes, ...r.shapes];
      else groups.push({ ...r });
    }
  }

  const parts: FlatPart[] = withScope((keep) => {
    const slab = (shapes: Shapes, h: number, z0: number) => {
      const s = keep(extrude(wasm, toCS(wasm, shapes, keep), h));
      return z0 ? keep(s.translate([0, 0, z0])) : s;
    };
    let solid = spinner ? keep(solidFromMesh(wasm, spinner.ornament)) : slab(footprint, T, 0);
    const voids = provenanceVoids(wasm, keep, footprint, req.seeds, T);
    if (voids) solid = keep(solid.subtract(voids));
    if (intoBase.length) solid = keep(solid.add(slab(intoBase, req.raise, T)));
    const out: FlatPart[] = [{ role: 'base', name: base.name, colour: base.colour, mesh: meshOut(solid) }];
    if (spinner) out.push({ role: 'ring', name: 'Ring', colour: base.colour, mesh: meshOut(keep(solidFromMesh(wasm, spinner.ring))) });
    for (const g of groups) out.push({ role: g.role, name: g.name, colour: g.colour, mesh: meshOut(slab(g.shapes, req.raise, T)) });
    return out;
  });

  const printed = spinner ? [...spinner.body, ...spinner.ring2d] : footprint;
  const b = bboxOf(printed);
  return {
    parts,
    width: b.maxX - b.minX,
    height: b.maxY - b.minY,
    layers: {
      baseArea: areaOf(footprint) + (spinner ? areaOf(spinner.ring2d) : 0),
      basePerimeter: perimeterOf(footprint) + (spinner ? perimeterOf(spinner.ring2d) : 0),
      raisedArea: areaOf(allRaised),
      raisedPerimeter: perimeterOf(allRaised),
    },
  };
}

// ---- placed words and symbols -----------------------------------------------------------------

/** Area of `a` outside `b`, mm². */
const areaOutside = (wasm: any, a: Shapes, b: Shapes): number => (a.length ? areaOf(subtractShapes(wasm, a, b)) : 0);

/** A box round shapes, mm, not turned. */
function boxOf(shapes: Shapes): DesignBoxMm {
  const b = bboxOf(shapes);
  return { cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, w: b.maxX - b.minX, h: b.maxY - b.minY, rotation: 0 };
}

/** Shapes moved so `box`'s middle is at the origin, scaled by `k`. */
const centred = (shapes: Shapes, box: DesignBoxMm, k: number): Shapes => mapShapes(shapes, ([x, y]) => [(x - box.cx) * k, (y - box.cy) * k]);

/** Under half a nozzle line from either side, or a speck: nothing a printer lays down. */
const opened = (wasm: any, shapes: Shapes): Shapes => {
  if (!shapes.length) return shapes;
  return withScope((keep) => fromCS(openWithin(toCS(wasm, shapes, keep), keep), keep));
};

export interface PlacedSymbol {
  id: string;
  /** In its own frame, at its size, not turned. */
  local: Shapes;
  box: DesignBoxMm;
  /** As it prints: placed, cleared and clipped. */
  shapes: Shapes;
  /** Your logo's lines too thin to print were thickened (`thickenThinLines`). */
  thickened?: boolean;
}

/**
 * Each symbol sized (`size` mm tall), turned and placed, then held to what prints: opened so no
 * stroke is under two lines, kept `BOX_CLEAR` inside the outline, clear of the words by the
 * details' moat and out of a hole's border. Whatever is cut off is said, once a kind. `words` is
 * whatever the symbols give way to, and `what` its name in those lines (the Family ring's symbols
 * give way to its frame and name: 'the names').
 */
export function placeSymbols(wasm: any, symbols: FlatSymbolIn[], inset: Shapes, words: Shapes, keepOff: Shapes, diagnostics: Diagnostic[], what = 'the words'): PlacedSymbol[] {
  const said = new Set<string>();
  const say = (code: string, message: string, fix: string) => {
    if (said.has(code)) return;
    said.add(code);
    diagnostics.push({ level: 'warning', code, message, fix });
  };
  const wordsMoat = words.length ? offsetShapes(wasm, words, WORD_CLEAR) : [];
  return symbols.map((s) => {
    const own = boxOf(s.shapes);
    const k = own.h > 0 ? s.size / own.h : 0;
    // Your logo's parts too close for a nozzle line between them are joined first, and its lines
    // too thin to print thickened.
    const thick = s.gap && k > 0 ? thickenThinLines(wasm, closeGaps(wasm, centred(s.shapes, own, k), s.gap), MIN_FEATURE) : null;
    const local = thick ? thick.islands : centred(s.shapes, own, k);
    const box: DesignBoxMm = { cx: s.x, cy: s.y, w: own.w * k, h: s.size, rotation: s.rotate };
    const placed = k > 0 ? placeShapes(local, s.x, s.y, s.rotate) : [];
    const area = areaOf(placed);
    let shapes = opened(wasm, placed);
    if (area > 0 && areaOf(shapes) < 0.8 * area) say('flat-symbol-thin', 'A symbol is too small for some of its lines to print', 'Make it bigger.');
    if (areaOutside(wasm, shapes, inset) > 0.05) {
      shapes = intersectShapes(wasm, shapes, inset);
      say('flat-symbol-edge', 'A symbol runs off the edge: the part outside is left off', 'Drag it onto the ornament, or make it smaller.');
    }
    const clear = [...wordsMoat, ...keepOff];
    if (shapes.length && clear.length) {
      const cut = subtractShapes(wasm, shapes, clear);
      if (areaOf(shapes) - areaOf(cut) > 0.05) {
        if (wordsMoat.length && areaOutside(wasm, shapes, wordsMoat) < areaOf(shapes) - 0.05) say('flat-symbol-words', `A symbol overlaps ${what}: it gives way to them`, `Drag it clear of ${what}.`);
        else say('flat-symbol-hole', 'A symbol is on the hanging hole: it gives way to it', 'Drag it clear of the hole.');
      }
      shapes = opened(wasm, cut);
    }
    return { id: s.id, local, box, shapes, ...(thick?.thickened ? { thickened: true } : {}) };
  });
}

interface PlacedText {
  index: number;
  /** In its own frame (its letters' box centred on 0, 0), not turned. */
  local: Shapes;
  box: DesignBoxMm;
  cap: number;
  minCap: number;
  /** As it prints: placed, clipped and cleared. */
  shapes: Shapes;
}

/**
 * Each added text where the customer put it: its letters' box centred on (x, y), turned, then held
 * to what prints. Under the face's least capitals, off the edge or over a hole's border it blocks
 * the file, as placed words do (cut to the outline `BOX_CLEAR` in, and out of the border, all the
 * same). On the words, or on a text added before it, it gives way by the details' moat and says
 * so, as a symbol does, so two texts never run into one blob. Each problem names its text.
 */
function placeTexts(wasm: any, texts: FlatTextIn[], inset: Shapes, words: Shapes, keepOff: Shapes, diagnostics: Diagnostic[]): PlacedText[] {
  const out: PlacedText[] = [];
  for (const t of texts) {
    if (!t.line.islands.length) continue;
    const name = `Text ${t.index + 1}`;
    const own = boxOf(t.line.islands);
    const local = centred(t.line.islands, own, 1);
    const box: DesignBoxMm = { cx: t.x, cy: t.y, w: own.w, h: own.h, rotation: t.rotate };
    let shapes = placeShapes(local, t.x, t.y, t.rotate);
    if (t.cap < t.minCap - 1e-6) {
      diagnostics.push({ level: 'error', code: 'flat-text-small', message: `${name} is too small to print`, fix: `Make it at least ${(Math.ceil(t.minCap * 10) / 10).toFixed(1)} mm.` });
    }
    if (areaOutside(wasm, shapes, inset) > 0.05) {
      diagnostics.push({ level: 'error', code: 'flat-text-edge', message: `${name} runs off the edge`, fix: 'Drag it back onto the ornament, or make it smaller.' });
      shapes = intersectShapes(wasm, shapes, inset);
    }
    if (keepOff.length && shapes.length && areaOf(intersectShapes(wasm, shapes, keepOff)) > 0.05) {
      diagnostics.push({ level: 'error', code: 'flat-text-hole', message: `${name} runs over the hanging hole`, fix: 'Drag it clear of the hole.' });
    }
    // The words first, then the texts added before this one.
    const before = out.flatMap((p) => p.shapes);
    for (const [others, what, them] of [[words, 'the words', 'them'], [before, 'another text', 'it']] as const) {
      if (!shapes.length || !others.length) continue;
      const cut = subtractShapes(wasm, shapes, offsetShapes(wasm, others, WORD_CLEAR));
      if (areaOf(shapes) - areaOf(cut) <= 0.05) continue;
      diagnostics.push({ level: 'warning', code: 'flat-text-overlap', message: `${name} overlaps ${what}: it gives way to ${them}`, fix: 'Drag it clear.' });
      shapes = opened(wasm, cut);
    }
    out.push({ index: t.index, local, box, cap: t.cap, minCap: t.minCap, shapes });
  }
  return out;
}

/** The words block moved where the customer put it: scaled about its middle, turned, moved. */
function placeWords(shapes: Shapes, fitted: DesignBoxMm, at: WordsAt): { local: Shapes; box: DesignBoxMm; shapes: Shapes } {
  const local = centred(shapes, fitted, at.scale);
  return {
    local,
    box: { cx: at.x, cy: at.y, w: fitted.w * at.scale, h: fitted.h * at.scale, rotation: at.rotate },
    shapes: placeShapes(local, at.x, at.y, at.rotate),
  };
}

/**
 * The words fitted clear of a hole's border: in their place with the border taken out, or in what
 * is left of the place on the far side of the hole, centred there, whichever gives the bigger
 * letters (a heart's hole sits in the top of its words' box).
 */
function fitAround(wasm: any, words: FlatWords | null, place: WordsPlace | null, keepOff: Shapes): WordsFit {
  if (!place || !keepOff.length) return fitWords(words, place);
  const clear = offsetShapes(wasm, keepOff, WORD_CLEAR);
  const k = bboxOf(clear);
  const r = bboxOf(place.region);
  if (k.maxX <= r.minX || k.minX >= r.maxX || k.maxY <= r.minY || k.minY >= r.maxY) return fitWords(words, place);
  const inPlace = fitWords(words, { ...place, region: subtractShapes(wasm, place.region, clear) });
  // The far side: the region's box cut at the hole, on the side the hole is on.
  const [cx, cy] = place.centre;
  const dx = (k.minX + k.maxX) / 2 - cx;
  const dy = (k.minY + k.maxY) / 2 - cy;
  const b = { ...r };
  if (Math.abs(dy) >= Math.abs(dx)) {
    if (dy > 0) b.maxY = Math.min(b.maxY, k.minY);
    else b.minY = Math.max(b.minY, k.maxY);
  } else if (dx > 0) b.maxX = Math.min(b.maxX, k.minX);
  else b.minX = Math.max(b.minX, k.maxX);
  if (b.maxX - b.minX < 1 || b.maxY - b.minY < 1) return inPlace;
  const region = subtractShapes(wasm, intersectShapes(wasm, place.region, [[rectRing(b.minX, b.minY, b.maxX, b.maxY)]]), clear);
  const centre: Pt = Math.abs(dy) >= Math.abs(dx) ? [cx, (b.minY + b.maxY) / 2] : [(b.minX + b.maxX) / 2, cy];
  const farSide = fitWords(words, { centre, region });
  const best = (farSide.cap ?? -1) > (inPlace.cap ?? -1) + 1e-6 ? farSide : inPlace;
  // Refused only because of the hole: said so, with the way out.
  if (best.cap === null && best.diagnostics.some((d) => d.code === 'flat-words') && fitWords(words, place).cap !== null) {
    return { ...best, diagnostics: [{ level: 'error', code: 'flat-words', message: 'No room for the words beside the hole', fix: 'Choose the Loop or the Tab, or shorten the words.' }] };
  }
  return best;
}

/** A place with no bounds, for words placed on a shape the engine finds no room on. */
const ANYWHERE: WordsPlace = { centre: [0, 0], region: [[rectRing(-1e4, -1e4, 1e4, 1e4)]] };

// ---- too long: the ornament makes room by itself ---------------------------------------------

/**
 * How big the words' own plate may get on an ornament: across, as wide as the ornament or 0.9 of
 * its height, whichever is more (a name across a narrow snowman, like a banner); up, half its
 * height.
 */
const PLATE_REACH = { across: 0.9, tall: 0.5 } as const;

/** The words, where they fit and what the engine did to make them fit. */
export interface FlatFit {
  /** The outline's height as built: the size asked, or more when the words needed it, mm. */
  size: number;
  shape: FlatOutline;
  /** The holder on the plain outline at that size (null on a spinner). */
  holder: Holder | null;
  /** The words fitted (in the shape's place or on their plate), or refused. */
  fit: WordsFit;
  /** The words' own plate, joined to the shape, when the shape has no room for them; else empty. */
  plate: Shapes;
}

/** The words at the least capitals they may print: every way of fitting them asks this first. */
const leastOf = (words: FlatWords): FlatWords => ({ ...words, minCap: 0 });

/**
 * The flat ornament's words made to fit, whatever was typed, in this order (Ian, fixes 1):
 *
 *   1. the letters shrink, down to the least that prints (`fitWords`);
 *   2. the ornament grows, up to `req.maxSize`: the least whole millimetre at which they fit;
 *   3. the words go on a plate of their own on top of the shape, joined to it (round 4's Plate),
 *      at the size asked, or as much bigger as the plate needs;
 *   4. only then refused, with what to shorten.
 *
 * The customer's Size stays theirs: the engine's size comes back in `size`, and a note says so.
 * Words the customer has placed are fitted here as if they had not been, so the ornament keeps the
 * size and the plate it had when they started moving them.
 */
export function fitFlat(wasm: any, req: FlatRequest): FlatFit {
  const words = req.words;
  // A hole's border shapes where the words go, and so does a loop or a tab moved onto the face; one
  // at rest does not, so it waits for the size the words settle on.
  const holderAt = (outline: Shapes) => (req.hanger === 'spinner' ? null : holderFor(wasm, outline, req.hanger, req.holder));
  const at = (size: number) => {
    const shape = flatOutline(wasm, req.shape, size);
    const holder = req.hanger === 'hole' || holderMoved(req.holder) ? holderAt(shape.outline) : null;
    const loose = words ? fitAround(wasm, leastOf(words), shape.place, holder?.keepOff ?? []) : null;
    return { size, shape, holder, cap: loose?.cap ?? 0 };
  };
  type At = ReturnType<typeof at>;
  const finish = (r: At, fit: WordsFit, plate: Shapes = []): FlatFit => {
    const holder = r.holder ?? holderAt(r.shape.outline);
    const notes = r.size > req.size + 1e-9 ? [`Made ${Math.round(r.size)} mm tall to fit the words`, ...fit.notes.filter((n) => n !== 'Letters made smaller to fit')] : fit.notes;
    return { size: r.size, shape: r.shape, holder, fit: { ...fit, notes }, plate };
  };
  const inPlace = (r: At) => fitAround(wasm, words, r.shape.place, r.holder?.keepOff ?? []);

  const first = at(req.size);
  const asked = inPlace(first);
  if (!words || req.hanger === 'spinner' || asked.cap !== null || !asked.diagnostics.length) return finish(first, asked);
  const least = words.minCap;
  const max = Math.max(req.size, req.maxSize ?? req.size);

  // 2. Grown: the caps grow about in step with the size, so each try aims where the line through
  // the last two crosses the least cap.
  if (max > req.size + 0.5) {
    const top = at(max);
    if (top.cap >= least - 1e-9) {
      let lo = first;
      let hi = top;
      for (let i = 0; i < 12 && hi.size - lo.size > 1; i++) {
        const aim = lo.size + ((least - lo.cap) * (hi.size - lo.size)) / Math.max(1e-6, hi.cap - lo.cap);
        const r = at(Math.min(hi.size - 1, Math.max(lo.size + 1, Math.ceil(aim - 1e-6))));
        if (r.cap >= least - 1e-9) hi = r;
        else lo = r;
      }
      return finish(hi, inPlace(hi));
    }
  }

  // 3. On a plate: at the size asked if it has room, or grown until it does.
  const reachOf = (shape: FlatOutline) => {
    const b = bboxOf(shape.outline);
    const W = b.maxX - b.minX;
    const H = b.maxY - b.minY;
    return { across: Math.max(W, PLATE_REACH.across * H), tall: PLATE_REACH.tall * H };
  };
  const plated = onPlate(wasm, req, words, first.shape, holderAt(first.shape.outline), reachOf(first.shape));
  if (plated) return finish(first, plated.fit, plated.plate);
  // The plate's reach grows in step with the outline, so the size it needs is a ratio away; a
  // millimetre or two more covers the outline's rounding.
  const need = plateNeed(words, req);
  const reach = reachOf(first.shape);
  const from = Math.max(req.size + 1, Math.ceil(req.size * Math.max(need.across / reach.across, need.tall / reach.tall) - 1e-6));
  for (let size = from; size <= Math.min(max, from + 3); size++) {
    const r = at(size);
    const p = onPlate(wasm, req, words, r.shape, r.holder ?? holderAt(r.shape.outline), reachOf(r.shape));
    if (p) return finish(r, p.fit, p.plate);
  }

  // 4. Nothing fits.
  return finish(first, {
    shapes: [],
    cap: null,
    diagnostics: [{ level: 'error', code: 'flat-words', message: TOO_LONG, fix: 'Shorten the longest line, or break it onto two.' }],
    notes: [],
  });
}

/** What the engine says when nothing fits, even on a plate at the largest size. */
export const TOO_LONG = 'Too long to fit, even on a plate: shorten the words';

/** The block of words at 1 mm capitals: its widest line and its height, mm. */
function blockOf(words: FlatWords): { w: number; h: number } {
  const lines = typedLines(words);
  const boxes = lineBoxes(lines, 1, words.lineSpacing, [0, 0]);
  return { w: Math.max(...boxes.map((b) => b.maxX - b.minX)), h: Math.max(...boxes.map((b) => b.maxY)) - Math.min(...boxes.map((b) => b.minY)) };
}

/** How big a plate the words need at their least capitals, mm. */
function plateNeed(words: FlatWords, req: FlatRequest): { across: number; tall: number } {
  const m = cleanPlate(req.plate ?? { margin: PLATE.marginDefault, corners: PLATE.cornersDefault }).margin;
  const b = blockOf(words);
  return { across: b.w * words.minCap + 2 * m, tall: b.h * words.minCap + 2 * m };
}

/**
 * The words on a plate of their own, on top of the shape and joined to it: as big as asked, or as
 * the plate's reach allows (`PLATE_REACH`), centred where the shape's words go (its middle when it
 * has no place for them), held under a hole's border, and moved to the shape's deepest point if it
 * would not touch the shape there. Null when the letters would be under the least that prints.
 */
function onPlate(wasm: any, req: FlatRequest, words: FlatWords, shape: FlatOutline, holder: Holder | null, reach: { across: number; tall: number }): { fit: WordsFit; plate: Shapes } | null {
  const m = cleanPlate(req.plate ?? { margin: PLATE.marginDefault, corners: PLATE.cornersDefault }).margin;
  const b = blockOf(words);
  const cap = Math.min(words.cap, (reach.across - 2 * m) / b.w, (reach.tall - 2 * m) / b.h);
  if (cap < words.minCap - 1e-9) return null;
  const half = (b.h * cap) / 2 + m;
  const o = bboxOf(shape.outline);
  // Under a hole's border (one in the top half: a holder moved low is cleared by the words' own
  // check), and inside the outline's height.
  const high = holder && holder.keepOff.length && holder.eye[1] > (o.minY + o.maxY) / 2;
  const top = Math.min(o.maxY, high ? holder.eye[1] - holder.eyeR - HOLDER.border - WORD_CLEAR : Infinity);
  const centreAt = (c: Pt): Pt => [c[0], Math.max(o.minY + half, Math.min(top - half, c[1]))];
  const tryAt = (c: Pt) => {
    const shapes = linesAt(words, cap, centreAt(c));
    const plate = flatPlates([{ shapes, turn: 0 }], req.plate);
    const joined = unionShapes(wasm, [...shape.outline, ...plate]).length === 1;
    return joined ? { fit: { shapes, cap, diagnostics: [], notes: ['Words put on a plate to fit'] }, plate } : null;
  };
  const main = outlineFirst(shape.outline).reduce((a, c) => (areaOf([c]) > areaOf([a]) ? c : a));
  return tryAt(shape.place?.centre ?? [(o.minX + o.maxX) / 2, (o.minY + o.maxY) / 2]) ?? tryAt(poleOf(main[0]!, 0.5, main.slice(1)).at);
}

/** The flat ornament: its outline, its words, symbols and details, its holder or ring. */
export function buildFlat(wasm: any, req: FlatRequest): FlatResult {
  const t0 = performance.now();
  const diagnostics: Diagnostic[] = [];
  // The size, the holder and the words' place, made to fit whatever was typed (`fitFlat`). The
  // holder comes first: the words fit round a hole.
  const sized = fitFlat(wasm, req);
  const shape = sized.shape;
  if (shape.outline.length !== 1) diagnostics.push({ level: 'error', code: 'flat-shape', message: 'Too small for this shape: make it bigger' });
  const holder = sized.holder;
  const keepOff = holder?.keepOff ?? [];
  const at = req.wordsAt ?? null;
  const onPlate = sized.plate.length > 0;
  // Placed words start from the block the engine fitted, on its plate if it gave them one.
  const fit = at && !onPlate ? fitWords(req.words, shape.place ?? ANYWHERE, true) : sized.fit;
  diagnostics.push(...fit.diagnostics);

  // The words, where the engine put them or the customer did.
  let words = fit.shapes;
  let cap = fit.cap;
  let wordsDesign: FlatDesign['words'] = null;
  if (words.length && cap !== null && req.words && at) {
    const fitted = boxOf(words);
    const p = placeWords(words, fitted, at);
    cap *= at.scale;
    words = p.shapes;
    wordsDesign = { shapes: p.local, box: p.box, fitted, cap: fit.cap!, minCap: req.words.minCap, placed: true };
  } else if (words.length && cap !== null && req.words) {
    const fitted = boxOf(words);
    wordsDesign = { shapes: centred(words, fitted, 1), box: fitted, fitted, cap, minCap: req.words.minCap, placed: false };
  }
  // The words' own plate goes where they go; the ornament is the outline and it, as one.
  const plate = !onPlate ? [] : at && wordsDesign ? flatPlates([{ shapes: words, turn: wordsDesign.box.rotation }], req.plate) : sized.plate;
  const body = plate.length ? unionShapes(wasm, [...shape.outline, ...plate]) : shape.outline;
  if (plate.length && body.length !== 1) diagnostics.push({ level: 'error', code: 'flat-shape', message: 'The words’ plate has come off the ornament', fix: 'Drag the words back onto it.' });
  const inset = offsetShapes(wasm, body, -BOX_CLEAR);

  if (wordsDesign?.placed && req.words) {
    if (cap !== null && cap < req.words.minCap - 1e-6) {
      diagnostics.push({ level: 'error', code: 'flat-words', message: 'The words are too small to print', fix: 'Make them bigger.' });
    }
    if (areaOutside(wasm, words, inset) > 0.05) {
      diagnostics.push({ level: 'error', code: 'flat-words-edge', message: 'The words run off the edge', fix: 'Drag them back onto the ornament, or make them smaller.' });
      words = intersectShapes(wasm, words, inset);
    }
    if (keepOff.length && areaOf(intersectShapes(wasm, words, keepOff)) > 0.05) {
      diagnostics.push({ level: 'error', code: 'flat-words-hole', message: 'The words run over the hanging hole', fix: 'Drag them clear of the hole.' });
    }
  }

  // The texts the customer added give way to the words; the symbols to both.
  const texts = placeTexts(wasm, req.texts ?? [], inset, words, keepOff, diagnostics);
  const textShapes = texts.flatMap((t) => t.shapes);
  const symbols = placeSymbols(wasm, req.symbols ?? [], inset, [...words, ...textShapes], keepOff, diagnostics);
  const symbolShapes = symbols.flatMap((s) => s.shapes);
  // On a plate: one round the block of words, and one round each added text and each symbol, as
  // placed (before any clipping), square to its own turn.
  const plates = req.backdrop === 'plate'
    ? flatPlates([
      ...(wordsDesign ? [{ shapes: placeShapes(wordsDesign.shapes, wordsDesign.box.cx, wordsDesign.box.cy, wordsDesign.box.rotation), turn: wordsDesign.box.rotation }] : []),
      ...[...texts, ...symbols].filter((t) => t.shapes.length).map((t) => ({ shapes: placeShapes(t.local, t.box.cx, t.box.cy, t.box.rotation), turn: t.box.rotation })),
    ], req.plate)
    : [];
  // On the words' own plate the details give way to it as to a chosen one.
  const details = plate.length
    ? clearOf(wasm, shape.details, [...words, ...textShapes, ...symbolShapes], keepOff, 'plate', [...plate, ...plates])
    : clearOf(wasm, shape.details, [...words, ...textShapes, ...symbolShapes], keepOff, req.backdrop ?? 'pattern', plates);
  // Words first: a part two roles share is named after its first. The added texts are words too.
  // Words drawn to stand on a detail in the base's colour (a stocking's red name on its white cuff)
  // would vanish on their plate, which is the base's: there they take the details' colour.
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const wordsColour = plate.length && same(req.colours.words, req.colours.base) && !same(req.colours.details, req.colours.base) ? req.colours.details : req.colours.words;
  const raised: Raised[] = [
    { role: 'words', name: 'Words', colour: wordsColour, shapes: words },
    { role: 'words', name: 'Words', colour: req.colours.words, shapes: textShapes },
    { role: 'symbols', name: 'Symbols', colour: req.colours.symbols ?? req.colours.words, shapes: symbolShapes },
    { role: 'details', name: 'Details', colour: req.colours.details, shapes: details },
  ];
  // The plate joins the holder's footprint; a placed plate dragged over the eye leaves it open.
  const held = holder && plate.length ? { ...holder, footprint: withPlate(wasm, holder, plate) } : holder;
  const piece = buildPiece(wasm, req, body, raised, { name: 'Ornament', colour: req.colours.base }, diagnostics, held);
  const design: FlatDesign = {
    footprint: held?.footprint ?? body,
    details,
    words: wordsDesign,
    // Each symbol drawn as it prints: a line under two nozzle lines is not drawn either.
    symbols: symbols.map((s) => ({ id: s.id, shapes: opened(wasm, s.local), box: s.box })),
    texts: texts.map((t) => ({ index: t.index, shapes: t.local, box: t.box, cap: t.cap, minCap: t.minCap })),
    eye: holder ? { at: holder.eye, r: holder.eyeR } : null,
    ...(holder && req.hanger !== 'spinner' ? { holder: holderDesign(shape.outline, req.hanger, holder) } : {}),
  };
  // Placed words say nothing of their size (it is the customer's), but the ornament's still holds.
  const notes = at ? sized.fit.notes.filter((n) => n !== 'Letters made smaller to fit') : fit.notes;
  // What Text size can do here: from the least that prints to the most the words fit in their
  // place, so the row offers no size that changes nothing. Grown to fit, they are at their least.
  const most = !req.words || onPlate || sized.fit.cap === null ? null : sized.size > req.size + 1e-9 ? sized.fit.cap : fitAround(wasm, { ...req.words, cap: 1000 }, shape.place, keepOff).cap;
  const wordsRange = most === null || !req.words ? null : { min: req.words.minCap, max: Math.max(req.words.minCap, most) };
  return { ...piece, diagnostics, notes: symbols.some((x) => x.thickened) ? [...notes, LOGO_THICKENED] : notes, cap, wordsRange, size: sized.size, design, resolution: req.resolution ?? 'full', ms: performance.now() - t0 };
}

/** A holder's footprint with the words' plate joined to it, the eye kept open. */
function withPlate(wasm: any, holder: Holder, plate: Shapes): Shapes {
  const joined = unionShapes(wasm, [...holder.footprint, ...plate]);
  const eye: Shapes = [[circleRing(holder.eye[0], holder.eye[1], holder.eyeR, 96)]];
  return areaOf(intersectShapes(wasm, plate, offsetShapes(wasm, eye, 0.5))) > 1e-3 ? subtractShapes(wasm, joined, eye) : joined;
}

// ---- the tiles -------------------------------------------------------------------------------

/** The tiles' pictures: a 3 mm base and details raised 0.8. */
const TILE = { thickness: 3, raise: 0.8 } as const;

/** Each shape at `size`, as its tile shows it: no loop, no words. */
export function flatTiles(wasm: any, shapes: FlatShapeId[], size: number): FlatTileMesh[] {
  return shapes.map((id) =>
    withScope((keep) => {
      const s = flatOutline(wasm, id, size);
      const base = keep(extrude(wasm, toCS(wasm, s.outline, keep), TILE.thickness));
      const details = s.details.length ? keep(keep(extrude(wasm, toCS(wasm, s.details, keep), TILE.raise)).translate([0, 0, TILE.thickness])) : null;
      return { base: meshOut(base), details: details ? meshOut(details) : null, ring: null };
    }),
  );
}

/** The holder tiles, one per hanger asked for, in that order: each holder on a round (the first
 *  screen's shape) of `size` mm but at most `HOLDER_TILE` mm, so the holder reads at tile size, and
 *  the spinner as a star in its ring. */
const HOLDER_TILE = 36;
export function flatHangerTiles(wasm: any, size: number, hangers: FlatHanger[] = ['loop', 'tab', 'hole']): FlatTileMesh[] {
  const round = flatOutline(wasm, 'round', Math.min(size, HOLDER_TILE)).outline;
  return hangers.map((h) => {
    if (h === 'spinner') {
      // A picture: no first-layer chamfer.
      const star = buildSpinner(wasm, flatOutline(wasm, 'star', size).outline, spinnerOptions(TILE.thickness, 'coarse'));
      return withScope((keep) => ({ base: meshOut(keep(solidFromMesh(wasm, star.ornament))), details: null, ring: meshOut(keep(solidFromMesh(wasm, star.ring))) }));
    }
    const footprint = holderFor(wasm, round, h).footprint;
    return withScope((keep) => ({ base: meshOut(keep(extrude(wasm, toCS(wasm, footprint, keep), TILE.thickness))), details: null, ring: null }));
  });
}
