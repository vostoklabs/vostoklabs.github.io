// Under the words and the symbols (Lettering's "Under the words"), on a bauble and on a flat
// ornament alike:
//
//   Pattern  the pattern (the bauble's relief, a flat shape's details) runs on up to them
//   Outline  a smooth patch that follows their outline: the ink grown and its gaps closed
//   Plate    a smooth plate: one rounded rectangle under the whole block of words and one round
//            each symbol, `margin` mm past the ink, its corners `corners` % round
//
// On a bauble each patch is a mask the relief keeps clear (`ReliefMask.patch`, a distance field
// drawn by `wrapPatches`), so anything that wants a smooth region of the body can ask for one the
// same way; on a flat ornament the details give way to the same shapes. Plain numbers: no
// manifold here.
import { plateAround, wrapPatches, type ReliefMask, type ReliefPattern, type Ring, type WrapLayout, type WrapMask, type WrapPatchOptions } from '@vostok/turned';
import { placeShapes, roundedRectRing, type Shapes } from '@vostok/shapes';

/** 'flat' is the Outline: the id Smooth was saved under before the plate, kept so templates, undo
 *  steps and links made then still load as they were. */
export type Backdrop = 'pattern' | 'flat' | 'plate';

/** The plate's two numbers: how far it reaches past the words (mm), and how round its corners
 *  are (% of half its shorter side: 0 square). The top stops well short of a round end: an oval
 *  or pill plate is a proposal. */
export const PLATE = {
  marginMin: 1,
  marginMax: 8,
  marginDefault: 3,
  cornersMin: 0,
  cornersMax: 60,
  cornersDefault: 25,
} as const;

export interface PlateShape {
  /** mm past the ink, at its closest. */
  margin: number;
  /** % of half the plate's shorter side. */
  corners: number;
}

const clamp = (v: number, lo: number, hi: number, fallback: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

/** The plate's numbers held to their ranges (a loaded value may be anything). */
export function cleanPlate(p: PlateShape): PlateShape {
  return {
    margin: clamp(p.margin, PLATE.marginMin, PLATE.marginMax, PLATE.marginDefault),
    corners: clamp(p.corners, PLATE.cornersMin, PLATE.cornersMax, PLATE.cornersDefault),
  };
}

/** The Outline round ink `tall` mm tall: a margin of a quarter of that (1.5 to 3.5 mm) past the
 *  ink, the gaps between letters and the notches closed round half as much again. */
function outlineOf(tall: number, step: number): WrapPatchOptions {
  const margin = Math.min(3.5, Math.max(1.5, 0.25 * tall));
  return { margin, round: 1.5 * margin, step };
}

/** The plate as `wrapPatches` draws it, turned `turn` degrees with its ink. */
function plateOf(plate: PlateShape | undefined, turn: number, step: number): WrapPatchOptions {
  const p = cleanPlate(plate ?? { margin: PLATE.marginDefault, corners: PLATE.cornersDefault });
  return { margin: p.margin, round: 0, plate: { corners: p.corners / 100, turn }, step };
}

/** The field's grid, mm: finer than the relief's own rings at full resolution (the relief splits
 *  its faces along the field, so the grid never shows); while a value moves, coarser. */
const FIELD_STEP = { full: 0.25, coarse: 0.5 } as const;

/** The last few patches drawn, by what they were drawn from: the words do not change while a
 *  pattern's slider moves, and an exact field costs tens of milliseconds. */
const drawn = new Map<string, WrapMask[]>();
function patchesOf(layout: WrapLayout, islands: Ring[][][], o: WrapPatchOptions): WrapMask[] {
  let h = 0x811c9dc5;
  const mix = (v: number) => {
    h = Math.imul(h ^ Math.round(v * 1e5), 0x01000193) >>> 0;
  };
  for (const l of layout.lines) for (const v of [l.baselineS, l.rho, l.theta, l.halfAngle, l.s0, l.s1]) mix(v);
  for (const line of islands) for (const isl of line) for (const r of isl) for (const [x, y] of r) {
    mix(x);
    mix(y);
  }
  const key = `${h}:${JSON.stringify(o)}:${islands.map((l) => l.map((i) => i.map((r) => r.length).join('.')).join('/')).join('|')}`;
  const hit = drawn.get(key);
  if (hit) {
    drawn.delete(key);
    drawn.set(key, hit);
    return hit;
  }
  const out = wrapPatches(layout, islands, o);
  drawn.set(key, out);
  while (drawn.size > 8) drawn.delete(drawn.keys().next().value!);
  return out;
}

/** A mask turned about the axis by `deg` degrees (a repeated symbol's copy). */
function turnedMask(m: ReliefMask, deg: number): ReliefMask {
  const a = (deg * Math.PI) / 180;
  return { ...m, theta0: m.theta0 + a, theta1: m.theta1 + a, ...(m.patch ? { patch: { ...m.patch, theta: m.patch.theta + a } } : {}) };
}

/**
 * The bauble's smooth patches, for the relief's mask: none on the pattern (or on a smooth body,
 * where there is nothing to give way); otherwise one round the words, and one round each copy of
 * each symbol (a symbol's plate turned with it, `rotate` degrees).
 */
export function backdropMasks(
  req: { backdrop?: Backdrop; pattern: ReliefPattern; plate?: PlateShape; resolution?: 'coarse' | 'full' },
  words: { layout: WrapLayout; islands: Ring[][][] } | null,
  symbols: readonly { layout: WrapLayout; islands: Ring[][]; turns: number[]; rotate?: number }[],
): ReliefMask[] {
  const mask: ReliefMask[] = [];
  if ((req.backdrop !== 'flat' && req.backdrop !== 'plate') || req.pattern === 'smooth') return mask;
  const step = FIELD_STEP[req.resolution ?? 'full'];
  const shape = (tall: number, turn: number) => (req.backdrop === 'plate' ? plateOf(req.plate, turn, step) : outlineOf(tall, step));
  if (words) mask.push(...patchesOf(words.layout, words.islands, shape(words.layout.cap, 0)));
  for (const sym of symbols) {
    const [m] = patchesOf(sym.layout, [sym.islands], shape(sym.layout.cap, sym.rotate ?? 0));
    if (m) for (const t of sym.turns) mask.push(turnedMask(m, t));
  }
  return mask;
}

/**
 * A flat ornament's plates, mm, in the outline's frame: one rounded rectangle round each item's
 * ink (the block of words, each symbol), taken square to the item's own turn (degrees
 * anticlockwise), as `plateAround` draws the bauble's.
 */
export function flatPlates(items: readonly { shapes: Shapes; turn: number }[], plate: PlateShape | undefined): Shapes {
  const p = cleanPlate(plate ?? { margin: PLATE.marginDefault, corners: PLATE.cornersDefault });
  const out: Shapes = [];
  for (const it of items) {
    const rings: Ring[] = it.shapes.flatMap((isl) => isl.filter((r) => r.length >= 3));
    const at = plateAround(rings, p.margin, p.corners / 100, it.turn);
    if (!at) continue;
    out.push(...placeShapes([[roundedRectRing(2 * at.hw, 2 * at.hh, at.r, 16)]], at.cx, at.cy, at.turn));
  }
  return out;
}
