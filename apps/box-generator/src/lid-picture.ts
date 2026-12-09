import { applyPictureEdits, pictureAreaAt, prepareArtwork, type CropBox, type PictureEdit, type RgbaImage, type TraceFrame } from '@vostok/trace';

export interface EditorEdit {
  op: 'remove' | 'restore' | 'recolor';
  x: number;
  y: number;
  colour?: string;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Apply background removal plus `remove`, `restore`, and `recolor` edits in exact chronological
 * order on a copy of `picture`. Returns the edited copy and its `base` for picking.
 */
export function applyEditorEdits(
  picture: RgbaImage,
  opts: { removeBg: boolean; edits: readonly EditorEdit[]; crop: CropBox | null },
) {
  const { width: W, height: H } = picture;
  const work: RgbaImage = { data: new Uint8ClampedArray(picture.data), width: W, height: H };
  const { base } = prepareArtwork(work, { removeBg: opts.removeBg, forPicking: true });
  if (!base) return { image: work, base: null };
  for (const e of opts.edits) {
    if (e.op === 'recolor' && e.colour) {
      const px = Math.min(W - 1, Math.max(0, Math.floor(e.x * W)));
      const py = Math.min(H - 1, Math.max(0, Math.floor(e.y * H)));
      const area = pictureAreaAt(work, base, px, py, opts.crop);
      if (!area || area.op !== 'remove') continue;
      const [r, g, b] = parseHexRgb(e.colour);
      const { data } = work;
      for (let p = 0; p < area.mask.length; p++) {
        if (!area.mask[p]) continue;
        data[p * 4] = r;
        data[p * 4 + 1] = g;
        data[p * 4 + 2] = b;
      }
    } else if (e.op === 'remove' || e.op === 'restore') {
      applyPictureEdits(work, [e as PictureEdit], base, opts.crop);
    }
  }
  return { image: work, base };
}

/*
  The picture editor's own sums, apart from the screen: how many colors a picture opens with, how
  long its longest side is on the lid, and what a tap on the traced result marks in the picture.
*/

/** How many colors a picture opens with: one for every filament its own colors land on, up to
 *  the four an AMS holds. `filaments` is the filament of each color found, as hex. */
export function openingColours(filaments: readonly string[], min = 2, max = 4): number {
  return Math.min(max, Math.max(min, new Set(filaments.map((f) => f.toLowerCase())).size));
}

/** The longest side, mm, of a picture `aspect` wide for its height once it is fitted into
 *  `targetW` x `targetH` and scaled: what decides the smallest feature worth tracing. */
export function pictureLongSideMm(targetW: number, targetH: number, aspect: number, scale: number): number {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
  const w = Math.min(targetW, targetH * a);
  return Math.max(w, w / a) * scale;
}

/** True when a picture traced for a longest side of `tracedMm` should be traced again now that
 *  it is `nowMm`: the smallest feature kept follows the size, so a picture made a good deal bigger
 *  has detail to gain, and one made a good deal smaller holds detail too fine to print. A few
 *  percent either way changes nothing worth a trace. */
export function sizeAsksForTrace(tracedMm: number, nowMm: number, ratio = 1.15): boolean {
  if (!(tracedMm > 0) || !(nowMm > 0)) return false;
  return Math.max(tracedMm, nowMm) / Math.min(tracedMm, nowMm) > ratio;
}

/** Where the traced result sits in the picture: a point (`u`, `v`) of the result, in its drawing
 *  units, is the pixel (`x + u * scale`, `y + v * scale`). */
export interface PictureView {
  x: number;
  y: number;
  scale: number;
}

/**
 * The view of one trace. `frame` is where the tracer found the artwork (a ring point is
 * `((px - cx) / side, -(py - cy) / side)`), `fit` how those rings were then centred on
 * (`cx`, `cy`) and scaled by `k`, and `units` how many drawing units one of them is drawn as,
 * with y turned to point down.
 */
export function pictureViewOf(frame: TraceFrame, fit: { cx: number; cy: number; k: number }, units: number): PictureView {
  return {
    x: frame.cx + fit.cx * frame.side,
    y: frame.cy - fit.cy * frame.side,
    scale: frame.side / (units * fit.k),
  };
}

/** What a tap marks: a part to take out, or one to bring back. */
export interface PictureMark {
  op: 'remove' | 'restore';
  /** The place tapped, as fractions of the picture: what is kept, and traced with from then on. */
  edit: { op: 'remove' | 'restore'; x: number; y: number };
  /** The marked pixels' box in the picture. */
  box: { x: number; y: number; w: number; h: number };
  /** That box as RGBA: the accent, see-through, over what would go; the picture's own colors,
   *  nearly solid, where something would come back. Clear everywhere else. */
  rgba: Uint8ClampedArray;
}

const REMOVE_ALPHA = 115;
const RESTORE_ALPHA = 190;

/**
 * What a tap at pixel (`px`, `py`) of `picture` marks, with the background choice, the changes
 * made so far and the crop; null where there is nothing to act on. `picture` is not changed.
 */
export function pictureMarkAt(
  picture: RgbaImage,
  changes: { removeBg: boolean; edits: readonly EditorEdit[]; crop: CropBox | null },
  px: number,
  py: number,
  accent: readonly [number, number, number],
): PictureMark | null {
  const { width: W, height: H } = picture;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  if (!(ix >= 0 && ix < W && iy >= 0 && iy < H)) return null;

  const { image: work, base } = applyEditorEdits(picture, changes);
  if (!base) return null;
  const area = pictureAreaAt(work, base, ix, iy, changes.crop);
  if (!area || !area.count) return null;

  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  for (let p = 0; p < area.mask.length; p++) {
    if (!area.mask[p]) continue;
    const x = p % W;
    const y = (p / W) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const rgba = new Uint8ClampedArray(w * h * 4);
  const going = area.op === 'remove';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y0 + y) * W + x0 + x;
      if (!area.mask[p]) continue;
      const o = (y * w + x) * 4;
      rgba[o] = going ? accent[0] : picture.data[p * 4]!;
      rgba[o + 1] = going ? accent[1] : picture.data[p * 4 + 1]!;
      rgba[o + 2] = going ? accent[2] : picture.data[p * 4 + 2]!;
      rgba[o + 3] = going ? REMOVE_ALPHA : RESTORE_ALPHA;
    }
  }
  return {
    op: area.op,
    edit: { op: area.op, x: (ix + 0.5) / W, y: (iy + 0.5) / H },
    box: { x: x0, y: y0, w, h },
    rgba,
  };
}
